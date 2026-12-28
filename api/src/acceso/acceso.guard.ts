import {
  CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Bd } from '../bd.service.js';
import { COOKIE_SESION, type Fase, igualesSeguro, INACTIVIDAD_HORAS, leerCookies, sha256, tokenCsrf } from './sesiones.service.js';

export type Rol = 'admin' | 'empleado';

export interface UsuarioSesion {
  id: string;
  empresaId: string;
  rol: Rol;
  sesionId: string;
  fase: Fase;
}

const ES_PUBLICA = 'esPublica';
/** Ruta accesible sin sesión. */
export const Publica = () => SetMetadata(ES_PUBLICA, true);
const SOLO_ADMIN = 'soloAdmin';
/** Ruta solo para administradores de la empresa. */
export const SoloAdmin = () => SetMetadata(SOLO_ADMIN, true);
const FASES = 'fasesPermitidas';
/** Fases de sesión que pueden usar la ruta (por defecto solo 'completa'). */
export const Fases = (...fases: Fase[]) => SetMetadata(FASES, fases);
const SIN_CAMBIO = 'permitirSiDebeCambiar';
/** Ruta que se puede usar aunque el usuario esté obligado a cambiar su contraseña. */
export const PermitirSiDebeCambiar = () => SetMetadata(SIN_CAMBIO, true);

/** Inyecta el usuario de la sesión en el controlador. */
export const UsuarioActual = createParamDecorator((_d: unknown, ctx: ExecutionContext): UsuarioSesion => ctx.switchToHttp().getRequest().usuario);

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Guard global: exige sesión válida salvo en rutas @Publica().
 * - El token viaja en una cookie HttpOnly (web, con protección CSRF) o en la cabecera Authorization (app Android).
 * - La sesión es una fila de la BD: se comprueba que no esté revocada ni caducada (24 h sin uso o 30 días en total).
 * - Rol y empresa salen de la BD, nunca del token ni del navegador.
 */
@Injectable()
export class GuardAcceso implements CanActivate {
  constructor(private readonly bd: Bd, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const destinos = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(ES_PUBLICA, destinos)) return true;

    const peticion = ctx.switchToHttp().getRequest();
    const cabecera: string = peticion.headers.authorization ?? '';
    let token = cabecera.startsWith('Bearer ') ? cabecera.slice(7) : undefined;
    const porCookie = !token;
    if (!token) token = leerCookies(peticion.headers.cookie)[COOKIE_SESION];
    if (!token) throw new UnauthorizedException('Falta la sesión');

    // Con cookie, toda petición que modifica datos debe llevar el token CSRF (una web ajena no puede leerlo)
    if (porCookie && !METODOS_SEGUROS.has(peticion.method)) {
      const enviado = String(peticion.headers['x-csrf-token'] ?? '');
      if (!enviado || !igualesSeguro(enviado, tokenCsrf(token))) throw new ForbiddenException('Petición no válida (CSRF)');
    }

    const u = await this.bd.una<{
      sesion_id: string; fase: Fase; ultimo_uso: Date; id: string; empresa_id: string; rol: Rol; activo: boolean; debe_cambiar: boolean;
    }>(
      `select s.id as sesion_id, s.fase, s.ultimo_uso, u.id, u.empresa_id, u.rol, u.activo, u.debe_cambiar_contrasena as debe_cambiar
         from sesiones s join usuarios u on u.id = s.usuario_id
        where s.token_hash = $1 and s.revocada_en is null and s.caduca_en > now()
          and s.ultimo_uso > now() - make_interval(hours => $2)`,
      [sha256(token), INACTIVIDAD_HORAS]);
    if (!u || !u.activo) throw new UnauthorizedException('Sesión no válida');

    // Anota el uso como mucho una vez por minuto
    if (Date.now() - new Date(u.ultimo_uso).getTime() > 60_000) {
      await this.bd.consulta('update sesiones set ultimo_uso = now() where id = $1', [u.sesion_id]);
    }

    const permitidas = this.reflector.getAllAndOverride<Fase[]>(FASES, destinos) ?? ['completa'];
    if (!permitidas.includes(u.fase)) {
      throw new ForbiddenException(u.fase === 'pendiente_2fa' ? 'Falta el código del autenticador' : 'Debes activar el autenticador para continuar');
    }
    if (u.debe_cambiar && !this.reflector.getAllAndOverride<boolean>(SIN_CAMBIO, destinos)) {
      throw new ForbiddenException('Debes cambiar tu contraseña para continuar');
    }

    peticion.usuario = { id: u.id, empresaId: u.empresa_id, rol: u.rol, sesionId: u.sesion_id, fase: u.fase } satisfies UsuarioSesion;
    peticion.tokenSesion = token;
    if (this.reflector.getAllAndOverride<boolean>(SOLO_ADMIN, destinos) && u.rol !== 'admin') {
      throw new ForbiddenException('Solo administradores');
    }
    return true;
  }
}
