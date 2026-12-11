import {
  CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Db } from '../db.service.js';

export interface AuthUser {
  id: string;
  companyId: string;
  role: 'admin' | 'employee';
}

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const ADMIN_ONLY = 'adminOnly';
export const AdminOnly = () => SetMetadata(ADMIN_ONLY, true);

export const CurrentUser = createParamDecorator((_d: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user);

/**
 * Guard global: exige token JWT válido salvo en rutas @Public().
 * Comprueba en BD que el usuario sigue activo y que el token no se ha revocado
 * (token_version), y toma rol y empresa de la BD, no del token.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly db: Db, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Falta el token');

    let payload: { sub: string; v: number };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Sesión caducada');
    }
    const u = await this.db.one<{ id: string; company_id: string; role: 'admin' | 'employee'; active: boolean; token_version: number }>(
      'select id, company_id, role, active, token_version from users where id = $1', [payload.sub]);
    if (!u || !u.active || u.token_version !== payload.v) throw new UnauthorizedException('Sesión no válida');

    req.user = { id: u.id, companyId: u.company_id, role: u.role } satisfies AuthUser;
    if (this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY, targets) && u.role !== 'admin') {
      throw new ForbiddenException('Solo administradores');
    }
    return true;
  }
}
