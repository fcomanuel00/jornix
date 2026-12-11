import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, HttpException, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { IsEmail, IsIn, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';
import { Db } from '../db.service.js';
import { type AuthUser, CurrentUser, Public } from './auth.guard.js';

class RegisterDto {
  @IsEmail({}, { message: 'Email no válido' }) email: string;
  @IsString() @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' }) @MaxLength(100) password: string;
  @IsString() @Length(2, 120, { message: 'Escribe tu nombre' }) fullName: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsIn(['create', 'join']) mode: 'create' | 'join';
  @IsOptional() @IsString() @MaxLength(120) companyName?: string;
  @IsOptional() @IsString() @MaxLength(20) cif?: string;
  @IsOptional() @IsString() @MaxLength(20) code?: string;
}

class LoginDto {
  @IsEmail({}, { message: 'Email no válido' }) email: string;
  @IsString() @MaxLength(100) password: string;
}

class UpdateMeDto {
  @IsOptional() @IsString() @Length(2, 120) fullName?: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsOptional() @IsString() currentPassword?: string;
  @IsOptional() @IsString() @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' }) @MaxLength(100) newPassword?: string;
}

// Límite simple contra fuerza bruta: 10 intentos fallidos por IP+email cada 15 min
const attempts = new Map<string, { n: number; until: number }>();
function checkRate(key: string) {
  const a = attempts.get(key);
  if (a && a.until > Date.now() && a.n >= 10) throw new HttpException('Demasiados intentos. Espera unos minutos.', 429);
}
function fail(key: string) {
  const a = attempts.get(key);
  if (!a || a.until < Date.now()) attempts.set(key, { n: 1, until: Date.now() + 15 * 60_000 });
  else a.n++;
}

export const USER_FIELDS = 'id, email, full_name, dni, role, active, created_at';

@Controller()
export class AuthController {
  constructor(private readonly db: Db, private readonly jwt: JwtService) {}

  private sign(u: { id: string; token_version: number }) {
    return this.jwt.signAsync({ sub: u.id, v: u.token_version });
  }

  @Public()
  @Post('auth/register')
  async register(@Body() dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const hash = await bcrypt.hash(dto.password, 11);
    const user = await this.db.tx(null, async (c) => {
      const exists = await c.query('select 1 from users where lower(email) = $1', [email]);
      if (exists.rowCount) throw new ConflictException('Ese email ya está registrado');
      let companyId: string, role: string;
      if (dto.mode === 'create') {
        if (!dto.companyName || dto.companyName.trim().length < 2) throw new BadRequestException('Escribe el nombre de la empresa');
        const r = await c.query('insert into companies(name, cif) values ($1, $2) returning id', [dto.companyName.trim(), dto.cif?.trim() || null]);
        companyId = r.rows[0].id; role = 'admin';
      } else {
        const r = await c.query(
          `select code, company_id, role from invitations where code = upper(trim($1)) and used_at is null and expires_at > now() for update`, [dto.code ?? '']);
        if (!r.rowCount) throw new BadRequestException('Código de invitación no válido o caducado');
        companyId = r.rows[0].company_id; role = r.rows[0].role;
      }
      const u = await c.query(
        `insert into users(company_id, email, password_hash, full_name, dni, role) values ($1,$2,$3,$4,$5,$6) returning id, token_version`,
        [companyId, email, hash, dto.fullName.trim(), dto.dni?.trim() || null, role]);
      if (dto.mode === 'join') await c.query('update invitations set used_by = $1, used_at = now() where code = upper(trim($2))', [u.rows[0].id, dto.code]);
      return u.rows[0];
    });
    return { token: await this.sign(user) };
  }

  @Public()
  @HttpCode(200)
  @Post('auth/login')
  async login(@Body() dto: LoginDto, @Req() req: any) {
    const email = dto.email.trim().toLowerCase();
    const key = `${req.ip}|${email}`;
    checkRate(key);
    const u = await this.db.one('select id, password_hash, active, token_version from users where lower(email) = $1', [email]);
    const ok = u && (await bcrypt.compare(dto.password, u.password_hash));
    if (!ok) { fail(key); throw new UnauthorizedException('Email o contraseña incorrectos'); }
    if (!u.active) throw new UnauthorizedException('Tu usuario está desactivado. Habla con tu empresa.');
    attempts.delete(key);
    return { token: await this.sign(u) };
  }

  @Get('me')
  async me(@CurrentUser() cu: AuthUser) {
    const user = await this.db.one(`select ${USER_FIELDS} from users where id = $1`, [cu.id]);
    const company = await this.db.one('select * from companies where id = $1', [cu.companyId]);
    return { user, company };
  }

  @Patch('me')
  async updateMe(@CurrentUser() cu: AuthUser, @Body() dto: UpdateMeDto) {
    if (dto.newPassword) {
      const u = await this.db.one('select password_hash from users where id = $1', [cu.id]);
      if (!dto.currentPassword || !(await bcrypt.compare(dto.currentPassword, u.password_hash))) throw new BadRequestException('La contraseña actual no es correcta');
      const hash = await bcrypt.hash(dto.newPassword, 11);
      const r = await this.db.one('update users set password_hash = $2, token_version = token_version + 1 where id = $1 returning id, token_version', [cu.id, hash]);
      const user = await this.db.one(`update users set full_name = coalesce($2, full_name), dni = coalesce($3, dni) where id = $1 returning ${USER_FIELDS}`, [cu.id, dto.fullName?.trim(), dto.dni?.trim()]);
      return { user, token: await this.sign(r) };
    }
    const user = await this.db.one(
      `update users set full_name = coalesce($2, full_name), dni = coalesce($3, dni) where id = $1 returning ${USER_FIELDS}`,
      [cu.id, dto.fullName?.trim(), dto.dni?.trim()]);
    return { user };
  }
}
