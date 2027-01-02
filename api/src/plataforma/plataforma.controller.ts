import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res,
} from '@nestjs/common';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { randomBytes } from 'node:crypto';
import { statfs, readFile } from 'node:fs/promises';
import type { Request, Response } from 'express';
import { Actividad } from '../actividad.service.js';
import { BaseDatos } from '../bd.service.js';
import { Correos, urlWeb } from '../correo.service.js';
import { DIAS_PAPELERA, DIAS_PRUEBA, enSoloLectura, limiteUsuarios, PLANES, planValido, PLAN_POR_DEFECTO } from '../config/planes.js';
import { SoloSuperadmin, type UsuarioSesion, UsuarioActual } from '../acceso/acceso.guard.js';
import { Sesiones } from '../acceso/sesiones.service.js';

class NuevoClienteDto {
  @IsString() @Length(2, 120) nombre: string;
  @IsOptional() @IsString() @MaxLength(20) cif?: string;
  @IsOptional() @IsString() plan?: string;
  @IsEmail({}, { message: 'Email no válido' }) emailAdmin: string;
  @IsOptional() @IsString() @MaxLength(120) nombreAdmin?: string;
  @IsOptional() @IsString() @MaxLength(2000) notas_internas?: string;
}

class ActualizarClienteDto {
  @IsOptional() @IsString() @Length(2, 120) nombre?: string;
  @IsOptional() @IsString() @MaxLength(20) cif?: string;
  @IsOptional() @IsString() plan?: string;
  @IsOptional() @IsIn(['prueba', 'activa', 'suspendida']) estado?: 'prueba' | 'activa' | 'suspendida';
  @IsOptional() @IsDateString() prueba_hasta?: string;
  @IsOptional() @IsBoolean() solo_lectura?: boolean;
  @IsOptional() @IsString() @MaxLength(2000) notas_internas?: string;
}

const ACCIONES = ['archivar', 'desarchivar', 'suspender', 'reactivar', 'papelera', 'restaurar'] as const;
class AccionesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('4', { each: true }) ids: string[];
  @IsIn(ACCIONES as unknown as string[]) accion: (typeof ACCIONES)[number];
}

class EntrarComoDto {
  @IsUUID() usuario_id: string;
  @IsOptional() @IsBoolean() escritura?: boolean;
}

class SugerenciaEstadoDto {
  @IsOptional() @IsIn(['nueva', 'en_estudio', 'planificada', 'hecha', 'descartada']) estado?: string;
  @IsOptional() @IsString() @MaxLength(2000) respuesta?: string;
}

const COLUMNAS_CLIENTE = `e.id, e.nombre, e.cif, e.estado, e.plan, e.prueba_hasta, e.solo_lectura, e.archivada_en, e.borrada_en, e.creado_en, e.notas_internas,
  e.condiciones_aceptadas_en, e.condiciones_version,
  (select count(*)::int from usuarios u where u.empresa_id = e.id and u.activo) as usuarios`;

const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const codigoInvitacion = () => [...randomBytes(16)].map((byte) => alfabeto[byte % alfabeto.length]).join('');

/** Zona «Plataforma»: solo el superadmin. Para los demás roles responde 404 como si no existiera. */
@Controller('plataforma')
@SoloSuperadmin()
export class PlataformaController {
  constructor(
    private readonly baseDatos: BaseDatos, private readonly actividad: Actividad, private readonly sesiones: Sesiones, private readonly correos: Correos,
  ) {}

  private async cliente(id: string) {
    const empresa = await this.baseDatos.una(`select ${COLUMNAS_CLIENTE}, e.es_plataforma from empresas e where e.id = $1`, [id]);
    if (!empresa || empresa.es_plataforma) throw new NotFoundException('Cliente no encontrado');
    return empresa;
  }

  // ─── Resumen ───

  @Get('resumen')
  async resumen() {
    const hoy = new Date().toISOString().slice(0, 10);
    const empresa = await this.baseDatos.una(
      `select count(*) filter (where estado = 'activa' and not solo_lectura)::int as activos,
              count(*) filter (where estado = 'prueba' and (prueba_hasta is null or prueba_hasta >= $1::date) and not solo_lectura)::int as en_prueba,
              count(*) filter (where estado = 'suspendida')::int as suspendidos,
              count(*) filter (where solo_lectura or (estado = 'prueba' and prueba_hasta < $1::date))::int as solo_lectura
         from empresas where not es_plataforma and borrada_en is null and archivada_en is null`, [hoy]);
    const totalUsuarios = await this.baseDatos.una(`select count(*)::int as n from usuarios where rol <> 'superadmin' and activo`);
    const totalSugerencias = await this.baseDatos.una(`select count(*)::int as n from sugerencias where estado = 'nueva'`);
    const caducan = await this.baseDatos.consulta(
      `select id, nombre, prueba_hasta from empresas where estado = 'prueba' and not es_plataforma and borrada_en is null
          and prueba_hasta between $1::date and $1::date + 7 order by prueba_hasta`, [hoy]);
    return { clientes: empresa, usuarios: totalUsuarios.n, sugerencias_nuevas: totalSugerencias.n, pruebas_que_caducan: caducan, ingresos_mes_centimos: null };
  }

  // ─── Clientes ───

  @Get('planes')
  planes() {
    return Object.entries(PLANES).map(([clave, plan]) => ({ clave, ...plan }));
  }

  @Get('clientes')
  async clientes(@Query('q') busqueda?: string, @Query('estado') estado?: string, @Query('vista') vista = 'activos', @Query('orden') orden = 'creado_en', @Query('dir') dir = 'desc',
    @Query('pagina') pagina = '1', @Query('limite') limite = '25') {
    const cond: string[] = ['not e.es_plataforma']; const parametros: unknown[] = [];
    if (vista === 'papelera') cond.push('e.borrada_en is not null');
    else { cond.push('e.borrada_en is null'); cond.push(vista === 'archivados' ? 'e.archivada_en is not null' : 'e.archivada_en is null'); }
    if (estado && ['prueba', 'activa', 'suspendida'].includes(estado)) { parametros.push(estado); cond.push(`e.estado = $${parametros.length}`); }
    if (estado === 'solo_lectura') cond.push(`(e.solo_lectura or (e.estado = 'prueba' and e.prueba_hasta < current_date))`);
    if (busqueda?.trim()) { parametros.push(`%${busqueda.trim().toLowerCase()}%`); cond.push(`(lower(e.nombre) like $${parametros.length} or lower(coalesce(e.cif,'')) like $${parametros.length})`); }
    const columnaOrden = ({ nombre: 'e.nombre', creado_en: 'e.creado_en', plan: 'e.plan', estado: 'e.estado', usuarios: 'usuarios', prueba_hasta: 'e.prueba_hasta' } as Record<string, string>)[orden] ?? 'e.creado_en';
    const lim = Math.min(Math.max(Number(limite) || 25, 1), 100); const pag = Math.max(Number(pagina) || 1, 1);
    const total = await this.baseDatos.una(`select count(*)::int as n from empresas e where ${cond.join(' and ')}`, parametros);
    const filas = await this.baseDatos.consulta(
      `select ${COLUMNAS_CLIENTE} from empresas e where ${cond.join(' and ')} order by ${columnaOrden} ${dir === 'asc' ? 'asc' : 'desc'}, e.id limit ${lim} offset ${(pag - 1) * lim}`, parametros);
    return { total: total.n, pagina: pag, limite: lim, filas: filas.map((fila) => ({ ...fila, solo_lectura_efectiva: enSoloLectura(fila) })) };
  }

  @Post('clientes')
  async nuevoCliente(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: NuevoClienteDto, @Req() req: Request) {
    const plan = dto.plan ?? PLAN_POR_DEFECTO;
    if (!planValido(plan)) throw new BadRequestException('Plan no válido');
    const email = dto.emailAdmin.trim().toLowerCase();
    if (await this.baseDatos.una('select 1 from usuarios where lower(email) = $1', [email])) throw new ConflictException('Ese email ya está registrado');
    const codigo = codigoInvitacion();
    const empresa = await this.baseDatos.transaccion(null, async (conexion) => {
      const resultado = await conexion.query(
        `insert into empresas (nombre, cif, plan, prueba_hasta, notas_internas) values ($1, $2, $3, current_date + $4::int, $5) returning id, nombre`,
        [dto.nombre.trim(), dto.cif?.trim() || null, plan, DIAS_PRUEBA, dto.notas_internas ?? null]);
      await conexion.query('insert into invitaciones (codigo, empresa_id, rol, creado_por, email) values ($1, $2, $3, $4, $5)', [codigo, resultado.rows[0].id, 'admin', sesionUsuario.id, email]);
      return resultado.rows[0];
    });
    const enlace = `${urlWeb()}/?codigo=${codigo}`;
    await this.correos.enviar({
      para: email, asunto: `Bienvenido a Jornix: activa la cuenta de ${empresa.nombre}`,
      texto: `Hola${dto.nombreAdmin ? ' ' + dto.nombreAdmin : ''}:\n\nHemos creado la cuenta de ${empresa.nombre} en Jornix, con ${DIAS_PRUEBA} días de prueba gratuita.\n\nElige tu contraseña y entra con este enlace (vale 72 horas y solo se puede usar una vez):\n\n${enlace}\n\nPrimeros pasos: activa el autenticador, invita a tu equipo y prueba el fichaje.\n`,
    });
    await this.actividad.registrar({ tipo: 'cliente_creado', empresaId: empresa.id, usuarioId: sesionUsuario.id, detalle: { nombre: empresa.nombre, plan }, ip: req.ip });
    return { id: empresa.id, nombre: empresa.nombre, enlace };
  }

  @Get('clientes/:id')
  async ficha(@Param('id', ParseUUIDPipe) id: string) {
    const empresa = await this.cliente(id);
    const usuarios = await this.baseDatos.consulta(
      `select id, email, nombre_completo, rol, activo, totp_activo, creado_en from usuarios where empresa_id = $1 order by rol, nombre_completo`, [id]);
    const actividad = await this.baseDatos.consulta(
      `select a.id, a.creado_en, a.tipo, a.detalle, a.ip, u.nombre_completo as usuario, s.nombre_completo as suplantador
         from actividad a left join usuarios u on u.id = a.usuario_id left join usuarios s on s.id = a.suplantador_id
        where a.empresa_id = $1 order by a.id desc limit 30`, [id]);
    const alm = await this.baseDatos.una('select coalesce(sum(tamano),0)::bigint as bytes from archivos where empresa_id = $1', [id]);
    const plan = PLANES[empresa.plan];
    return {
      empresa: { ...empresa, solo_lectura_efectiva: enSoloLectura(empresa) }, usuarios, actividad,
      plan: plan ? { clave: empresa.plan, ...plan } : null,
      uso: { usuarios: empresa.usuarios, limite_usuarios: limiteUsuarios(empresa.plan), almacenamiento_bytes: Number(alm.bytes) },
    };
  }

  @Patch('clientes/:id')
  async actualizar(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarClienteDto, @Req() req: Request) {
    const antes = await this.cliente(id);
    if (dto.plan && !planValido(dto.plan)) throw new BadRequestException('Plan no válido');
    const resultado = await this.baseDatos.una(
      `update empresas set nombre = coalesce($2, nombre), cif = coalesce($3, cif), plan = coalesce($4, plan), estado = coalesce($5, estado),
         prueba_hasta = coalesce($6::date, prueba_hasta), solo_lectura = coalesce($7, solo_lectura), notas_internas = coalesce($8, notas_internas)
       where id = $1 returning id, nombre, estado, plan, solo_lectura, prueba_hasta`,
      [id, dto.nombre?.trim(), dto.cif?.trim(), dto.plan, dto.estado, dto.prueba_hasta, dto.solo_lectura, dto.notas_internas]);
    if (dto.estado === 'suspendida') await this.revocarSesionesDeEmpresa(id);
    const cambios: Record<string, unknown> = {};
    for (const campo of ['nombre', 'plan', 'estado', 'solo_lectura', 'prueba_hasta'] as const) if (dto[campo] !== undefined && String(dto[campo]) !== String(antes[campo]).slice(0, String(dto[campo]).length)) cambios[campo] = { antes: antes[campo], despues: dto[campo] };
    await this.actividad.registrar({ tipo: 'cliente_modificado', empresaId: id, usuarioId: sesionUsuario.id, detalle: cambios, ip: req.ip });
    return resultado;
  }

  private revocarSesionesDeEmpresa(empresaId: string) {
    return this.baseDatos.consulta(
      'update sesiones set revocada_en = now() where revocada_en is null and usuario_id in (select id from usuarios where empresa_id = $1 and rol <> $2)', [empresaId, 'superadmin']);
  }

  /** Acciones en bloque desde la tabla (selección múltiple). */
  @Post('clientes/acciones')
  @HttpCode(200)
  async acciones(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: AccionesDto, @Req() req: Request) {
    const sql: Record<string, string> = {
      archivar: 'archivada_en = now()', desarchivar: 'archivada_en = null',
      suspender: `estado = 'suspendida'`, reactivar: `estado = case when estado = 'suspendida' then 'activa' else estado end`,
      papelera: 'borrada_en = now()', restaurar: 'borrada_en = null',
    };
    const filas = await this.baseDatos.consulta(`update empresas set ${sql[dto.accion]} where id = any($1) and not es_plataforma returning id`, [dto.ids]);
    if (['suspender', 'papelera'].includes(dto.accion)) for (const fila of filas) await this.revocarSesionesDeEmpresa(fila.id);
    for (const filaEmpresa of filas) await this.actividad.registrar({ tipo: `cliente_${dto.accion}`, empresaId: filaEmpresa.id, usuarioId: sesionUsuario.id, ip: req.ip });
    return { afectados: filas.length };
  }

  /** Borrado definitivo: solo desde la papelera. Se lleva sus usuarios, jornadas, archivos… (la actividad se conserva). */
  @Delete('clientes/:id')
  async borrarDefinitivo(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const empresa = await this.cliente(id);
    if (!empresa.borrada_en) throw new BadRequestException('Primero hay que mandar el cliente a la papelera');
    await this.baseDatos.consulta('delete from empresas where id = $1', [id]);
    await this.actividad.registrar({ tipo: 'cliente_borrado_definitivo', empresaId: id, usuarioId: sesionUsuario.id, detalle: { nombre: empresa.nombre, dias_papelera: DIAS_PAPELERA }, ip: req.ip });
    return { ok: true };
  }

  @Post('clientes/:id/entrar-como')
  @HttpCode(200)
  async entrarComo(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EntrarComoDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.cliente(id);
    const destino = await this.baseDatos.una(`select id, empresa_id from usuarios where id = $1 and empresa_id = $2 and activo and rol <> 'superadmin'`, [dto.usuario_id, id]);
    if (!destino) throw new NotFoundException('Usuario no encontrado');
    return this.sesiones.entrarComo(req, res, sesionUsuario, destino, dto.escritura === true);
  }

  // ─── Actividad ───

  @Get('actividad')
  async actividadTodos(@Query('empresa_id') empresaId?: string, @Query('usuario_id') usuarioId?: string, @Query('tipo') tipo?: string,
    @Query('desde') desde?: string, @Query('hasta') hasta?: string, @Query('pagina') pagina = '1', @Query('limite') limite = '50') {
    const cond = ['true']; const parametros: unknown[] = [];
    const add = (sql: string, valor: unknown) => { parametros.push(valor); cond.push(sql.replace('?', `$${parametros.length}`)); };
    if (empresaId) add('a.empresa_id = ?', empresaId);
    if (usuarioId) add('a.usuario_id = ?', usuarioId);
    if (tipo) add('a.tipo = ?', tipo);
    if (desde) add('a.creado_en >= ?::timestamptz', desde);
    if (hasta) add('a.creado_en <= ?::timestamptz', hasta);
    const lim = Math.min(Math.max(Number(limite) || 50, 1), 200); const pag = Math.max(Number(pagina) || 1, 1);
    const filas = await this.baseDatos.consulta(
      `select a.id, a.creado_en, a.tipo, a.detalle, a.ip, a.empresa_id, e.nombre as empresa, u.nombre_completo as usuario, s.nombre_completo as suplantador
         from actividad a left join empresas e on e.id = a.empresa_id left join usuarios u on u.id = a.usuario_id left join usuarios s on s.id = a.suplantador_id
        where ${cond.join(' and ')} order by a.id desc limit ${lim} offset ${(pag - 1) * lim}`, parametros);
    return { filas, pagina: pag, limite: lim };
  }

  // ─── Sugerencias ───

  @Get('sugerencias')
  sugerencias(@Query('estado') estado?: string, @Query('tipo') tipo?: string) {
    const cond = ['true']; const parametros: unknown[] = [];
    if (estado) { parametros.push(estado); cond.push(`s.estado = $${parametros.length}`); }
    if (tipo) { parametros.push(tipo); cond.push(`s.tipo = $${parametros.length}`); }
    return this.baseDatos.consulta(
      `select s.id, s.tipo, s.titulo, s.descripcion, s.pantalla, s.estado, s.respuesta, s.creado_en, s.actualizado_en,
              u.nombre_completo as usuario, e.nombre as empresa
         from sugerencias s join usuarios u on u.id = s.usuario_id join empresas e on e.id = s.empresa_id
        where ${cond.join(' and ')} order by s.creado_en desc limit 300`, parametros);
  }

  @Patch('sugerencias/:id')
  async responder(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SugerenciaEstadoDto, @Req() req: Request) {
    const totalSugerencias = await this.baseDatos.una(
      `update sugerencias set estado = coalesce($2, estado), respuesta = coalesce($3, respuesta) where id = $1 returning id, usuario_id, empresa_id, titulo, estado, respuesta`,
      [id, dto.estado, dto.respuesta?.trim()]);
    if (!totalSugerencias) throw new NotFoundException('Sugerencia no encontrada');
    await this.baseDatos.consulta(
      `insert into avisos (usuario_id, tipo, titulo, texto, enlace) values ($1, 'sugerencia', $2, $3, 'sugerencias')`,
      [totalSugerencias.usuario_id, `Tu sugerencia «${totalSugerencias.titulo}»: ${totalSugerencias.estado.replace('_', ' ')}`, totalSugerencias.respuesta ?? '']);
    await this.actividad.registrar({ tipo: 'sugerencia_respondida', empresaId: totalSugerencias.empresa_id, usuarioId: sesionUsuario.id, detalle: { estado: totalSugerencias.estado }, ip: req.ip });
    return totalSugerencias;
  }

  // ─── Salud ───

  @Get('salud')
  async salud() {
    const inicioMedicion = Date.now();
    await this.baseDatos.consulta('select 1');
    const estadoBd = { ok: true, ms: Date.now() - inicioMedicion };
    const bloqueos = await this.baseDatos.una(`select count(*)::int as n from intentos_acceso where bloqueado_hasta > now()`);
    const fallos = await this.baseDatos.una(`select coalesce(sum(fallos),0)::int as n from intentos_acceso where primer_fallo > now() - interval '24 hours' and clave like 'email:%'`);
    const sesionesActivas = await this.baseDatos.una(`select count(*)::int as n from sesiones where revocada_en is null and caduca_en > now() and ultimo_uso > now() - interval '24 hours'`);
    const alm = await this.baseDatos.una('select coalesce(sum(tamano),0)::bigint as bytes from archivos');
    const migraciones = await this.baseDatos.una('select count(*)::int as n, max(nombre) as ultima from migraciones_aplicadas');
    let disco: { libre_gb: number; total_gb: number } | null = null;
    try { const fila = await statfs('/'); disco = { libre_gb: +(fila.bavail * fila.bsize / 1e9).toFixed(1), total_gb: +(fila.blocks * fila.bsize / 1e9).toFixed(1) }; } catch { /* sin acceso */ }
    // La copia de seguridad la hace el script del VPS y deja su estado en un JSON (ver docs/INFRAESTRUCTURA)
    let copias: { ultima: string; ok: boolean } | null = null;
    if (process.env.ESTADO_COPIAS) { try { copias = JSON.parse(await readFile(process.env.ESTADO_COPIAS, 'utf8')); } catch { copias = null; } }
    const copiaAntigua = copias ? Date.now() - new Date(copias.ultima).getTime() > 36 * 3600_000 : false;
    const avisos: string[] = [];
    if (!estadoBd.ok || estadoBd.ms > 1000) avisos.push('La base de datos responde lenta');
    if (bloqueos.n > 5) avisos.push('Hay muchos bloqueos por accesos fallidos');
    if (process.env.ESTADO_COPIAS && (!copias || !copias.ok || copiaAntigua)) avisos.push('La última copia de seguridad falló o es antigua');
    if (disco && disco.libre_gb < 2) avisos.push('Queda poco espacio en disco');
    return {
      semaforo: avisos.length ? 'revisar' : 'ok', avisos,
      base_datos: estadoBd, accesos: { fallidos_24h: fallos.n, bloqueos_activos: bloqueos.n }, sesiones_activas: sesionesActivas.n,
      almacenamiento: { archivos_bytes: Number(alm.bytes), disco },
      copias: process.env.ESTADO_COPIAS ? copias : 'sin configurar',
      correo: process.env.SMTP_HOST ? 'configurado' : 'sin configurar',
      stripe: process.env.STRIPE_SECRET_KEY ? 'configurado' : 'sin configurar',
      versiones: { node: process.version, migraciones: migraciones.n, ultima_migracion: migraciones.ultima },
    };
  }
}
