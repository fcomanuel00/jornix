import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { Db } from '../db.service.js';
import { AdminOnly, type AuthUser, CurrentUser } from '../auth/auth.guard.js';

class ClockDto {
  @IsIn(['start', 'pause', 'resume', 'end']) action: 'start' | 'pause' | 'resume' | 'end';
  @IsOptional() @IsDateString() at?: string; // solo para fichajes hechos sin conexión
}

class WorkdayDto {
  @IsOptional() @IsUUID() user_id?: string;
  @IsDateString() started_at: string;
  @IsOptional() @IsDateString() ended_at?: string | null;
  @IsOptional() @IsInt() @Min(0) pause_minutes?: number;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

class UpdateWorkdayDto {
  @IsOptional() @IsDateString() started_at?: string;
  @IsOptional() @IsDateString() ended_at?: string | null;
  @IsString() @MaxLength(200) note: string; // motivo obligatorio de la corrección
}

class RangeQuery {
  @IsDateString() from: string;
  @IsDateString() to: string;
  @IsOptional() @IsString() user_id?: string; // uuid o 'all' (solo admin)
}

@Controller()
export class TimeController {
  constructor(private readonly db: Db) {}

  /** Jornadas + pausas en un rango. Los empleados solo ven las suyas. */
  private async load(companyId: string, where: string, params: unknown[]) {
    const days = await this.db.query(`select * from workdays where company_id = $1 and ${where} order by started_at`, [companyId, ...params]);
    const ids = days.map((d) => d.id);
    const pauses = ids.length ? await this.db.query('select * from pauses where workday_id = any($1) order by started_at', [ids]) : [];
    return { days, pauses };
  }

  @Post('clock')
  @HttpCode(200)
  async clock(@CurrentUser() cu: AuthUser, @Body() dto: ClockDto) {
    try {
      await this.db.tx(cu.id, (c) => c.query('select clock($1, $2, $3)', [cu.id, dto.action, dto.at ?? null]));
    } catch (e: any) {
      if (e.code === 'P0001') throw new BadRequestException(e.message);
      throw e;
    }
    return this.today(cu);
  }

  /** Jornada abierta y las de las últimas 36 h (cubre turnos de noche). */
  @Get('clock/today')
  today(@CurrentUser() cu: AuthUser) {
    return this.load(cu.companyId, `user_id = $2 and (ended_at is null or started_at >= now() - interval '36 hours')`, [cu.id]);
  }

  @Get('workdays')
  async list(@CurrentUser() cu: AuthUser, @Query() q: RangeQuery) {
    let userId = q.user_id || cu.id;
    if (cu.role !== 'admin' && userId !== cu.id) throw new ForbiddenException('Solo puedes ver tus registros');
    if (userId === 'all') return this.load(cu.companyId, 'started_at >= $2 and started_at < $3', [q.from, q.to]);
    if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new BadRequestException('user_id no válido');
    return this.load(cu.companyId, 'user_id = $2 and started_at >= $3 and started_at < $4', [userId, q.from, q.to]);
  }

  @Post('workdays')
  @AdminOnly()
  async create(@CurrentUser() cu: AuthUser, @Body() dto: WorkdayDto) {
    const userId = dto.user_id ?? cu.id;
    const u = await this.db.one('select 1 from users where id = $1 and company_id = $2', [userId, cu.companyId]);
    if (!u) throw new NotFoundException('Empleado no encontrado');
    const start = new Date(dto.started_at), end = dto.ended_at ? new Date(dto.ended_at) : null;
    if (end && end < start) throw new BadRequestException('El fin no puede ser anterior al inicio');
    return this.db.tx(cu.id, async (c) => {
      const r = await c.query(
        `insert into workdays(company_id, user_id, started_at, ended_at, note, source) values ($1,$2,$3,$4,$5,'manual') returning *`,
        [cu.companyId, userId, start, end, dto.note ?? null]);
      const min = dto.pause_minutes ?? 0;
      if (min > 0 && end) {
        if (min * 60_000 > end.getTime() - start.getTime()) throw new BadRequestException('La pausa es más larga que la jornada');
        const ps = new Date((start.getTime() + end.getTime()) / 2 - (min * 60_000) / 2);
        await c.query('insert into pauses(workday_id, company_id, user_id, started_at, ended_at) values ($1,$2,$3,$4,$5)',
          [r.rows[0].id, cu.companyId, userId, ps, new Date(ps.getTime() + min * 60_000)]);
      }
      return r.rows[0];
    }).catch((e) => {
      if (e.code === '23505') throw new BadRequestException('Ese empleado ya tiene una jornada abierta');
      throw e;
    });
  }

  @Patch('workdays/:id')
  @AdminOnly()
  async update(@CurrentUser() cu: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWorkdayDto) {
    const wd = await this.db.one('select * from workdays where id = $1 and company_id = $2', [id, cu.companyId]);
    if (!wd) throw new NotFoundException('Jornada no encontrada');
    const start = dto.started_at ? new Date(dto.started_at) : wd.started_at;
    const end = dto.ended_at === undefined ? wd.ended_at : dto.ended_at ? new Date(dto.ended_at) : null;
    if (end && end < start) throw new BadRequestException('El fin no puede ser anterior al inicio');
    return this.db.tx(cu.id, async (c) => {
      // Las pausas no pueden quedar fuera de la jornada
      await c.query('update pauses set started_at = greatest(started_at, $2) where workday_id = $1', [id, start]);
      if (end) await c.query('update pauses set ended_at = least(coalesce(ended_at, $2), $2), started_at = least(started_at, $2) where workday_id = $1', [id, end]);
      const r = await c.query(`update workdays set started_at = $2, ended_at = $3, note = $4, source = 'manual' where id = $1 returning *`, [id, start, end, dto.note]);
      return r.rows[0];
    });
  }

  @Delete('workdays/:id')
  @AdminOnly()
  async remove(@CurrentUser() cu: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const n = await this.db.tx(cu.id, (c) => c.query('delete from workdays where id = $1 and company_id = $2', [id, cu.companyId]));
    if (!n.rowCount) throw new NotFoundException('Jornada no encontrada');
    return { ok: true };
  }

  /** Quién está trabajando ahora mismo. */
  @Get('team/status')
  @AdminOnly()
  status(@CurrentUser() cu: AuthUser) {
    return this.db.query(
      `select u.id as user_id,
              case when w.id is null then 'off'
                   when exists (select 1 from pauses p where p.workday_id = w.id and p.ended_at is null) then 'paused'
                   else 'working' end as status,
              w.started_at
         from users u left join workdays w on w.user_id = u.id and w.ended_at is null
        where u.company_id = $1`, [cu.companyId]);
  }

  @Get('audit')
  @AdminOnly()
  audit(@CurrentUser() cu: AuthUser, @Query('limit') limit = '100') {
    return this.db.query(
      `select a.*, u.full_name as changed_by_name from time_audit a left join users u on u.id = a.changed_by
        where a.company_id = $1 order by a.changed_at desc limit $2`, [cu.companyId, Math.min(Number(limit) || 100, 500)]);
  }
}
