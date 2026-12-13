import {
  CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Bd } from '../bd.service.js';

export type Rol = 'admin' | 'empleado';

export interface UsuarioSesion {
  id: string;
  empresaId: string;
  rol: Rol;
}

const ES_PUBLICA = 'esPublica';
/** Ruta accesible sin sesión. */
export const Publica = () => SetMetadata(ES_PUBLICA, true);
const SOLO_ADMIN = 'soloAdmin';
/** Ruta solo para administradores de la empresa. */
export const SoloAdmin = () => SetMetadata(SOLO_ADMIN, true);

/** Inyecta el usuario de la sesión en el controlador. */
export const UsuarioActual = createParamDecorator((_d: unknown, ctx: ExecutionContext): UsuarioSesion => ctx.switchToHttp().getRequest().usuario);

/**
 * Guard global: exige token válido salvo en rutas @Publica().
 * Comprueba en la BD que el usuario sigue activo y que el token no se ha revocado (version_token),
 * y toma rol y empresa de la BD, nunca del token ni del navegador.
 */
@Injectable()
export class GuardAcceso implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly bd: Bd, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const destinos = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(ES_PUBLICA, destinos)) return true;

    const peticion = ctx.switchToHttp().getRequest();
    const cabecera: string = peticion.headers.authorization ?? '';
    const token = cabecera.startsWith('Bearer ') ? cabecera.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Falta la sesión');

    let datos: { sub: string; v: number };
    try {
      datos = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Sesión caducada');
    }
    const u = await this.bd.una<{ id: string; empresa_id: string; rol: Rol; activo: boolean; version_token: number }>(
      'select id, empresa_id, rol, activo, version_token from usuarios where id = $1', [datos.sub]);
    if (!u || !u.activo || u.version_token !== datos.v) throw new UnauthorizedException('Sesión no válida');

    peticion.usuario = { id: u.id, empresaId: u.empresa_id, rol: u.rol } satisfies UsuarioSesion;
    if (this.reflector.getAllAndOverride<boolean>(SOLO_ADMIN, destinos) && u.rol !== 'admin') {
      throw new ForbiddenException('Solo administradores');
    }
    return true;
  }
}
