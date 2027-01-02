import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { BaseDatos } from '../bd.service.js';
import { Cifrado } from '../cifrado.service.js';
import { Fases, NoSuplantable, SiempreEscribible, type UsuarioSesion, UsuarioActual } from './acceso.guard.js';
import { anotarFallo, comprobarBloqueo, limpiarFallos } from './bloqueo.js';
import { comprobarContrasena } from './contrasenas.js';
import { COOKIE_DISPOSITIVO, DIAS_DISPOSITIVO, esClienteApp, Sesiones, sha256, tokenAleatorio } from './sesiones.service.js';

class CodigoDto {
  @IsString() @MaxLength(20) codigo: string;
}

class VerificarDto {
  @IsOptional() @IsString() @MaxLength(20) codigo?: string;
  @IsOptional() @IsString() @MaxLength(20) codigoRecuperacion?: string;
  @IsOptional() @IsBoolean() confiar?: boolean;
}

class ConfirmarDto {
  @IsString() @MaxLength(128) contrasena: string;
  @IsString() @MaxLength(20) codigo: string;
}

const PASO = 30;
const CODIGOS_RECUPERACION = 10;

/** Autenticador (TOTP), códigos de recuperación, dispositivos de confianza y «Mis sesiones». */
@Controller()
@SiempreEscribible()
@NoSuplantable()
export class SeguridadController {
  constructor(private readonly baseDatos: BaseDatos, private readonly cifrado: Cifrado, private readonly sesiones: Sesiones) {}

  private totp(secretoBase32: string, email: string) {
    return new OTPAuth.TOTP({ issuer: 'Jornix', label: email, algorithm: 'SHA1', digits: 6, period: PASO, secret: OTPAuth.Secret.fromBase32(secretoBase32) });
  }

  /** Comprueba un código del autenticador; cada código solo vale una vez. */
  private async codigoCorrecto(usuarioId: string, codigo: string): Promise<boolean> {
    const usuario = await this.baseDatos.una('select email, totp_secreto from usuarios where id = $1', [usuarioId]);
    if (!usuario?.totp_secreto) return false;
    const delta = this.totp(this.cifrado.descifrarTexto(usuario.totp_secreto), usuario.email).validate({ token: codigo.replace(/\s/g, ''), window: 1 });
    if (delta === null) return false;
    const paso = Math.floor(Date.now() / 1000 / PASO) + delta;
    const resultado = await this.baseDatos.consulta(
      'update usuarios set totp_ultimo_paso = $2 where id = $1 and (totp_ultimo_paso is null or totp_ultimo_paso < $2) returning id', [usuarioId, paso]);
    return resultado.length > 0;
  }

  private async usarCodigoRecuperacion(usuarioId: string, codigo: string): Promise<boolean> {
    const resultado = await this.baseDatos.consulta(
      'update codigos_recuperacion set usado_en = now() where usuario_id = $1 and codigo_hash = $2 and usado_en is null returning id',
      [usuarioId, sha256(codigo.trim().toLowerCase())]);
    return resultado.length > 0;
  }

  private async generarCodigos(usuarioId: string): Promise<string[]> {
    const codigos = Array.from({ length: CODIGOS_RECUPERACION }, () => {
      const codigoRecuperacion = randomBytes(5).toString('hex');
      return `${codigoRecuperacion.slice(0, 5)}-${codigoRecuperacion.slice(5)}`;
    });
    await this.baseDatos.transaccion(null, async (conexion) => {
      await conexion.query('delete from codigos_recuperacion where usuario_id = $1', [usuarioId]);
      for (const cod of codigos) await conexion.query('insert into codigos_recuperacion (usuario_id, codigo_hash) values ($1, $2)', [usuarioId, sha256(cod)]);
    });
    return codigos;
  }

  @Get('2fa')
  @Fases('completa', 'configurar_2fa')
  async estado(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    const usuario = await this.baseDatos.una('select totp_activo from usuarios where id = $1', [sesionUsuario.id]);
    const restantes = await this.baseDatos.una('select count(*)::int as n from codigos_recuperacion where usuario_id = $1 and usado_en is null', [sesionUsuario.id]);
    return { activo: usuario.totp_activo, obligatorio: sesionUsuario.rol !== 'empleado', codigosRestantes: restantes.n };
  }

  @Post('2fa/preparar')
  @HttpCode(200)
  @Fases('completa', 'configurar_2fa')
  async preparar(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    const usuario = await this.baseDatos.una('select email, totp_activo from usuarios where id = $1', [sesionUsuario.id]);
    if (usuario.totp_activo) throw new ConflictException('El autenticador ya está activado');
    const secreto = new OTPAuth.Secret({ size: 20 }).base32;
    await this.baseDatos.consulta('update usuarios set totp_secreto = $2 where id = $1', [sesionUsuario.id, this.cifrado.cifrar(secreto)]);
    const uri = this.totp(secreto, usuario.email).toString();
    return { secreto, uri, qr: await QRCode.toDataURL(uri, { margin: 1, width: 240 }) };
  }

  @Post('2fa/activar')
  @HttpCode(200)
  @Fases('completa', 'configurar_2fa')
  async activar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: CodigoDto) {
    const claves = [{ clave: `2fa:${sesionUsuario.id}`, limite: 5 }];
    await comprobarBloqueo(this.baseDatos, claves.map((conexion) => conexion.clave));
    const usuario = await this.baseDatos.una('select totp_activo, totp_secreto from usuarios where id = $1', [sesionUsuario.id]);
    if (usuario.totp_activo) throw new ConflictException('El autenticador ya está activado');
    if (!usuario.totp_secreto) throw new BadRequestException('Primero genera el código QR');
    if (!(await this.codigoCorrecto(sesionUsuario.id, dto.codigo))) { await anotarFallo(this.baseDatos, claves); throw new BadRequestException('El código no es correcto'); }
    await limpiarFallos(this.baseDatos, claves[0].clave);
    await this.baseDatos.consulta('update usuarios set totp_activo = true where id = $1', [sesionUsuario.id]);
    if (sesionUsuario.fase === 'configurar_2fa') await this.sesiones.cambiarFase(sesionUsuario.sesionId, 'completa');
    // Las demás sesiones abiertas se cierran: a partir de ahora todas pasan por el autenticador
    await this.sesiones.revocarTodas(sesionUsuario.id, sesionUsuario.sesionId);
    return { codigosRecuperacion: await this.generarCodigos(sesionUsuario.id) };
  }

  @Post('2fa/verificar')
  @HttpCode(200)
  @Fases('pendiente_2fa')
  async verificar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: VerificarDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!dto.codigo && !dto.codigoRecuperacion) throw new BadRequestException('Escribe el código del autenticador');
    const claves = [{ clave: `2fa:${sesionUsuario.id}`, limite: 5 }];
    await comprobarBloqueo(this.baseDatos, claves.map((conexion) => conexion.clave));
    const bien = dto.codigo ? await this.codigoCorrecto(sesionUsuario.id, dto.codigo) : await this.usarCodigoRecuperacion(sesionUsuario.id, dto.codigoRecuperacion!);
    if (!bien) { await anotarFallo(this.baseDatos, claves); throw new BadRequestException('El código no es correcto'); }
    await limpiarFallos(this.baseDatos, claves[0].clave);
    await this.sesiones.cambiarFase(sesionUsuario.sesionId, 'completa');

    let dispositivo: string | undefined;
    if (dto.confiar) {
      dispositivo = tokenAleatorio();
      await this.baseDatos.consulta(
        `insert into dispositivos_confianza (usuario_id, token_hash, agente, caduca_en) values ($1, $2, $3, now() + make_interval(days => $4))`,
        [sesionUsuario.id, sha256(dispositivo), String(req.headers['user-agent'] ?? '').slice(0, 200), DIAS_DISPOSITIVO]);
      res.cookie(COOKIE_DISPOSITIVO, dispositivo, {
        httpOnly: true, sameSite: 'strict', secure: req.secure || process.env.COOKIE_SEGURA === 'true', path: '/', maxAge: DIAS_DISPOSITIVO * 86400_000,
      });
    }
    const restantes = await this.baseDatos.una('select count(*)::int as n from codigos_recuperacion where usuario_id = $1 and usado_en is null', [sesionUsuario.id]);
    return { fase: 'completa', codigosRestantes: restantes.n, ...(esClienteApp(req) && dispositivo ? { dispositivo } : {}) };
  }

  private async confirmarIdentidad(sesionUsuario: UsuarioSesion, dto: ConfirmarDto) {
    const claves = [{ clave: `2fa:${sesionUsuario.id}`, limite: 5 }];
    await comprobarBloqueo(this.baseDatos, claves.map((conexion) => conexion.clave));
    const usuario = await this.baseDatos.una('select hash_contrasena, totp_activo from usuarios where id = $1', [sesionUsuario.id]);
    if (!usuario.totp_activo) throw new BadRequestException('El autenticador no está activado');
    const bien = (await comprobarContrasena(usuario.hash_contrasena, dto.contrasena)).correcta && (await this.codigoCorrecto(sesionUsuario.id, dto.codigo));
    if (!bien) { await anotarFallo(this.baseDatos, claves); throw new BadRequestException('La contraseña o el código no son correctos'); }
    await limpiarFallos(this.baseDatos, claves[0].clave);
  }

  @Post('2fa/desactivar')
  @HttpCode(200)
  async desactivar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: ConfirmarDto) {
    if (sesionUsuario.rol !== 'empleado') throw new ForbiddenException('Los administradores deben usar siempre el autenticador');
    await this.confirmarIdentidad(sesionUsuario, dto);
    await this.baseDatos.transaccion(null, async (conexion) => {
      await conexion.query('update usuarios set totp_activo = false, totp_secreto = null, totp_ultimo_paso = null where id = $1', [sesionUsuario.id]);
      await conexion.query('delete from codigos_recuperacion where usuario_id = $1', [sesionUsuario.id]);
      await conexion.query('delete from dispositivos_confianza where usuario_id = $1', [sesionUsuario.id]);
    });
    return { ok: true };
  }

  @Post('2fa/codigos')
  @HttpCode(200)
  async nuevosCodigos(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: ConfirmarDto) {
    await this.confirmarIdentidad(sesionUsuario, dto);
    return { codigosRecuperacion: await this.generarCodigos(sesionUsuario.id) };
  }

  // ─── Mis sesiones ───

  @Get('sesiones')
  async misSesiones(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    const filas = await this.baseDatos.consulta(
      `select id, creada_en, ultimo_uso, ip, agente from sesiones
        where usuario_id = $1 and fase = 'completa' and revocada_en is null and caduca_en > now() order by ultimo_uso desc`, [sesionUsuario.id]);
    return filas.map((sesion) => ({ ...sesion, actual: sesion.id === sesionUsuario.sesionId }));
  }

  @Delete('sesiones/:id')
  async cerrarSesion(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string) {
    if (!(await this.sesiones.revocar(id, sesionUsuario.id))) throw new NotFoundException('Sesión no encontrada');
    return { ok: true };
  }

  @Delete('sesiones')
  async cerrarOtras(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    await this.sesiones.revocarTodas(sesionUsuario.id, sesionUsuario.sesionId);
    return { ok: true };
  }
}
