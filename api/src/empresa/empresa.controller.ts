import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { IsBoolean, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Bd } from '../bd.service.js';
import { Correos, urlWeb } from '../correo.service.js';
import { Sesiones } from '../acceso/sesiones.service.js';
import { SoloAdmin, type UsuarioSesion, UsuarioActual } from '../acceso/acceso.guard.js';
import { CAMPOS_USUARIO } from '../acceso/acceso.controller.js';
import { cifrarContrasena, LARGO_MAXIMO, LARGO_MINIMO } from '../acceso/contrasenas.js';

class ActualizarEmpresaDto {
  @IsOptional() @IsString() @Length(2, 120) nombre?: string;
  @IsOptional() @IsString() @MaxLength(20) cif?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(24) horas_diarias?: number;
  @IsOptional() @IsInt() @Min(0) @Max(60) dias_vacaciones?: number;
}

class ActualizarUsuarioDto {
  @IsOptional() @IsIn(['admin', 'empleado']) rol?: 'admin' | 'empleado';
  @IsOptional() @IsBoolean() activo?: boolean;
  @IsOptional() @IsString() @Length(2, 120) nombreCompleto?: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsOptional() @IsString() @MinLength(LARGO_MINIMO, { message: `La contraseña debe tener entre ${LARGO_MINIMO} y ${LARGO_MAXIMO} caracteres` }) @MaxLength(LARGO_MAXIMO) contrasena?: string;
  /** Quita el autenticador del usuario (perdió el móvil y los códigos). Al volver a entrar tendrá que configurarlo de nuevo. */
  @IsOptional() @IsBoolean() restablecer_2fa?: boolean;
}

class InvitacionDto {
  @IsOptional() @IsIn(['admin', 'empleado']) rol?: 'admin' | 'empleado';
  /** Si se indica, la invitación solo sirve para ese email y se le envía por correo. */
  @IsOptional() @IsEmail({}, { message: 'Email no válido' }) email?: string;
}

@Controller()
export class EmpresaController {
  constructor(private readonly bd: Bd, private readonly sesiones: Sesiones, private readonly correos: Correos) {}

  @Patch('empresa')
  @SoloAdmin()
  actualizar(@UsuarioActual() ua: UsuarioSesion, @Body() dto: ActualizarEmpresaDto) {
    return this.bd.una(
      `update empresas set nombre = coalesce($2, nombre), cif = coalesce($3, cif),
         horas_diarias = coalesce($4, horas_diarias), dias_vacaciones = coalesce($5, dias_vacaciones)
       where id = $1 returning *`,
      [ua.empresaId, dto.nombre?.trim(), dto.cif?.trim(), dto.horas_diarias, dto.dias_vacaciones]);
  }

  @Get('usuarios')
  usuarios(@UsuarioActual() ua: UsuarioSesion) {
    // El empleado solo ve nombre y rol de sus compañeros; el admin ve todo
    const campos = ua.rol === 'admin' ? CAMPOS_USUARIO : 'id, nombre_completo, rol, activo';
    return this.bd.consulta(`select ${campos} from usuarios where empresa_id = $1 order by nombre_completo`, [ua.empresaId]);
  }

  @Patch('usuarios/:id')
  @SoloAdmin()
  async actualizarUsuario(@UsuarioActual() ua: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarUsuarioDto) {
    const destino = await this.bd.una('select id, rol from usuarios where id = $1 and empresa_id = $2', [id, ua.empresaId]);
    if (!destino) throw new NotFoundException('Usuario no encontrado');
    if (id === ua.id && (dto.rol === 'empleado' || dto.activo === false)) {
      throw new BadRequestException('No puedes quitarte el rol de administrador ni desactivarte a ti mismo');
    }
    const hash = dto.contrasena ? await cifrarContrasena(dto.contrasena) : null;
    // Cambiar contraseña, rol, desactivar o quitar el autenticador cierra sus sesiones abiertas al momento
    const revocar = !!hash || dto.activo === false || dto.restablecer_2fa || (dto.rol && dto.rol !== destino.rol);
    const usuario = await this.bd.transaccion(ua.id, async (c) => {
      const r = await c.query(
        `update usuarios set rol = coalesce($3, rol), activo = coalesce($4, activo),
           nombre_completo = coalesce($5, nombre_completo), dni = coalesce($6, dni),
           hash_contrasena = coalesce($7, hash_contrasena),
           debe_cambiar_contrasena = case when $7::text is not null then true else debe_cambiar_contrasena end
         where id = $1 and empresa_id = $2 returning ${CAMPOS_USUARIO}`,
        [id, ua.empresaId, dto.rol, dto.activo, dto.nombreCompleto?.trim(), dto.dni?.trim(), hash]);
      if (dto.restablecer_2fa) {
        await c.query('update usuarios set totp_activo = false, totp_secreto = null, totp_ultimo_paso = null where id = $1', [id]);
        await c.query('delete from codigos_recuperacion where usuario_id = $1', [id]);
        await c.query('delete from dispositivos_confianza where usuario_id = $1', [id]);
      }
      return r.rows[0];
    });
    if (revocar) await this.sesiones.revocarTodas(id);
    return usuario;
  }

  @Post('invitaciones')
  @SoloAdmin()
  async invitar(@UsuarioActual() ua: UsuarioSesion, @Body() dto: InvitacionDto) {
    // Alfabeto sin caracteres ambiguos (0/O, 1/I). 16 caracteres: no se puede adivinar
    const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const codigo = [...randomBytes(16)].map((b) => alfabeto[b % alfabeto.length]).join('');
    const email = dto.email?.trim().toLowerCase() || null;
    const inv = await this.bd.una(
      'insert into invitaciones(codigo, empresa_id, rol, creado_por, email) values ($1,$2,$3,$4,$5) returning codigo, rol, caduca_en, email',
      [codigo, ua.empresaId, dto.rol ?? 'empleado', ua.id, email]);
    const enlace = `${urlWeb()}/?codigo=${codigo}`;
    if (email) {
      const empresa = await this.bd.una('select nombre from empresas where id = $1', [ua.empresaId]);
      await this.correos.enviar({
        para: email,
        asunto: `${empresa.nombre} te invita a Jornix`,
        texto: `Te han invitado a unirte a ${empresa.nombre} en Jornix.\n\nCrea tu cuenta y elige tu contraseña en este enlace (vale 72 horas y solo se puede usar una vez):\n\n${enlace}\n`,
      });
    }
    return { ...inv, enlace };
  }

  @Get('invitaciones')
  @SoloAdmin()
  invitaciones(@UsuarioActual() ua: UsuarioSesion) {
    return this.bd.consulta(
      `select codigo, rol, email, creado_en, caduca_en, usado_en from invitaciones
        where empresa_id = $1 and usado_en is null and caduca_en > now() order by creado_en desc`, [ua.empresaId]);
  }

  @Delete('invitaciones/:codigo')
  @SoloAdmin()
  async anularInvitacion(@UsuarioActual() ua: UsuarioSesion, @Param('codigo') codigo: string) {
    const r = await this.bd.consulta(
      'delete from invitaciones where codigo = upper($1) and empresa_id = $2 and usado_en is null returning codigo', [codigo, ua.empresaId]);
    if (!r.length) throw new NotFoundException('Invitación no encontrada');
    return { ok: true };
  }
}
