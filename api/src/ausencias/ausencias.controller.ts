import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { BaseDatos } from '../bd.service.js';
import { type UsuarioSesion, UsuarioActual } from '../acceso/acceso.guard.js';

const TIPOS = ['vacaciones', 'asuntos', 'baja', 'permiso', 'festivo'];
const ESTADOS = ['pendiente', 'aprobada', 'rechazada'];

class CrearAusenciaDto {
  @IsOptional() @IsUUID() usuario_id?: string;
  @IsIn(TIPOS) tipo: string;
  @IsDateString() fecha_desde: string;
  @IsDateString() fecha_hasta: string;
  @IsOptional() @IsIn(ESTADOS) estado?: string;
  @IsOptional() @IsString() @MaxLength(200) nota?: string;
}

class ActualizarAusenciaDto {
  @IsOptional() @IsIn(TIPOS) tipo?: string;
  @IsOptional() @IsDateString() fecha_desde?: string;
  @IsOptional() @IsDateString() fecha_hasta?: string;
  @IsOptional() @IsIn(ESTADOS) estado?: string;
  @IsOptional() @IsString() @MaxLength(200) nota?: string;
}

@Controller('ausencias')
export class AusenciasController {
  constructor(private readonly baseDatos: BaseDatos) {}

  /** Admin: todas. Empleado: las suyas + las aprobadas de compañeros (para ver quién falta). */
  @Get()
  listar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Query('anio') anio?: string) {
    const anioConsulta = Number(anio) || new Date().getFullYear();
    const esAdmin = sesionUsuario.rol === 'admin';
    const alcance = esAdmin ? 'true' : `(usuario_id = $4 or estado = 'aprobada')`;
    const parametros: unknown[] = [sesionUsuario.empresaId, `${anioConsulta}-01-01`, `${anioConsulta}-12-31`];
    if (!esAdmin) parametros.push(sesionUsuario.id);
    return this.baseDatos.consulta(
      `select * from ausencias where empresa_id = $1 and fecha_desde <= $3 and fecha_hasta >= $2 and ${alcance} order by fecha_desde desc`, parametros);
  }

  @Post()
  async crear(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: CrearAusenciaDto) {
    if (dto.fecha_hasta < dto.fecha_desde) throw new BadRequestException('La fecha final es anterior a la inicial');
    const esAdmin = sesionUsuario.rol === 'admin';
    const usuarioId = esAdmin && dto.usuario_id ? dto.usuario_id : sesionUsuario.id;
    if (esAdmin) {
      const existe = await this.baseDatos.una('select 1 from usuarios where id = $1 and empresa_id = $2', [usuarioId, sesionUsuario.empresaId]);
      if (!existe) throw new NotFoundException('Empleado no encontrado');
    }
    // El empleado nunca puede autoaprobarse
    const estado = esAdmin ? dto.estado ?? 'aprobada' : 'pendiente';
    const revisada = esAdmin && estado !== 'pendiente';
    return this.baseDatos.una(
      `insert into ausencias(empresa_id, usuario_id, tipo, fecha_desde, fecha_hasta, estado, nota, revisado_por, revisado_en)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
      [sesionUsuario.empresaId, usuarioId, dto.tipo, dto.fecha_desde, dto.fecha_hasta, estado, dto.nota ?? null,
        revisada ? sesionUsuario.id : null, revisada ? new Date() : null]);
  }

  /** El admin aprueba/rechaza/edita. El empleado solo puede editar sus solicitudes pendientes. */
  @Patch(':id')
  async actualizar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarAusenciaDto) {
    const anioConsulta = await this.baseDatos.una('select * from ausencias where id = $1 and empresa_id = $2', [id, sesionUsuario.empresaId]);
    if (!anioConsulta) throw new NotFoundException('Ausencia no encontrada');
    const esAdmin = sesionUsuario.rol === 'admin';
    if (!esAdmin && anioConsulta.usuario_id !== sesionUsuario.id) throw new NotFoundException('Ausencia no encontrada');
    if (!esAdmin && anioConsulta.estado !== 'pendiente') throw new ForbiddenException('Solo puedes cambiar tus solicitudes pendientes');
    if (!esAdmin && dto.estado) throw new ForbiddenException('Solo un administrador puede aprobar');
    const desde = dto.fecha_desde ?? anioConsulta.fecha_desde, hasta = dto.fecha_hasta ?? anioConsulta.fecha_hasta;
    if (hasta < desde) throw new BadRequestException('La fecha final es anterior a la inicial');
    const revisada = esAdmin && dto.estado && dto.estado !== anioConsulta.estado;
    return this.baseDatos.una(
      `update ausencias set tipo = coalesce($2, tipo), fecha_desde = $3, fecha_hasta = $4, estado = coalesce($5, estado),
         nota = coalesce($6, nota),
         revisado_por = case when $7 then $8::uuid else revisado_por end,
         revisado_en = case when $7 then now() else revisado_en end
       where id = $1 returning *`,
      [id, dto.tipo, desde, hasta, dto.estado, dto.nota, !!revisada, sesionUsuario.id]);
  }

  @Delete(':id')
  async borrar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string) {
    const anioConsulta = await this.baseDatos.una('select * from ausencias where id = $1 and empresa_id = $2', [id, sesionUsuario.empresaId]);
    if (!anioConsulta || (sesionUsuario.rol !== 'admin' && anioConsulta.usuario_id !== sesionUsuario.id)) throw new NotFoundException('Ausencia no encontrada');
    if (sesionUsuario.rol !== 'admin' && anioConsulta.estado !== 'pendiente') throw new ForbiddenException('Solo puedes borrar tus solicitudes pendientes');
    await this.baseDatos.consulta('delete from ausencias where id = $1', [id]);
    return { ok: true };
  }
}
