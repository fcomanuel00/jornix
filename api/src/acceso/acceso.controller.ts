import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Patch, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Equals, IsEmail, IsIn, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { Actividad } from '../actividad.service.js';
import { BaseDatos } from '../bd.service.js';
import { DIAS_PRUEBA, enSoloLectura, limiteUsuarios } from '../config/planes.js';
import { Correos, urlWeb } from '../correo.service.js';
import { Fases, NoSuplantable, Publica, PermitirSiDebeCambiar, SalirComo, SiempreEscribible, type UsuarioSesion, UsuarioActual } from './acceso.guard.js';
import { anotarFallo, comprobarBloqueo, LIMITES_ENTRADA, limpiarFallos } from './bloqueo.js';
import { cifrarContrasena, comprobarContrasena, gastarTiempo, LARGO_MAXIMO, LARGO_MINIMO } from './contrasenas.js';
import { COOKIE_DISPOSITIVO, type Fase, leerCookies, Sesiones, sha256, tokenAleatorio } from './sesiones.service.js';

const MENSAJE_LARGO = `La contraseña debe tener entre ${LARGO_MINIMO} y ${LARGO_MAXIMO} caracteres`;

class RegistroDto {
  @IsEmail({}, { message: 'Email no válido' }) email: string;
  @IsString() @MinLength(LARGO_MINIMO, { message: MENSAJE_LARGO }) @MaxLength(LARGO_MAXIMO, { message: MENSAJE_LARGO }) contrasena: string;
  @IsString() @Length(2, 120, { message: 'Escribe tu nombre' }) nombreCompleto: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsIn(['crear', 'unirse']) modo: 'crear' | 'unirse';
  @IsOptional() @IsString() @MaxLength(120) nombreEmpresa?: string;
  @IsOptional() @IsString() @MaxLength(20) cif?: string;
  @IsOptional() @IsString() @MaxLength(40) codigo?: string;
  /** Aceptación de las condiciones y la política de privacidad (se guarda fecha y versión). */
  @Equals(true, { message: 'Debes aceptar las condiciones y la política de privacidad' }) aceptaCondiciones: boolean;
}

class EntrarDto {
  @IsEmail({}, { message: 'Email no válido' }) email: string;
  @IsString() @MaxLength(LARGO_MAXIMO) contrasena: string;
  /** Token de dispositivo de confianza (solo la app Android; en la web va en una cookie). */
  @IsOptional() @IsString() @MaxLength(100) dispositivo?: string;
}

class ActualizarYoDto {
  @IsOptional() @IsString() @Length(2, 120) nombreCompleto?: string;
  @IsOptional() @IsString() @MaxLength(20) dni?: string;
  @IsOptional() @IsString() @MaxLength(LARGO_MAXIMO) contrasenaActual?: string;
  @IsOptional() @IsString() @MinLength(LARGO_MINIMO, { message: MENSAJE_LARGO }) @MaxLength(LARGO_MAXIMO, { message: MENSAJE_LARGO }) contrasenaNueva?: string;
}

class OlvidoDto {
  @IsEmail({}, { message: 'Email no válido' }) email: string;
}

class RestablecerDto {
  @IsString() @MaxLength(100) token: string;
  @IsString() @MinLength(LARGO_MINIMO, { message: MENSAJE_LARGO }) @MaxLength(LARGO_MAXIMO, { message: MENSAJE_LARGO }) contrasenaNueva: string;
}

/** Columnas de empresa que se pueden enseñar al cliente (sin notas internas). */
export const CAMPOS_EMPRESA = 'id, nombre, cif, horas_diarias, dias_vacaciones, estado, plan, prueba_hasta, solo_lectura, es_plataforma, creado_en';
export const CAMPOS_USUARIO = 'id, email, nombre_completo, dni, rol, activo, creado_en, totp_activo';

const RESTABLECER_HORAS = 1;
/** Versión vigente de las condiciones y la privacidad; al cambiarla se vuelve a pedir la aceptación. */
export const VERSION_CONDICIONES = '2026-12';

@Controller()
export class AccesoController {
  constructor(private readonly baseDatos: BaseDatos, private readonly sesiones: Sesiones, private readonly correos: Correos, private readonly actividad: Actividad) {}

  /** Superadmin y administradores deben usar autenticador; los empleados, solo si lo activan. */
  private faseTrasContrasena(usuario: { rol: string; totp_activo: boolean }, dispositivoDeConfianza: boolean): Fase {
    if (usuario.totp_activo) return dispositivoDeConfianza ? 'completa' : 'pendiente_2fa';
    return usuario.rol !== 'empleado' ? 'configurar_2fa' : 'completa';
  }

  private async iniciar(req: Request, res: Response, usuario: { id: string; rol: string; totp_activo: boolean; debe_cambiar_contrasena?: boolean }, dispositivoDeConfianza = false) {
    const fase = this.faseTrasContrasena(usuario, dispositivoDeConfianza);
    const { token } = await this.sesiones.crear(usuario.id, fase, req);
    this.sesiones.poner(res, req, token);
    return this.sesiones.respuesta(req, token, { fase, debeCambiarContrasena: !!usuario.debe_cambiar_contrasena });
  }

  @Publica()
  @Post('acceso/registro')
  async registro(@Body() dto: RegistroDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const email = dto.email.trim().toLowerCase();
    const hash = await cifrarContrasena(dto.contrasena);
    const usuario = await this.baseDatos.transaccion(null, async (conexion) => {
      const existe = await conexion.query('select 1 from usuarios where lower(email) = $1', [email]);
      if (existe.rowCount) throw new ConflictException('Ese email ya está registrado');
      let empresaId: string, rol: string;
      if (dto.modo === 'crear') {
        if (process.env.ALTA_PUBLICA === 'false') throw new ForbiddenException('El alta de empresas es solo por invitación');
        if (!dto.nombreEmpresa || dto.nombreEmpresa.trim().length < 2) throw new BadRequestException('Escribe el nombre de la empresa');
        const resultado = await conexion.query(
          `insert into empresas(nombre, cif, prueba_hasta, condiciones_aceptadas_en, condiciones_version) values ($1, $2, current_date + $3::int, now(), $4) returning id`,
          [dto.nombreEmpresa.trim(), dto.cif?.trim() || null, DIAS_PRUEBA, VERSION_CONDICIONES]);
        empresaId = resultado.rows[0].id; rol = 'admin';
      } else {
        const resultado = await conexion.query(
          `select codigo, empresa_id, rol, email from invitaciones where codigo = upper(trim($1)) and usado_en is null and caduca_en > now() for update`, [dto.codigo ?? '']);
        if (!resultado.rowCount) throw new BadRequestException('Invitación no válida o caducada');
        if (resultado.rows[0].email && resultado.rows[0].email.toLowerCase() !== email) throw new BadRequestException('Esta invitación es para otro email');
        empresaId = resultado.rows[0].empresa_id; rol = resultado.rows[0].rol;
        const empresa = await conexion.query('select plan, estado, borrada_en from empresas where id = $1', [empresaId]);
        if (empresa.rows[0].estado === 'suspendida' || empresa.rows[0].borrada_en) throw new BadRequestException('Invitación no válida o caducada');
        const totalUsuarios = await conexion.query('select count(*)::int as n from usuarios where empresa_id = $1 and activo', [empresaId]);
        if (totalUsuarios.rows[0].n >= limiteUsuarios(empresa.rows[0].plan)) throw new ForbiddenException('La empresa ha alcanzado el límite de usuarios de su plan');
      }
      const usuario = await conexion.query(
        `insert into usuarios(empresa_id, email, hash_contrasena, nombre_completo, dni, rol, condiciones_aceptadas_en, condiciones_version) values ($1,$2,$3,$4,$5,$6, now(), $7) returning id, rol, totp_activo, empresa_id`,
        [empresaId, email, hash, dto.nombreCompleto.trim(), dto.dni?.trim() || null, rol, VERSION_CONDICIONES]);
      if (dto.modo === 'unirse') await conexion.query('update invitaciones set usado_por = $1, usado_en = now() where codigo = upper(trim($2))', [usuario.rows[0].id, dto.codigo]);
      return usuario.rows[0];
    });
    await this.actividad.registrar({ tipo: 'alta_usuario', empresaId: usuario.empresa_id, usuarioId: usuario.id, detalle: { modo: dto.modo, rol: usuario.rol }, ip: req.ip });
    return this.iniciar(req, res, usuario);
  }

  @Publica()
  @HttpCode(200)
  @Post('acceso/entrar')
  async entrar(@Body() dto: EntrarDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const email = dto.email.trim().toLowerCase();
    const direccionIp = String(req.ip);
    const limites = LIMITES_ENTRADA(email, direccionIp);
    await comprobarBloqueo(this.baseDatos, limites.map((limite) => limite.clave));
    const usuario = await this.baseDatos.una(
      `select u.id, u.empresa_id, u.hash_contrasena, u.activo, u.rol, u.totp_activo, u.debe_cambiar_contrasena, (e.estado = 'suspendida' or e.borrada_en is not null) as empresa_bloqueada
         from usuarios u join empresas e on e.id = u.empresa_id where lower(u.email) = $1`, [email]);
    let correcta = false;
    if (usuario) {
      const resultado = await comprobarContrasena(usuario.hash_contrasena, dto.contrasena);
      correcta = resultado.correcta;
      // Hash antiguo (bcrypt) o con parámetros viejos: se renueva con Argon2id sin que el usuario note nada
      if (resultado.renovar) await this.baseDatos.consulta('update usuarios set hash_contrasena = $2 where id = $1', [usuario.id, await cifrarContrasena(dto.contrasena)]);
    } else {
      await gastarTiempo(dto.contrasena); // mismo coste que con cuenta real: no se distingue si el email existe
    }
    if (!correcta) { await anotarFallo(this.baseDatos, limites); throw new UnauthorizedException('Email o contraseña incorrectos'); }
    if (!usuario.activo) throw new UnauthorizedException('Tu usuario está desactivado. Habla con tu empresa.');
    if (usuario.empresa_bloqueada && usuario.rol !== 'superadmin') throw new UnauthorizedException('Tu empresa está suspendida. Contacta con soporte.');
    await limpiarFallos(this.baseDatos, `email:${email}`);
    await this.actividad.registrar({ tipo: 'acceso', empresaId: usuario.empresa_id, usuarioId: usuario.id, ip: direccionIp });

    // Contraseña anterior a la norma de 12 caracteres: obliga a cambiarla antes de seguir
    if (dto.contrasena.length < LARGO_MINIMO && !usuario.debe_cambiar_contrasena) {
      await this.baseDatos.consulta('update usuarios set debe_cambiar_contrasena = true where id = $1', [usuario.id]);
      usuario.debe_cambiar_contrasena = true;
    }

    // ¿Dispositivo de confianza? (cookie en la web, campo del cuerpo en la app)
    let confianza = false;
    const tokenDispositivo = leerCookies(req.headers.cookie)[COOKIE_DISPOSITIVO] ?? dto.dispositivo;
    if (usuario.totp_activo && tokenDispositivo) {
      const dispositivo = await this.baseDatos.una('select 1 from dispositivos_confianza where usuario_id = $1 and token_hash = $2 and caduca_en > now()', [usuario.id, sha256(tokenDispositivo)]);
      confianza = !!dispositivo;
    }
    return this.iniciar(req, res, usuario, confianza);
  }

  @Post('acceso/salir-como')
  @HttpCode(200)
  @SalirComo()
  salirComo(@UsuarioActual() sesionUsuario: UsuarioSesion, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!sesionUsuario.suplantadorId) throw new BadRequestException('No estás viendo la cuenta de otra persona');
    return this.sesiones.salirComo(req, res, sesionUsuario);
  }

  @Post('acceso/salir')
  @HttpCode(200)
  @Fases('completa', 'pendiente_2fa', 'configurar_2fa')
  @PermitirSiDebeCambiar()
  @SalirComo()
  @SiempreEscribible()
  async salir(@UsuarioActual() sesionUsuario: UsuarioSesion, @Res({ passthrough: true }) res: Response) {
    await this.sesiones.revocar(sesionUsuario.sesionId, sesionUsuario.id);
    this.sesiones.quitar(res);
    return { ok: true };
  }

  /** «He olvidado mi contraseña»: siempre responde lo mismo, exista o no el email. */
  @Publica()
  @HttpCode(200)
  @Post('acceso/olvido')
  async olvido(@Body() dto: OlvidoDto, @Req() req: Request) {
    const email = dto.email.trim().toLowerCase();
    const limites = [{ clave: `olvido:${email}`, limite: 3 }, { clave: `olvido-ip:${req.ip}`, limite: 20 }];
    await comprobarBloqueo(this.baseDatos, limites.map((limite) => limite.clave));
    await anotarFallo(this.baseDatos, limites, 60); // máximo 3 solicitudes por email y hora
    const usuario = await this.baseDatos.una('select id, nombre_completo from usuarios where lower(email) = $1 and activo', [email]);
    if (usuario) {
      const token = tokenAleatorio();
      await this.baseDatos.consulta('update restablecimientos set usado_en = now() where usuario_id = $1 and usado_en is null', [usuario.id]);
      await this.baseDatos.consulta(
        `insert into restablecimientos (usuario_id, token_hash, caduca_en) values ($1, $2, now() + make_interval(hours => $3))`,
        [usuario.id, sha256(token), RESTABLECER_HORAS]);
      await this.correos.enviar({
        para: email,
        asunto: 'Restablece tu contraseña de Jornix',
        texto: `Hola ${usuario.nombre_completo}:\n\nPara elegir una contraseña nueva entra en este enlace (vale ${RESTABLECER_HORAS} hora y solo se puede usar una vez):\n\n${urlWeb()}/?restablecer=${token}\n\nSi no lo has pedido tú, ignora este correo: tu contraseña no cambia.`,
      });
    }
    return { ok: true, mensaje: 'Si el email está registrado, te hemos enviado un enlace para restablecer la contraseña.' };
  }

  @Publica()
  @HttpCode(200)
  @Post('acceso/restablecer')
  async restablecer(@Body() dto: RestablecerDto, @Req() req: Request) {
    const clave = [{ clave: `restablecer-ip:${req.ip}`, limite: 10 }];
    await comprobarBloqueo(this.baseDatos, clave.map((limite) => limite.clave));
    const hash = await cifrarContrasena(dto.contrasenaNueva);
    const usuario = await this.baseDatos.transaccion(null, async (conexion) => {
      const resultado = await conexion.query(
        `update restablecimientos set usado_en = now() where token_hash = $1 and usado_en is null and caduca_en > now() returning usuario_id`,
        [sha256(dto.token)]);
      if (!resultado.rowCount) return undefined;
      const id = resultado.rows[0].usuario_id;
      const usuario = await conexion.query('update usuarios set hash_contrasena = $2, debe_cambiar_contrasena = false where id = $1 and activo returning id, email', [id, hash]);
      if (!usuario.rowCount) return undefined;
      await conexion.query('update sesiones set revocada_en = now() where usuario_id = $1 and revocada_en is null', [id]);
      return usuario.rows[0] as { id: string; email: string };
    });
    if (!usuario) { await anotarFallo(this.baseDatos, clave); throw new BadRequestException('El enlace no es válido o ha caducado. Pide uno nuevo.'); }
    await limpiarFallos(this.baseDatos, `email:${usuario.email.toLowerCase()}`);
    return { ok: true };
  }

  /** Nombre de quien está dentro de esta cuenta (para el banner «Estás viendo como…»). */
  private async nombreSuplantador(sesionUsuario: UsuarioSesion) {
    const resultado = await this.baseDatos.una('select nombre_completo from usuarios where id = $1', [sesionUsuario.suplantadorId]);
    return { nombre: resultado?.nombre_completo ?? '' };
  }

  @Get('yo')
  @Fases('completa', 'pendiente_2fa', 'configurar_2fa')
  @PermitirSiDebeCambiar()
  async miPerfil(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    const filaUsuario = await this.baseDatos.una(`select ${CAMPOS_USUARIO}, debe_cambiar_contrasena from usuarios where id = $1`, [sesionUsuario.id]);
    const { debe_cambiar_contrasena: debeCambiar, ...usuario } = filaUsuario;
    if (sesionUsuario.fase !== 'completa') return { fase: sesionUsuario.fase, debeCambiarContrasena: debeCambiar, usuario: { email: usuario.email, rol: usuario.rol } };
    const filaEmpresa = await this.baseDatos.una(`select ${CAMPOS_EMPRESA} from empresas where id = $1`, [sesionUsuario.empresaId]);
    const empresa = { ...filaEmpresa, solo_lectura_efectiva: enSoloLectura(filaEmpresa) };
    return { fase: sesionUsuario.fase, debeCambiarContrasena: debeCambiar, usuario, empresa, suplantador: sesionUsuario.suplantadorId ? await this.nombreSuplantador(sesionUsuario) : null };
  }

  @Patch('yo')
  @PermitirSiDebeCambiar()
  @SiempreEscribible()
  @NoSuplantable()
  async actualizarYo(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: ActualizarYoDto) {
    if (dto.contrasenaNueva) {
      const usuario = await this.baseDatos.una('select hash_contrasena from usuarios where id = $1', [sesionUsuario.id]);
      if (!dto.contrasenaActual || !(await comprobarContrasena(usuario.hash_contrasena, dto.contrasenaActual)).correcta) {
        throw new BadRequestException('La contraseña actual no es correcta');
      }
      const hash = await cifrarContrasena(dto.contrasenaNueva);
      await this.baseDatos.consulta('update usuarios set hash_contrasena = $2, debe_cambiar_contrasena = false where id = $1', [sesionUsuario.id, hash]);
      // Cambiar la contraseña cierra todas las demás sesiones; esta sigue abierta
      await this.sesiones.revocarTodas(sesionUsuario.id, sesionUsuario.sesionId);
    }
    const usuario = await this.baseDatos.una(
      `update usuarios set nombre_completo = coalesce($2, nombre_completo), dni = coalesce($3, dni) where id = $1 returning ${CAMPOS_USUARIO}`,
      [sesionUsuario.id, dto.nombreCompleto?.trim(), dto.dni?.trim()]);
    return { usuario, contrasenaCambiada: !!dto.contrasenaNueva };
  }
}
