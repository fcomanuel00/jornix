import { Injectable } from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { Actividad } from '../actividad.service.js';
import { BaseDatos } from '../bd.service.js';
import type { UsuarioSesion } from './acceso.guard.js';

export type Fase = 'completa' | 'pendiente_2fa' | 'configurar_2fa';

export const COOKIE_SESION = 'jornix_sesion';
export const COOKIE_CSRF = 'jornix_csrf';
export const COOKIE_DISPOSITIVO = 'jornix_dispositivo';
/** Sesión original del superadmin/administrador mientras está dentro de otra cuenta. */
export const COOKIE_ORIGEN = 'jornix_origen';

// Sesión completa: caduca a las 24 h sin uso y, pase lo que pase, a los 30 días. Las pendientes de 2FA, a los 10 min.
export const INACTIVIDAD_HORAS = 24;
export const DURACION_DIAS = 30;
const DURACION_PENDIENTE_MIN = 10;
export const DIAS_DISPOSITIVO = 90;

export const sha256 = (texto: string) => createHash('sha256').update(texto).digest('hex');
export const tokenAleatorio = () => randomBytes(32).toString('base64url');

export function leerCookies(cabecera: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const trozo of (cabecera ?? '').split(';')) {
    const posicionIgual = trozo.indexOf('=');
    if (posicionIgual > 0) { try { cookies[trozo.slice(0, posicionIgual).trim()] = decodeURIComponent(trozo.slice(posicionIgual + 1).trim()); } catch { /* cookie mal formada */ } }
  }
  return cookies;
}

/** Token CSRF derivado del token de sesión: no hace falta guardarlo y no se puede adivinar sin él. */
export function tokenCsrf(tokenSesion: string) {
  return createHmac('sha256', process.env.JWT_SECRET!).update('csrf|' + tokenSesion).digest('base64url');
}
export function igualesSeguro(primero: string, segundo: string) {
  const bufferPrimero = Buffer.from(primero), bufferSegundo = Buffer.from(segundo);
  return bufferPrimero.length === bufferSegundo.length && timingSafeEqual(bufferPrimero, bufferSegundo);
}

/** ¿La petición viene de la app Android (sin cookies, con cabecera Authorization)? */
export const esClienteApp = (req: Request) => req.headers['x-cliente'] === 'app';

@Injectable()
export class Sesiones {
  constructor(private readonly baseDatos: BaseDatos, private readonly actividad: Actividad) {}

  async crear(usuarioId: string, fase: Fase, req: Request, opciones: { suplantadorId?: string; soloLectura?: boolean } = {}) {
    const token = tokenAleatorio();
    // Entrar como otra persona dura como mucho 2 horas
    const limite = opciones.suplantadorId ? `now() + interval '2 hours'`
      : fase === 'completa' ? `now() + interval '${DURACION_DIAS} days'` : `now() + interval '${DURACION_PENDIENTE_MIN} minutes'`;
    const texto = await this.baseDatos.una<{ id: string }>(
      `insert into sesiones (usuario_id, token_hash, fase, caduca_en, ip, agente, suplantador_id, solo_lectura) values ($1, $2, $3, ${limite}, $4, $5, $6, $7) returning id`,
      [usuarioId, sha256(token), fase, req.ip, String(req.headers['user-agent'] ?? '').slice(0, 200), opciones.suplantadorId ?? null, opciones.soloLectura ?? false]);
    return { token, id: texto!.id };
  }

  /** Cierra todas las sesiones de un usuario (menos una, si se indica). */
  async revocarTodas(usuarioId: string, excepto?: string) {
    await this.baseDatos.consulta(
      'update sesiones set revocada_en = now() where usuario_id = $1 and revocada_en is null and ($2::uuid is null or id <> $2)',
      [usuarioId, excepto ?? null]);
  }

  async revocar(sesionId: string, usuarioId: string) {
    const cookies = await this.baseDatos.consulta(
      'update sesiones set revocada_en = now() where id = $1 and usuario_id = $2 and revocada_en is null returning id', [sesionId, usuarioId]);
    return cookies.length > 0;
  }

  /** Pasa una sesión pendiente a otra fase (p. ej. tras verificar el código del autenticador). */
  async cambiarFase(sesionId: string, fase: Fase) {
    await this.baseDatos.consulta(
      `update sesiones set fase = $2, caduca_en = case when $2 = 'completa' then now() + interval '${DURACION_DIAS} days' else caduca_en end where id = $1`,
      [sesionId, fase]);
  }

  /** Pone las cookies de la web: sesión (HttpOnly) y CSRF (legible por el JS de la página). */
  poner(res: Response, req: Request, token: string) {
    const segura = req.secure || process.env.COOKIE_SEGURA === 'true';
    const base = { sameSite: 'strict' as const, secure: segura, path: '/', maxAge: DURACION_DIAS * 86400_000 };
    res.cookie(COOKIE_SESION, token, { ...base, httpOnly: true });
    res.cookie(COOKIE_CSRF, tokenCsrf(token), { ...base, httpOnly: false });
  }

  quitar(res: Response) {
    for (const nombreCookie of [COOKIE_SESION, COOKIE_CSRF, COOKIE_ORIGEN]) res.clearCookie(nombreCookie, { path: '/' });
  }

  /** Guarda la sesión original (HttpOnly) para poder volver al salir de «entrar como». */
  ponerOrigen(res: Response, req: Request, token: string) {
    res.cookie(COOKIE_ORIGEN, token, { sameSite: 'strict', secure: req.secure || process.env.COOKIE_SEGURA === 'true', path: '/', httpOnly: true, maxAge: 2 * 3600_000 });
  }

  /** Cuerpo de respuesta de una entrada correcta: el token solo viaja en el JSON para la app Android. */
  respuesta(req: Request, token: string, extra: Record<string, unknown> = {}) {
    return { ...extra, ...(esClienteApp(req) ? { token } : {}) };
  }

  /** «Entrar como»: abre una sesión como otra persona (por defecto en solo lectura) y guarda la original para poder volver. */
  async entrarComo(req: Request, res: Response, quien: UsuarioSesion, destino: { id: string; empresa_id: string }, escritura: boolean) {
    const { token } = await this.crear(destino.id, 'completa', req, { suplantadorId: quien.id, soloLectura: !escritura });
    this.ponerOrigen(res, req, (req as any).tokenSesion as string);
    this.poner(res, req, token);
    await this.actividad.registrar({ tipo: 'entrar_como', empresaId: destino.empresa_id, usuarioId: destino.id, suplantadorId: quien.id, detalle: { escritura }, ip: req.ip });
    return this.respuesta(req, token, { ok: true, soloLectura: !escritura });
  }

  /** Sale de «entrar como»: cierra la sesión prestada y, en la web, recupera la original. */
  async salirComo(req: Request, res: Response, sesionUsuario: UsuarioSesion) {
    await this.revocar(sesionUsuario.sesionId, sesionUsuario.id);
    const origen = leerCookies(req.headers.cookie)[COOKIE_ORIGEN];
    if (origen) {
      const valida = await this.baseDatos.una(
        'select 1 from sesiones where token_hash = $1 and usuario_id = $2 and revocada_en is null and caduca_en > now()', [sha256(origen), sesionUsuario.suplantadorId]);
      if (valida) { this.poner(res, req, origen); res.clearCookie(COOKIE_ORIGEN, { path: '/' }); return { ok: true }; }
    }
    this.quitar(res);
    return { ok: true };
  }
}
