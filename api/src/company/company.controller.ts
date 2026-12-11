import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Db } from '../db.service.js';
import { AdminOnly, type AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { USER_FIELDS } from '../auth/auth.controller.js';

class UpdateCompanyDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsString() @MaxLength(20) cif?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(24) daily_hours?: number;
  @IsOptional() @IsInt() @Min(0) @Max(60) vacation_days?: number;
}

class UpdateUserDto {
  @IsOptional() @IsIn(['admin', 'employee']) role?: 'admin' | 'employee';
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @Length(2, 120) fullName?: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsOptional() @IsString() @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' }) @MaxLength(100) password?: string;
}

class InviteDto {
  @IsOptional() @IsIn(['admin', 'employee']) role?: 'admin' | 'employee';
}

@Controller()
export class CompanyController {
  constructor(private readonly db: Db) {}

  @Patch('company')
  @AdminOnly()
  async update(@CurrentUser() cu: AuthUser, @Body() dto: UpdateCompanyDto) {
    return this.db.one(
      `update companies set name = coalesce($2, name), cif = coalesce($3, cif),
         daily_hours = coalesce($4, daily_hours), vacation_days = coalesce($5, vacation_days)
       where id = $1 returning *`,
      [cu.companyId, dto.name?.trim(), dto.cif?.trim(), dto.daily_hours, dto.vacation_days]);
  }

  @Get('users')
  users(@CurrentUser() cu: AuthUser) {
    // Los empleados solo ven nombre y rol de sus compañeros; el admin ve todo
    const fields = cu.role === 'admin' ? USER_FIELDS : 'id, full_name, role, active';
    return this.db.query(`select ${fields} from users where company_id = $1 order by full_name`, [cu.companyId]);
  }

  @Patch('users/:id')
  @AdminOnly()
  async updateUser(@CurrentUser() cu: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    const target = await this.db.one('select id, role from users where id = $1 and company_id = $2', [id, cu.companyId]);
    if (!target) throw new NotFoundException('Usuario no encontrado');
    if (id === cu.id && (dto.role === 'employee' || dto.active === false)) {
      throw new BadRequestException('No puedes quitarte el rol de administrador ni desactivarte a ti mismo');
    }
    const hash = dto.password ? await bcrypt.hash(dto.password, 11) : null;
    // Cambiar contraseña, rol o desactivar cierra sus sesiones abiertas
    const revoke = !!hash || dto.active === false || (dto.role && dto.role !== target.role);
    return this.db.one(
      `update users set role = coalesce($3, role), active = coalesce($4, active),
         full_name = coalesce($5, full_name), dni = coalesce($6, dni),
         password_hash = coalesce($7, password_hash),
         token_version = token_version + $8
       where id = $1 and company_id = $2 returning ${USER_FIELDS}`,
      [id, cu.companyId, dto.role, dto.active, dto.fullName?.trim(), dto.dni?.trim(), hash, revoke ? 1 : 0]);
  }

  @Post('invitations')
  @AdminOnly()
  async invite(@CurrentUser() cu: AuthUser, @Body() dto: InviteDto) {
    // Alfabeto sin caracteres ambiguos (0/O, 1/I)
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const code = [...randomBytes(8)].map((b) => alphabet[b % alphabet.length]).join('');
    return this.db.one(
      'insert into invitations(code, company_id, role, created_by) values ($1,$2,$3,$4) returning code, role, expires_at',
      [code, cu.companyId, dto.role ?? 'employee', cu.id]);
  }

  @Get('invitations')
  @AdminOnly()
  invitations(@CurrentUser() cu: AuthUser) {
    return this.db.query(
      `select code, role, created_at, expires_at, used_at from invitations
        where company_id = $1 and used_at is null and expires_at > now() order by created_at desc`, [cu.companyId]);
  }
}
