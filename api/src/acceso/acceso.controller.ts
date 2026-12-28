import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { IsEmail, IsIn, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';
import { Bd } from '../bd.service.js';
import { Publica, type UsuarioSesion, UsuarioActual } from './acceso.guard.js';
import { anotarFallo, comprobarBloqueo, limpiarFallos } from './bloqueo.js';
import { cifrarContrasena, comprobarContrasena, gastarTiempo, LARGO_MAXIMO, LARGO_MINIMO } from './contrasenas.js';

class RegistroDto {
  @IsEmail({}, { message: 'Email no válido' }) email: string;
  @IsString() @MinLength(LARGO_MINIMO, { message: `La contraseña debe tener entre ${LARGO_MINIMO} y ${LARGO_MAXIMO} caracteres` }) @MaxLength(LARGO_MAXIMO, { message: `La contraseña debe tener entre ${LARGO_MINIMO} y ${LARGO_MAXIMO} caracteres` }) contrasena: string;
  @IsString() @Length(2, 120, { message: 'Escribe tu nombre' }) nombreCompleto: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsIn(['crear', 'unirse']) modo: 'crear' | 'unirse';
  @IsOptional() @IsString() @MaxLength(120) nombreEmpresa?: string;
  @IsOptional() @IsString() @MaxLength(20) cif?: string;
  @IsOptional() @IsString() @MaxLength(20) codigo?: string;
}

class EntrarDto {
  @IsEmail({}, { message: 'Email no válido' }) email: string;
  @IsString() @MaxLength(LARGO_MAXIMO) contrasena: string;
}

class ActualizarYoDto {
  @IsOptional() @IsString() @Length(2, 120) nombreCompleto?: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsOptional() @IsString() contrasenaActual?: string;
  @IsOptional() @IsString() @MinLength(LARGO_MINIMO, { message: `La contraseña debe tener entre ${LARGO_MINIMO} y ${LARGO_MAXIMO} caracteres` }) @MaxLength(LARGO_MAXIMO) contrasenaNueva?: string;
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
    const hash = await cifrarContrasena(dto.contrasena);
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
    const ip = String(peticion.ip);
    await comprobarBloqueo(this.bd, email, ip);
    const u = await this.bd.una('select id, hash_contrasena, activo, version_token from usuarios where lower(email) = $1', [email]);
    let correcta = false;
    if (u) {
      const r = await comprobarContrasena(u.hash_contrasena, dto.contrasena);
      correcta = r.correcta;
      // Hash antiguo (bcrypt) o con parámetros viejos: se renueva con Argon2id sin que el usuario note nada
      if (r.renovar) await this.bd.consulta('update usuarios set hash_contrasena = $2 where id = $1', [u.id, await cifrarContrasena(dto.contrasena)]);
    } else {
      await gastarTiempo(dto.contrasena); // mismo coste que con cuenta real: no se distingue si el email existe
    }
    if (!correcta) { await anotarFallo(this.bd, email, ip); throw new UnauthorizedException('Email o contraseña incorrectos'); }
    if (!u.activo) throw new UnauthorizedException('Tu usuario está desactivado. Habla con tu empresa.');
    await limpiarFallos(this.bd, email);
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
      if (!dto.contrasenaActual || !(await comprobarContrasena(u.hash_contrasena, dto.contrasenaActual)).correcta) {
        throw new BadRequestException('La contraseña actual no es correcta');
      }
      const hash = await cifrarContrasena(dto.contrasenaNueva);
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
