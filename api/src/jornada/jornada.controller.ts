import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { BaseDatos } from '../bd.service.js';
import { SoloAdmin, type UsuarioSesion, UsuarioActual } from '../acceso/acceso.guard.js';

class FicharDto {
  @IsIn(['inicio', 'pausa', 'reanudar', 'fin']) accion: 'inicio' | 'pausa' | 'reanudar' | 'fin';
  @IsOptional() @IsDateString() momento?: string; // solo para fichajes hechos sin conexión
}

class CrearJornadaDto {
  @IsOptional() @IsUUID() usuario_id?: string;
  @IsDateString() inicio: string;
  @IsOptional() @IsDateString() fin?: string | null;
  @IsOptional() @IsInt() @Min(0) minutos_pausa?: number;
  @IsOptional() @IsString() @MaxLength(200) nota?: string;
}

class CorregirJornadaDto {
  @IsOptional() @IsDateString() inicio?: string;
  @IsOptional() @IsDateString() fin?: string | null;
  @IsString() @MaxLength(200) nota: string; // motivo obligatorio de la corrección
}

class RangoDto {
  @IsDateString() desde: string;
  @IsDateString() hasta: string;
  @IsOptional() @IsString() usuario_id?: string; // uuid o 'todos' (solo admin)
}

@Controller()
export class JornadaController {
  constructor(private readonly baseDatos: BaseDatos) {}

  /** Jornadas + pausas que cumplen una condición dentro de la empresa. */
  private async cargar(empresaId: string, condicion: string, parametros: unknown[]) {
    const jornadas = await this.baseDatos.consulta(`select * from jornadas where empresa_id = $1 and ${condicion} order by inicio`, [empresaId, ...parametros]);
    const ids = jornadas.map((j) => j.id);
    const pausas = ids.length ? await this.baseDatos.consulta('select * from pausas where jornada_id = any($1) order by inicio', [ids]) : [];
    return { jornadas, pausas };
  }

  @Post('fichaje')
  @HttpCode(200)
  async fichar(@UsuarioActual() ua: UsuarioSesion, @Body() dto: FicharDto) {
    try {
      await this.baseDatos.transaccion(ua.id, (c) => c.query('select fichar($1, $2, $3)', [ua.id, dto.accion, dto.momento ?? null]));
    } catch (e: any) {
      if (e.code === 'P0001') throw new BadRequestException(e.message);
      throw e;
    }
    return this.hoy(ua);
  }

  /** Jornada abierta y las de las últimas 36 h (cubre turnos de noche). */
  @Get('fichaje/hoy')
  hoy(@UsuarioActual() ua: UsuarioSesion) {
    return this.cargar(ua.empresaId, `usuario_id = $2 and (fin is null or inicio >= now() - interval '36 hours')`, [ua.id]);
  }

  @Get('jornadas')
  listar(@UsuarioActual() ua: UsuarioSesion, @Query() q: RangoDto) {
    const usuarioId = q.usuario_id || ua.id;
    // Si no es tuyo: 404, sin confirmar que exista
    if (ua.rol !== 'admin' && usuarioId !== ua.id) throw new NotFoundException('No encontrado');
    if (usuarioId === 'todos') return this.cargar(ua.empresaId, 'inicio >= $2 and inicio < $3', [q.desde, q.hasta]);
    if (!/^[0-9a-f-]{36}$/i.test(usuarioId)) throw new BadRequestException('usuario_id no válido');
    return this.cargar(ua.empresaId, 'usuario_id = $2 and inicio >= $3 and inicio < $4', [usuarioId, q.desde, q.hasta]);
  }

  @Post('jornadas')
  @SoloAdmin()
  async crear(@UsuarioActual() ua: UsuarioSesion, @Body() dto: CrearJornadaDto) {
    const usuarioId = dto.usuario_id ?? ua.id;
    const existe = await this.baseDatos.una('select 1 from usuarios where id = $1 and empresa_id = $2', [usuarioId, ua.empresaId]);
    if (!existe) throw new NotFoundException('Empleado no encontrado');
    const inicio = new Date(dto.inicio), fin = dto.fin ? new Date(dto.fin) : null;
    if (fin && fin < inicio) throw new BadRequestException('El fin no puede ser anterior al inicio');
    return this.baseDatos.transaccion(ua.id, async (c) => {
      const r = await c.query(
        `insert into jornadas(empresa_id, usuario_id, inicio, fin, nota, origen) values ($1,$2,$3,$4,$5,'manual') returning *`,
        [ua.empresaId, usuarioId, inicio, fin, dto.nota ?? null]);
      const minutos = dto.minutos_pausa ?? 0;
      if (minutos > 0 && fin) {
        if (minutos * 60_000 > fin.getTime() - inicio.getTime()) throw new BadRequestException('La pausa es más larga que la jornada');
        // La pausa se coloca centrada en la jornada
        const inicioPausa = new Date((inicio.getTime() + fin.getTime()) / 2 - (minutos * 60_000) / 2);
        await c.query('insert into pausas(jornada_id, empresa_id, usuario_id, inicio, fin) values ($1,$2,$3,$4,$5)',
          [r.rows[0].id, ua.empresaId, usuarioId, inicioPausa, new Date(inicioPausa.getTime() + minutos * 60_000)]);
      }
      return r.rows[0];
    }).catch((e) => {
      if (e.code === '23505') throw new BadRequestException('Ese empleado ya tiene una jornada abierta');
      throw e;
    });
  }

  @Patch('jornadas/:id')
  @SoloAdmin()
  async corregir(@UsuarioActual() ua: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CorregirJornadaDto) {
    const j = await this.baseDatos.una('select * from jornadas where id = $1 and empresa_id = $2', [id, ua.empresaId]);
    if (!j) throw new NotFoundException('Jornada no encontrada');
    const inicio = dto.inicio ? new Date(dto.inicio) : j.inicio;
    const fin = dto.fin === undefined ? j.fin : dto.fin ? new Date(dto.fin) : null;
    if (fin && fin < inicio) throw new BadRequestException('El fin no puede ser anterior al inicio');
    return this.baseDatos.transaccion(ua.id, async (c) => {
      // Las pausas no pueden quedar fuera de la jornada
      await c.query('update pausas set inicio = greatest(inicio, $2) where jornada_id = $1', [id, inicio]);
      if (fin) await c.query('update pausas set fin = least(coalesce(fin, $2), $2), inicio = least(inicio, $2) where jornada_id = $1', [id, fin]);
      const r = await c.query(`update jornadas set inicio = $2, fin = $3, nota = $4, origen = 'manual' where id = $1 returning *`, [id, inicio, fin, dto.nota]);
      return r.rows[0];
    });
  }

  @Delete('jornadas/:id')
  @SoloAdmin()
  async borrar(@UsuarioActual() ua: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string) {
    const r = await this.baseDatos.transaccion(ua.id, (c) => c.query('delete from jornadas where id = $1 and empresa_id = $2', [id, ua.empresaId]));
    if (!r.rowCount) throw new NotFoundException('Jornada no encontrada');
    return { ok: true };
  }

  /** Quién está trabajando ahora mismo. */
  @Get('equipo/estado')
  @SoloAdmin()
  estadoEquipo(@UsuarioActual() ua: UsuarioSesion) {
    return this.baseDatos.consulta(
      `select u.id as usuario_id,
              case when j.id is null then 'fuera'
                   when exists (select 1 from pausas p where p.jornada_id = j.id and p.fin is null) then 'pausa'
                   else 'trabajando' end as estado,
              j.inicio
         from usuarios u left join jornadas j on j.usuario_id = u.id and j.fin is null
        where u.empresa_id = $1`, [ua.empresaId]);
  }

  @Get('auditoria')
  @SoloAdmin()
  auditoria(@UsuarioActual() ua: UsuarioSesion, @Query('limite') limite = '100') {
    return this.baseDatos.consulta(
      `select a.*, u.nombre_completo as cambiado_por_nombre from auditoria_jornada a left join usuarios u on u.id = a.cambiado_por
        where a.empresa_id = $1 order by a.cambiado_en desc limit $2`, [ua.empresaId, Math.min(Number(limite) || 100, 500)]);
  }
}
