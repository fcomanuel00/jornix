import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { IsBoolean, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Actividad } from '../actividad.service.js';
import { BaseDatos } from '../bd.service.js';
import { enSoloLectura, limiteUsuarios, PLANES } from '../config/planes.js';
import { Correos, urlWeb } from '../correo.service.js';
import { Sesiones } from '../acceso/sesiones.service.js';
import { SoloAdmin, type UsuarioSesion, UsuarioActual } from '../acceso/acceso.guard.js';
import { CAMPOS_EMPRESA, CAMPOS_USUARIO } from '../acceso/acceso.controller.js';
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
  /** Quita el autenticador del usuario (perdió el móvil y los códigos). Al volver a entrar tendrá que configurarlo de nuevo. */
  @IsOptional() @IsBoolean() restablecer_2fa?: boolean;
}

class EntrarComoEquipoDto {
  @IsOptional() @IsBoolean() escritura?: boolean;
}

class InvitacionDto {
  @IsOptional() @IsIn(['admin', 'empleado']) rol?: 'admin' | 'empleado';
  /** Si se indica, la invitación solo sirve para ese email y se le envía por correo. */
  @IsOptional() @IsEmail({}, { message: 'Email no válido' }) email?: string;
}

@Controller()
export class EmpresaController {
  constructor(private readonly baseDatos: BaseDatos, private readonly sesiones: Sesiones, private readonly correos: Correos, private readonly actividad: Actividad) {}

  @Patch('empresa')
  @SoloAdmin()
  actualizar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: ActualizarEmpresaDto) {
    return this.baseDatos.una(
      `update empresas set nombre = coalesce($2, nombre), cif = coalesce($3, cif),
         horas_diarias = coalesce($4, horas_diarias), dias_vacaciones = coalesce($5, dias_vacaciones)
       where id = $1 returning ${CAMPOS_EMPRESA}`,
      [sesionUsuario.empresaId, dto.nombre?.trim(), dto.cif?.trim(), dto.horas_diarias, dto.dias_vacaciones]);
  }

  @Get('usuarios')
  usuarios(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    // El empleado solo ve nombre y rol de sus compañeros; el admin ve todo
    const campos = sesionUsuario.rol === 'admin' ? CAMPOS_USUARIO : 'id, nombre_completo, rol, activo';
    return this.baseDatos.consulta(`select ${campos} from usuarios where empresa_id = $1 order by nombre_completo`, [sesionUsuario.empresaId]);
  }

  @Patch('usuarios/:id')
  @SoloAdmin()
  async actualizarUsuario(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarUsuarioDto) {
    const destino = await this.baseDatos.una('select id, rol from usuarios where id = $1 and empresa_id = $2', [id, sesionUsuario.empresaId]);
    if (!destino) throw new NotFoundException('Usuario no encontrado');
    if (id === sesionUsuario.id && (dto.rol === 'empleado' || dto.activo === false)) {
      throw new BadRequestException('No puedes quitarte el rol de administrador ni desactivarte a ti mismo');
    }
    const hash = dto.contrasena ? await cifrarContrasena(dto.contrasena) : null;
    // Cambiar contraseña, rol, desactivar o quitar el autenticador cierra sus sesiones abiertas al momento
    const revocar = !!hash || dto.activo === false || dto.restablecer_2fa || (dto.rol && dto.rol !== destino.rol);
    const usuario = await this.baseDatos.transaccion(sesionUsuario.id, async (conexion) => {
      const resultado = await conexion.query(
        `update usuarios set rol = coalesce($3, rol), activo = coalesce($4, activo),
           nombre_completo = coalesce($5, nombre_completo), dni = coalesce($6, dni),
           hash_contrasena = coalesce($7, hash_contrasena),
           debe_cambiar_contrasena = case when $7::text is not null then true else debe_cambiar_contrasena end
         where id = $1 and empresa_id = $2 returning ${CAMPOS_USUARIO}`,
        [id, sesionUsuario.empresaId, dto.rol, dto.activo, dto.nombreCompleto?.trim(), dto.dni?.trim(), hash]);
      if (dto.restablecer_2fa) {
        await conexion.query('update usuarios set totp_activo = false, totp_secreto = null, totp_ultimo_paso = null where id = $1', [id]);
        await conexion.query('delete from codigos_recuperacion where usuario_id = $1', [id]);
        await conexion.query('delete from dispositivos_confianza where usuario_id = $1', [id]);
      }
      return resultado.rows[0];
    });
    if (revocar) await this.sesiones.revocarTodas(id);
    await this.actividad.registrar({
      tipo: 'usuario_modificado', empresaId: sesionUsuario.empresaId, usuarioId: sesionUsuario.id, suplantadorId: sesionUsuario.suplantadorId,
      detalle: { destino: id, rol: dto.rol, activo: dto.activo, contrasena: !!dto.contrasena || undefined, restablecer_2fa: dto.restablecer_2fa },
    });
    return usuario;
  }

  @Post('invitaciones')
  @SoloAdmin()
  async invitar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: InvitacionDto) {
    // Alfabeto sin caracteres ambiguos (0/O, 1/I). 16 caracteres: no se puede adivinar
    const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const codigo = [...randomBytes(16)].map((byte) => alfabeto[byte % alfabeto.length]).join('');
    const email = dto.email?.trim().toLowerCase() || null;
    const plan = (await this.baseDatos.una('select plan from empresas where id = $1', [sesionUsuario.empresaId])).plan;
    const ocupadas = await this.baseDatos.una(
      `select (select count(*) from usuarios where empresa_id = $1 and activo) + (select count(*) from invitaciones where empresa_id = $1 and usado_en is null and caduca_en > now()) as n`, [sesionUsuario.empresaId]);
    if (Number(ocupadas.n) >= limiteUsuarios(plan)) throw new ForbiddenException(`Has alcanzado el límite de ${limiteUsuarios(plan)} usuarios de tu plan. Mejora el plan para invitar a más gente.`);
    const inv = await this.baseDatos.una(
      'insert into invitaciones(codigo, empresa_id, rol, creado_por, email) values ($1,$2,$3,$4,$5) returning codigo, rol, caduca_en, email',
      [codigo, sesionUsuario.empresaId, dto.rol ?? 'empleado', sesionUsuario.id, email]);
    await this.actividad.registrar({ tipo: 'invitacion_creada', empresaId: sesionUsuario.empresaId, usuarioId: sesionUsuario.id, suplantadorId: sesionUsuario.suplantadorId, detalle: { rol: inv.rol, email } });
    const enlace = `${urlWeb()}/?codigo=${codigo}`;
    if (email) {
      const empresa = await this.baseDatos.una('select nombre from empresas where id = $1', [sesionUsuario.empresaId]);
      await this.correos.enviar({
        para: email,
        asunto: `${empresa.nombre} te invita a Jornix`,
        texto: `Te han invitado a unirte a ${empresa.nombre} en Jornix.\n\nCrea tu cuenta y elige tu contraseña en este enlace (vale 72 horas y solo se puede usar una vez):\n\n${enlace}\n`,
      });
    }
    return { ...inv, enlace };
  }

  @Get('invitaciones')
  @SoloAdmin()
  invitaciones(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    return this.baseDatos.consulta(
      `select codigo, rol, email, creado_en, caduca_en, usado_en from invitaciones
        where empresa_id = $1 and usado_en is null and caduca_en > now() order by creado_en desc`, [sesionUsuario.empresaId]);
  }

  @Delete('invitaciones/:codigo')
  @SoloAdmin()
  async anularInvitacion(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('codigo') codigo: string) {
    const resultado = await this.baseDatos.consulta(
      'delete from invitaciones where codigo = upper($1) and empresa_id = $2 and usado_en is null returning codigo', [codigo, sesionUsuario.empresaId]);
    if (!resultado.length) throw new NotFoundException('Invitación no encontrada');
    return { ok: true };
  }

  // ─── Entrar como un miembro del equipo (solo lectura por defecto) ───

  @Post('usuarios/:id/entrar-como')
  @HttpCode(200)
  @SoloAdmin()
  async entrarComo(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EntrarComoEquipoDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (sesionUsuario.suplantadorId) throw new ForbiddenException('No se puede entrar como otra persona desde una sesión prestada');
    const destino = await this.baseDatos.una(`select id, empresa_id from usuarios where id = $1 and empresa_id = $2 and activo and rol = 'empleado'`, [id, sesionUsuario.empresaId]);
    if (!destino) throw new NotFoundException('Usuario no encontrado');
    return this.sesiones.entrarComo(req, res, sesionUsuario, destino, dto.escritura === true);
  }

  // ─── Suscripción: plan, estado y uso ───

  @Get('suscripcion')
  @SoloAdmin()
  async suscripcion(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    const empresa = await this.baseDatos.una(`select ${CAMPOS_EMPRESA} from empresas where id = $1`, [sesionUsuario.empresaId]);
    const alm = await this.baseDatos.una('select coalesce(sum(tamano),0)::bigint as bytes from archivos where empresa_id = $1', [sesionUsuario.empresaId]);
    const totalUsuarios = await this.baseDatos.una('select count(*)::int as n from usuarios where empresa_id = $1 and activo', [sesionUsuario.empresaId]);
    const plan = PLANES[empresa.plan];
    return {
      estado: empresa.estado, plan: { clave: empresa.plan, ...plan }, prueba_hasta: empresa.prueba_hasta, solo_lectura: enSoloLectura(empresa),
      uso: { usuarios: totalUsuarios.n, limite_usuarios: plan.limites.usuarios, almacenamiento_bytes: Number(alm.bytes), limite_almacenamiento_bytes: plan.limites.almacenamiento_mb * 1024 * 1024 },
      planes: Object.entries(PLANES).map(([clave, plan]) => ({ clave, ...plan })),
    };
  }

  // ─── Actividad de la empresa ───

  @Get('actividad')
  @SoloAdmin()
  async actividadEmpresa(@UsuarioActual() sesionUsuario: UsuarioSesion, @Query('usuario_id') usuarioId?: string, @Query('tipo') tipo?: string,
    @Query('desde') desde?: string, @Query('hasta') hasta?: string, @Query('pagina') pagina = '1', @Query('limite') limite = '50') {
    const cond = ['a.empresa_id = $1']; const parametros: unknown[] = [sesionUsuario.empresaId];
    const add = (sql: string, valor: unknown) => { parametros.push(valor); cond.push(sql.replace('?', `$${parametros.length}`)); };
    if (usuarioId) add('a.usuario_id = ?', usuarioId);
    if (tipo) add('a.tipo = ?', tipo);
    if (desde) add('a.creado_en >= ?::timestamptz', desde);
    if (hasta) add('a.creado_en <= ?::timestamptz', hasta);
    const lim = Math.min(Math.max(Number(limite) || 50, 1), 200); const pag = Math.max(Number(pagina) || 1, 1);
    const filas = await this.baseDatos.consulta(
      `select a.id, a.creado_en, a.tipo, a.detalle, a.ip, u.nombre_completo as usuario,
              case when a.suplantador_id is not null then 'Soporte de Jornix' end as suplantador
         from actividad a left join usuarios u on u.id = a.usuario_id
        where ${cond.join(' and ')} order by a.id desc limit ${lim} offset ${(pag - 1) * lim}`, parametros);
    return { filas, pagina: pag, limite: lim };
  }

  // ─── Exportar los datos de la empresa (RGPD) ───

  @Get('empresa/exportar')
  @SoloAdmin()
  async exportar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Req() req: Request, @Res() res: Response) {
    const consultar = (sql: string) => this.baseDatos.consulta(sql, [sesionUsuario.empresaId]);
    const datos = {
      exportado_en: new Date().toISOString(),
      empresa: await this.baseDatos.una(`select ${CAMPOS_EMPRESA} from empresas where id = $1`, [sesionUsuario.empresaId]),
      usuarios: await consultar(`select ${CAMPOS_USUARIO} from usuarios where empresa_id = $1 order by nombre_completo`),
      jornadas: await consultar('select * from jornadas where empresa_id = $1 order by inicio'),
      pausas: await consultar('select * from pausas where empresa_id = $1 order by inicio'),
      ausencias: await consultar('select * from ausencias where empresa_id = $1 order by fecha_desde'),
      nominas: await consultar('select id, usuario_id, periodo, bruto, neto, visto_en from nominas where empresa_id = $1 order by periodo'),
      documentos: await consultar('select id, usuario_id, titulo, categoria, fecha_documento from documentos where empresa_id = $1'),
    };
    await this.actividad.registrar({ tipo: 'exportacion_datos', empresaId: sesionUsuario.empresaId, usuarioId: sesionUsuario.id, suplantadorId: sesionUsuario.suplantadorId, ip: req.ip });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''jornix-datos-${new Date().toISOString().slice(0, 10)}.json`);
    res.send(JSON.stringify(datos, null, 2));
  }
}
