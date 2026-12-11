import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Db } from '../db.service.js';
import { type AuthUser, CurrentUser } from '../auth/auth.guard.js';

const TYPES = ['vacaciones', 'asuntos', 'baja', 'permiso', 'festivo'];
const STATUS = ['pendiente', 'aprobada', 'rechazada'];

class LeaveDto {
  @IsOptional() @IsUUID() user_id?: string;
  @IsIn(TYPES) type: string;
  @IsDateString() date_from: string;
  @IsDateString() date_to: string;
  @IsOptional() @IsIn(STATUS) status?: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

class UpdateLeaveDto {
  @IsOptional() @IsIn(TYPES) type?: string;
  @IsOptional() @IsDateString() date_from?: string;
  @IsOptional() @IsDateString() date_to?: string;
  @IsOptional() @IsIn(STATUS) status?: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

@Controller('leaves')
export class LeaveController {
  constructor(private readonly db: Db) {}

  /** Admin: todas. Empleado: las suyas + las aprobadas de compañeros (para ver quién falta). */
  @Get()
  list(@CurrentUser() cu: AuthUser, @Query('year') year?: string) {
    const y = Number(year) || new Date().getFullYear();
    const scope = cu.role === 'admin' ? 'true' : `(user_id = $4 or status = 'aprobada')`;
    return this.db.query(
      `select * from leave_requests where company_id = $1 and date_from <= $3 and date_to >= $2 and ${scope}
        order by date_from desc`,
      cu.role === 'admin' ? [cu.companyId, `${y}-01-01`, `${y}-12-31`] : [cu.companyId, `${y}-01-01`, `${y}-12-31`, cu.id]);
  }

  @Post()
  async create(@CurrentUser() cu: AuthUser, @Body() dto: LeaveDto) {
    if (dto.date_to < dto.date_from) throw new BadRequestException('La fecha final es anterior a la inicial');
    const admin = cu.role === 'admin';
    const userId = admin && dto.user_id ? dto.user_id : cu.id;
    if (admin) {
      const u = await this.db.one('select 1 from users where id = $1 and company_id = $2', [userId, cu.companyId]);
      if (!u) throw new NotFoundException('Empleado no encontrado');
    }
    const status = admin ? dto.status ?? 'aprobada' : 'pendiente';
    return this.db.one(
      `insert into leave_requests(company_id, user_id, type, date_from, date_to, status, note, reviewed_by, reviewed_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
      [cu.companyId, userId, dto.type, dto.date_from, dto.date_to, status, dto.note ?? null,
        admin && status !== 'pendiente' ? cu.id : null, admin && status !== 'pendiente' ? new Date() : null]);
  }

  /** El admin aprueba/rechaza/edita. El empleado solo puede editar sus solicitudes pendientes. */
  @Patch(':id')
  async update(@CurrentUser() cu: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeaveDto) {
    const l = await this.db.one('select * from leave_requests where id = $1 and company_id = $2', [id, cu.companyId]);
    if (!l) throw new NotFoundException('Ausencia no encontrada');
    const admin = cu.role === 'admin';
    if (!admin && (l.user_id !== cu.id || l.status !== 'pendiente')) throw new ForbiddenException('Solo puedes cambiar tus solicitudes pendientes');
    if (!admin && dto.status) throw new ForbiddenException('Solo un administrador puede aprobar');
    const from = dto.date_from ?? l.date_from, to = dto.date_to ?? l.date_to;
    if (to < from) throw new BadRequestException('La fecha final es anterior a la inicial');
    const reviewed = admin && dto.status && dto.status !== l.status;
    return this.db.one(
      `update leave_requests set type = coalesce($2, type), date_from = $3, date_to = $4, status = coalesce($5, status),
         note = coalesce($6, note),
         reviewed_by = case when $7 then $8::uuid else reviewed_by end,
         reviewed_at = case when $7 then now() else reviewed_at end
       where id = $1 returning *`,
      [id, dto.type, from, to, dto.status, dto.note, !!reviewed, cu.id]);
  }

  @Delete(':id')
  async remove(@CurrentUser() cu: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const l = await this.db.one('select * from leave_requests where id = $1 and company_id = $2', [id, cu.companyId]);
    if (!l) throw new NotFoundException('Ausencia no encontrada');
    if (cu.role !== 'admin' && (l.user_id !== cu.id || l.status !== 'pendiente')) throw new ForbiddenException('Solo puedes borrar tus solicitudes pendientes');
    await this.db.query('delete from leave_requests where id = $1', [id]);
    return { ok: true };
  }
}
