import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Bd } from '../bd.service.js';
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
}

class InvitacionDto {
  @IsOptional() @IsIn(['admin', 'empleado']) rol?: 'admin' | 'empleado';
}

@Controller()
export class EmpresaController {
  constructor(private readonly bd: Bd) {}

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
    // Cambiar contraseña, rol o desactivar cierra sus sesiones abiertas
    const revocar = !!hash || dto.activo === false || (dto.rol && dto.rol !== destino.rol);
    return this.bd.una(
      `update usuarios set rol = coalesce($3, rol), activo = coalesce($4, activo),
         nombre_completo = coalesce($5, nombre_completo), dni = coalesce($6, dni),
         hash_contrasena = coalesce($7, hash_contrasena),
         version_token = version_token + $8
       where id = $1 and empresa_id = $2 returning ${CAMPOS_USUARIO}`,
      [id, ua.empresaId, dto.rol, dto.activo, dto.nombreCompleto?.trim(), dto.dni?.trim(), hash, revocar ? 1 : 0]);
  }

  @Post('invitaciones')
  @SoloAdmin()
  invitar(@UsuarioActual() ua: UsuarioSesion, @Body() dto: InvitacionDto) {
    // Alfabeto sin caracteres ambiguos (0/O, 1/I)
    const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const codigo = [...randomBytes(8)].map((b) => alfabeto[b % alfabeto.length]).join('');
    return this.bd.una(
      'insert into invitaciones(codigo, empresa_id, rol, creado_por) values ($1,$2,$3,$4) returning codigo, rol, caduca_en',
      [codigo, ua.empresaId, dto.rol ?? 'empleado', ua.id]);
  }

  @Get('invitaciones')
  @SoloAdmin()
  invitaciones(@UsuarioActual() ua: UsuarioSesion) {
    return this.bd.consulta(
      `select codigo, rol, creado_en, caduca_en, usado_en from invitaciones
        where empresa_id = $1 and usado_en is null and caduca_en > now() order by creado_en desc`, [ua.empresaId]);
  }
}
