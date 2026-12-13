import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, HttpException, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { IsEmail, IsIn, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';
import { Bd } from '../bd.service.js';
import { Publica, type UsuarioSesion, UsuarioActual } from './acceso.guard.js';

class RegistroDto {
  @IsEmail({}, { message: 'Email no válido' }) email: string;
  @IsString() @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' }) @MaxLength(100) contrasena: string;
  @IsString() @Length(2, 120, { message: 'Escribe tu nombre' }) nombreCompleto: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsIn(['crear', 'unirse']) modo: 'crear' | 'unirse';
  @IsOptional() @IsString() @MaxLength(120) nombreEmpresa?: string;
  @IsOptional() @IsString() @MaxLength(20) cif?: string;
  @IsOptional() @IsString() @MaxLength(20) codigo?: string;
}

class EntrarDto {
  @IsEmail({}, { message: 'Email no válido' }) email: string;
  @IsString() @MaxLength(100) contrasena: string;
}

class ActualizarYoDto {
  @IsOptional() @IsString() @Length(2, 120) nombreCompleto?: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsOptional() @IsString() contrasenaActual?: string;
  @IsOptional() @IsString() @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' }) @MaxLength(100) contrasenaNueva?: string;
}

// Límite simple contra fuerza bruta: 10 intentos fallidos por IP+email cada 15 min
const intentos = new Map<string, { n: number; hasta: number }>();
function comprobarIntentos(clave: string) {
  const a = intentos.get(clave);
  if (a && a.hasta > Date.now() && a.n >= 10) throw new HttpException('Demasiados intentos. Espera unos minutos.', 429);
}
function anotarFallo(clave: string) {
  const a = intentos.get(clave);
  if (!a || a.hasta < Date.now()) intentos.set(clave, { n: 1, hasta: Date.now() + 15 * 60_000 });
  else a.n++;
}

export const CAMPOS_USUARIO = 'id, email, nombre_completo, dni, rol, activo, creado_en';

@Controller()
export class AccesoController {
  constructor(private readonly bd: Bd, private readonly jwt: JwtService) {}

  private firmar(u: { id: string; version_token: number }) {
    return this.jwt.signAsync({ sub: u.id, v: u.version_token });
  }

  @Publica()
  @Post('acceso/registro')
  async registro(@Body() dto: RegistroDto) {
    const email = dto.email.trim().toLowerCase();
    const hash = await bcrypt.hash(dto.contrasena, 11);
    const usuario = await this.bd.transaccion(null, async (c) => {
      const existe = await c.query('select 1 from usuarios where lower(email) = $1', [email]);
      if (existe.rowCount) throw new ConflictException('Ese email ya está registrado');
      let empresaId: string, rol: string;
      if (dto.modo === 'crear') {
        if (!dto.nombreEmpresa || dto.nombreEmpresa.trim().length < 2) throw new BadRequestException('Escribe el nombre de la empresa');
        const r = await c.query('insert into empresas(nombre, cif) values ($1, $2) returning id', [dto.nombreEmpresa.trim(), dto.cif?.trim() || null]);
        empresaId = r.rows[0].id; rol = 'admin';
      } else {
        const r = await c.query(
          `select codigo, empresa_id, rol from invitaciones where codigo = upper(trim($1)) and usado_en is null and caduca_en > now() for update`, [dto.codigo ?? '']);
        if (!r.rowCount) throw new BadRequestException('Código de invitación no válido o caducado');
        empresaId = r.rows[0].empresa_id; rol = r.rows[0].rol;
      }
      const u = await c.query(
        `insert into usuarios(empresa_id, email, hash_contrasena, nombre_completo, dni, rol) values ($1,$2,$3,$4,$5,$6) returning id, version_token`,
        [empresaId, email, hash, dto.nombreCompleto.trim(), dto.dni?.trim() || null, rol]);
      if (dto.modo === 'unirse') await c.query('update invitaciones set usado_por = $1, usado_en = now() where codigo = upper(trim($2))', [u.rows[0].id, dto.codigo]);
      return u.rows[0];
    });
    return { token: await this.firmar(usuario) };
  }

  @Publica()
  @HttpCode(200)
  @Post('acceso/entrar')
  async entrar(@Body() dto: EntrarDto, @Req() peticion: any) {
    const email = dto.email.trim().toLowerCase();
    const clave = `${peticion.ip}|${email}`;
    comprobarIntentos(clave);
    const u = await this.bd.una('select id, hash_contrasena, activo, version_token from usuarios where lower(email) = $1', [email]);
    const correcta = u && (await bcrypt.compare(dto.contrasena, u.hash_contrasena));
    if (!correcta) { anotarFallo(clave); throw new UnauthorizedException('Email o contraseña incorrectos'); }
    if (!u.activo) throw new UnauthorizedException('Tu usuario está desactivado. Habla con tu empresa.');
    intentos.delete(clave);
    return { token: await this.firmar(u) };
  }

  @Get('yo')
  async yo(@UsuarioActual() ua: UsuarioSesion) {
    const usuario = await this.bd.una(`select ${CAMPOS_USUARIO} from usuarios where id = $1`, [ua.id]);
    const empresa = await this.bd.una('select * from empresas where id = $1', [ua.empresaId]);
    return { usuario, empresa };
  }

  @Patch('yo')
  async actualizarYo(@UsuarioActual() ua: UsuarioSesion, @Body() dto: ActualizarYoDto) {
    let token: string | undefined;
    if (dto.contrasenaNueva) {
      const u = await this.bd.una('select hash_contrasena from usuarios where id = $1', [ua.id]);
      if (!dto.contrasenaActual || !(await bcrypt.compare(dto.contrasenaActual, u.hash_contrasena))) {
        throw new BadRequestException('La contraseña actual no es correcta');
      }
      const hash = await bcrypt.hash(dto.contrasenaNueva, 11);
      // Cambiar la contraseña cierra las demás sesiones; devolvemos un token nuevo para esta
      const r = await this.bd.una('update usuarios set hash_contrasena = $2, version_token = version_token + 1 where id = $1 returning id, version_token', [ua.id, hash]);
      token = await this.firmar(r);
    }
    const usuario = await this.bd.una(
      `update usuarios set nombre_completo = coalesce($2, nombre_completo), dni = coalesce($3, dni) where id = $1 returning ${CAMPOS_USUARIO}`,
      [ua.id, dto.nombreCompleto?.trim(), dto.dni?.trim()]);
    return { usuario, token };
  }
}
