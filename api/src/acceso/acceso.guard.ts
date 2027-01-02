import {
  CanActivate, ExecutionContext, ForbiddenException, HttpException, Injectable, NotFoundException, SetMetadata, UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Actividad } from '../actividad.service.js';
import { BaseDatos } from '../bd.service.js';
import { enSoloLectura } from '../config/planes.js';
import { COOKIE_SESION, type Fase, igualesSeguro, INACTIVIDAD_HORAS, leerCookies, sha256, tokenCsrf } from './sesiones.service.js';

export type Rol = 'superadmin' | 'admin' | 'empleado';

export interface UsuarioSesion {
  id: string;
  empresaId: string;
  rol: Rol;
  sesionId: string;
  fase: Fase;
  /** Si no es null, quien está dentro de esta cuenta es otra persona (soporte). */
  suplantadorId: string | null;
}

const ES_PUBLICA = 'esPublica';
/** Ruta accesible sin sesión. */
export const Publica = () => SetMetadata(ES_PUBLICA, true);
const SOLO_ADMIN = 'soloAdmin';
/** Ruta solo para administradores de la empresa. */
export const SoloAdmin = () => SetMetadata(SOLO_ADMIN, true);
const SOLO_SUPERADMIN = 'soloSuperadmin';
/** Ruta solo para el superadmin de la plataforma. */
export const SoloSuperadmin = () => SetMetadata(SOLO_SUPERADMIN, true);
const SIEMPRE_ESCRIBIBLE = 'siempreEscribible';
/** Ruta que se puede usar aunque la cuenta esté en solo lectura (impago o prueba terminada). */
export const SiempreEscribible = () => SetMetadata(SIEMPRE_ESCRIBIBLE, true);
const NO_SUPLANTABLE = 'noSuplantable';
/** Ruta que nunca se puede usar al «entrar como» otra persona (contraseña, autenticador, seguridad). */
export const NoSuplantable = () => SetMetadata(NO_SUPLANTABLE, true);
const SALIR_COMO = 'salirComo';
/** Única ruta de escritura permitida dentro de una sesión de «entrar como»: salir de ella. */
export const SalirComo = () => SetMetadata(SALIR_COMO, true);
const FASES = 'fasesPermitidas';
/** Fases de sesión que pueden usar la ruta (por defecto solo 'completa'). */
export const Fases = (...fases: Fase[]) => SetMetadata(FASES, fases);
const SIN_CAMBIO = 'permitirSiDebeCambiar';
/** Ruta que se puede usar aunque el usuario esté obligado a cambiar su contraseña. */
export const PermitirSiDebeCambiar = () => SetMetadata(SIN_CAMBIO, true);

/** Inyecta el usuario de la sesión en el controlador. */
export const UsuarioActual = createParamDecorator((_datos: unknown, ctx: ExecutionContext): UsuarioSesion => ctx.switchToHttp().getRequest().usuario);

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Guard global: exige sesión válida salvo en rutas @Publica().
 * - El token viaja en una cookie HttpOnly (web, con protección CSRF) o en la cabecera Authorization (app Android).
 * - La sesión es una fila de la BD: se comprueba que no esté revocada ni caducada (24 h sin uso o 30 días en total).
 * - Rol y empresa salen de la BD, nunca del token ni del navegador.
 */
@Injectable()
export class GuardAcceso implements CanActivate {
  constructor(private readonly baseDatos: BaseDatos, private readonly reflector: Reflector, private readonly actividad: Actividad) {}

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

    const usuario = await this.baseDatos.una<{
      sesion_id: string; fase: Fase; ultimo_uso: Date; suplantador_id: string | null; sesion_solo_lectura: boolean;
      id: string; empresa_id: string; rol: Rol; activo: boolean; debe_cambiar: boolean;
      estado: string; solo_lectura: boolean; prueba_hasta: string | null; borrada_en: Date | null;
    }>(
      `select s.id as sesion_id, s.fase, s.ultimo_uso, s.suplantador_id, s.solo_lectura as sesion_solo_lectura,
              u.id, u.empresa_id, u.rol, u.activo, u.debe_cambiar_contrasena as debe_cambiar,
              e.estado, e.solo_lectura, e.prueba_hasta, e.borrada_en
         from sesiones s join usuarios u on u.id = s.usuario_id join empresas e on e.id = u.empresa_id
        where s.token_hash = $1 and s.revocada_en is null and s.caduca_en > now()
          and s.ultimo_uso > now() - make_interval(hours => $2)`,
      [sha256(token), INACTIVIDAD_HORAS]);
    if (!usuario || !usuario.activo) throw new UnauthorizedException('Sesión no válida');
    const esSuperadmin = usuario.rol === 'superadmin';
    if (!esSuperadmin && (usuario.estado === 'suspendida' || usuario.borrada_en)) {
      throw new ForbiddenException('Tu empresa está suspendida. Contacta con soporte.');
    }

    // Anota el uso como mucho una vez por minuto
    if (Date.now() - new Date(usuario.ultimo_uso).getTime() > 60_000) {
      await this.baseDatos.consulta('update sesiones set ultimo_uso = now() where id = $1', [usuario.sesion_id]);
    }

    const permitidas = this.reflector.getAllAndOverride<Fase[]>(FASES, destinos) ?? ['completa'];
    if (!permitidas.includes(usuario.fase)) {
      throw new ForbiddenException(usuario.fase === 'pendiente_2fa' ? 'Falta el código del autenticador' : 'Debes activar el autenticador para continuar');
    }
    if (usuario.debe_cambiar && !this.reflector.getAllAndOverride<boolean>(SIN_CAMBIO, destinos)) {
      throw new ForbiddenException('Debes cambiar tu contraseña para continuar');
    }

    peticion.usuario = { id: usuario.id, empresaId: usuario.empresa_id, rol: usuario.rol, sesionId: usuario.sesion_id, fase: usuario.fase, suplantadorId: usuario.suplantador_id } satisfies UsuarioSesion;
    peticion.tokenSesion = token;
    const escribe = !METODOS_SEGUROS.has(peticion.method);

    // Entrar como otra persona: solo lectura salvo permiso expreso, y nunca se toca la seguridad de esa cuenta
    if (usuario.suplantador_id) {
      if (this.reflector.getAllAndOverride<boolean>(NO_SUPLANTABLE, destinos)) {
        throw new ForbiddenException('No se puede hacer esto mientras ves la cuenta de otra persona');
      }
      const salir = this.reflector.getAllAndOverride<boolean>(SALIR_COMO, destinos);
      if (escribe && !salir) {
        if (usuario.sesion_solo_lectura) throw new ForbiddenException('Estás viendo esta cuenta en solo lectura');
        await this.actividad.registrar({
          tipo: 'accion_como', empresaId: usuario.empresa_id, usuarioId: usuario.id, suplantadorId: usuario.suplantador_id,
          detalle: { metodo: peticion.method, ruta: String(peticion.originalUrl ?? '').split('?')[0] }, ip: peticion.ip,
        });
      }
    }

    // Cuenta en solo lectura (impago o prueba terminada): se puede consultar, no modificar
    if (escribe && !esSuperadmin && enSoloLectura({ estado: usuario.estado, solo_lectura: usuario.solo_lectura, prueba_hasta: usuario.prueba_hasta })
        && !this.reflector.getAllAndOverride<boolean>(SIEMPRE_ESCRIBIBLE, destinos)) {
      throw new HttpException('Tu cuenta está en solo lectura. Revisa tu suscripción para volver a modificar datos.', 402);
    }

    if (this.reflector.getAllAndOverride<boolean>(SOLO_SUPERADMIN, destinos) && !esSuperadmin) {
      throw new NotFoundException('No encontrado'); // la zona de plataforma no se anuncia a nadie más
    }
    if (this.reflector.getAllAndOverride<boolean>(SOLO_ADMIN, destinos) && usuario.rol !== 'admin') {
      throw new ForbiddenException('Solo administradores');
    }
    return true;
  }
}
