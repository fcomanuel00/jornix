// Pruebas de extremo a extremo contra una base de datos PostgreSQL real.
// Uso: DATABASE_URL=... JWT_SECRET=... NODE_ENV=test npm test
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import * as OTPAuth from 'otpauth';
import { crearApp } from '../src/main.js';
import { BaseDatos } from '../src/bd.service.js';
import { Cifrado } from '../src/cifrado.service.js';
import { Correos } from '../src/correo.service.js';
import { cifrarContrasena } from '../src/acceso/contrasenas.js';

let app: INestApplication;
let base = '';
const unico = Date.now().toString(36);

interface Opciones { metodo?: string; token?: string; cuerpo?: unknown; formulario?: FormData; web?: boolean; cookies?: string; csrf?: string }
// Por defecto se llama como la app Android (devuelve el token en el cuerpo); con web:true, como el navegador (cookies)
async function llamar(ruta: string, opciones: Opciones = {}) {
  const cabeceras: Record<string, string> = {};
  if (!opciones.web) cabeceras['x-cliente'] = 'app';
  if (opciones.token) cabeceras.Authorization = `Bearer ${opciones.token}`;
  if (opciones.cookies) cabeceras.Cookie = opciones.cookies;
  if (opciones.csrf) cabeceras['x-csrf-token'] = opciones.csrf;
  let cuerpo: any;
  if (opciones.formulario) cuerpo = opciones.formulario;
  else if (opciones.cuerpo !== undefined) { cabeceras['Content-Type'] = 'application/json'; cuerpo = JSON.stringify(opciones.cuerpo); }
  const res = await fetch(base + '/api' + ruta, { method: opciones.metodo ?? 'GET', headers: cabeceras, body: cuerpo });
  const tipo = res.headers.get('content-type') ?? '';
  const datos = tipo.includes('json') ? await res.json() : await res.arrayBuffer();
  return { estado: res.status, datos: datos as any, cookies: res.headers.getSetCookie() };
}

// Autenticador: genera el código actual de un secreto. Se reinicia el "último paso usado" para poder reutilizar la ventana de 30 s en pruebas.
const generar = (secreto: string) => new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secreto), digits: 6, period: 30, algorithm: 'SHA1' }).generate();
async function codigoNuevo(secreto: string, email: string) {
  await app.get(BaseDatos).consulta('update usuarios set totp_ultimo_paso = null where lower(email) = $1', [email.toLowerCase()]);
  return generar(secreto);
}
async function activar2fa(token: string) {
  const preparacion = await llamar('/2fa/preparar', { metodo: 'POST', token });
  assert.equal(preparacion.estado, 200, JSON.stringify(preparacion.datos));
  const activacion = await llamar('/2fa/activar', { metodo: 'POST', token, cuerpo: { codigo: generar(preparacion.datos.secreto) } });
  assert.equal(activacion.estado, 200, JSON.stringify(activacion.datos));
  return { secreto: preparacion.datos.secreto as string, codigos: activacion.datos.codigosRecuperacion as string[] };
}
/** Alta de una empresa nueva con su administrador y el autenticador ya activado. */
async function nuevaEmpresa(etiqueta: string) {
  const email = `${etiqueta}.${unico}@prueba.es`;
  const respuesta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', aceptaCondiciones: true, email, contrasena: 'secreto-largo-123', nombreCompleto: `Admin ${etiqueta}`, nombreEmpresa: `Empresa ${etiqueta}` } });
  assert.equal(respuesta.estado, 201, JSON.stringify(respuesta.datos));
  const dobleFactor = await activar2fa(respuesta.datos.token);
  return { email, token: respuesta.datos.token as string, ...dobleFactor };
}
async function nuevoEmpleado(tokenAdmin: string, etiqueta: string, email?: string) {
  const inv = await llamar('/invitaciones', { metodo: 'POST', token: tokenAdmin, cuerpo: { rol: 'empleado' } });
  const correo = email ?? `${etiqueta}.${unico}@prueba.es`;
  const respuesta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', aceptaCondiciones: true, codigo: inv.datos.codigo, email: correo, contrasena: 'secreto-largo-123', nombreCompleto: `Emp ${etiqueta}` } });
  assert.equal(respuesta.estado, 201, JSON.stringify(respuesta.datos));
  return { email: correo, token: respuesta.datos.token as string };
}

const CLAVE_SUPER = 'superadmin-clave-1234';
/** Superadmin creado directamente en la BD (como hace el comando crear-superadmin) y con el autenticador activo. */
async function nuevoSuperadmin(etiqueta: string) {
  const baseDatos = app.get(BaseDatos);
  const plataforma = (await baseDatos.una('select id from empresas where es_plataforma'))
    ?? (await baseDatos.una(`insert into empresas (nombre, es_plataforma, estado, plan, prueba_hasta) values ('Plataforma Jornix', true, 'activa', 'empresa', null) returning id`));
  const email = `super.${etiqueta}.${unico}@framarketing.test`;
  await baseDatos.consulta(`insert into usuarios (empresa_id, email, hash_contrasena, nombre_completo, rol) values ($1, $2, $3, 'Super Fran', 'superadmin')`, [plataforma.id, email, await cifrarContrasena(CLAVE_SUPER)]);
  const respuesta = await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email, contrasena: CLAVE_SUPER } });
  assert.equal(respuesta.datos.fase, 'configurar_2fa', 'el superadmin también debe configurar el autenticador');
  const dobleFactor = await activar2fa(respuesta.datos.token);
  return { email, token: respuesta.datos.token as string, ...dobleFactor };
}
/** Entra como lo haría el navegador (cookies) y devuelve las cabeceras para seguir llamando. */
async function entrarWeb(email: string, contrasena: string, secreto?: string) {
  const respuesta = await llamar('/acceso/entrar', { web: true, metodo: 'POST', cuerpo: { email, contrasena } });
  const cookiesDe = (lista: string[]) => lista.map((cookie) => cookie.split(';')[0]);
  let jar = new Map(cookiesDe(respuesta.cookies).map((cookie) => [cookie.split('=')[0], cookie] as const));
  const cabecera = () => [...jar.values()].join('; ');
  const csrf = () => decodeURIComponent(jar.get('jornix_csrf')!.split('=')[1]);
  if (respuesta.datos.fase === 'pendiente_2fa') {
    const verificacion = await llamar('/2fa/verificar', { web: true, cookies: cabecera(), csrf: csrf(), metodo: 'POST', cuerpo: { codigo: await codigoNuevo(secreto!, email) } });
    assert.equal(verificacion.estado, 200);
  }
  return {
    llamar: (ruta: string, opciones: Opciones = {}) => llamar(ruta, { ...opciones, web: true, cookies: cabecera(), csrf: csrf() }),
    // Aplica las cookies nuevas que devuelva el servidor (p. ej. al entrar o salir de «entrar como»)
    aplicar: (cookies: string[]) => { for (const cookie of cookiesDe(cookies)) jar.set(cookie.split('=')[0], cookie); },
    cookies: cabecera,
  };
}

const ctx: Record<string, any> = {};
const rango = (dias = 3) => `desde=${new Date(Date.now() - 86400_000 * dias).toISOString()}&hasta=${new Date(Date.now() + 86400_000).toISOString()}`;

before(async () => {
  app = await crearApp();
  await app.listen(0);
  base = (await app.getUrl()).replace('[::1]', 'localhost');
});
after(async () => { await app.close(); });

test('alta de empresa A con su administrador', async () => {
  const respuesta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', aceptaCondiciones: true, email: `admin.a.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Ana Admin', dni: '1A', nombreEmpresa: 'Empresa A', cif: 'B1' } });
  assert.equal(respuesta.estado, 201, JSON.stringify(respuesta.datos));
  assert.equal(respuesta.datos.fase, 'configurar_2fa', 'el administrador debe configurar el autenticador');
  ctx.adminA = respuesta.datos.token;
  Object.assign(ctx, { adminAEmail: `admin.a.${unico}@prueba.es` });
  ctx.adminA2fa = await activar2fa(ctx.adminA);
  const perfilPropio = await llamar('/yo', { token: ctx.adminA });
  assert.equal(perfilPropio.datos.usuario.rol, 'admin');
  assert.equal(perfilPropio.datos.empresa.nombre, 'Empresa A');
  ctx.adminAId = perfilPropio.datos.usuario.id;
});

test('email duplicado, contraseña corta y campos no previstos se rechazan', async () => {
  const duplicado = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', aceptaCondiciones: true, email: `ADMIN.a.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Xavi', nombreEmpresa: 'Otra' } });
  assert.equal(duplicado.estado, 409);
  const corta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', aceptaCondiciones: true, email: `x.${unico}@prueba.es`, contrasena: '123', nombreCompleto: 'Xavi', nombreEmpresa: 'Otra' } });
  assert.equal(corta.estado, 400);
  const colado = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', aceptaCondiciones: true, email: `y.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Yago', nombreEmpresa: 'Otra', rol: 'admin' } });
  assert.equal(colado.estado, 400, 'campo rol no previsto');
});

test('invitación y alta de empleado', async () => {
  const inv = await llamar('/invitaciones', { metodo: 'POST', token: ctx.adminA, cuerpo: { rol: 'empleado' } });
  assert.equal(inv.estado, 201);
  const respuesta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', aceptaCondiciones: true, codigo: inv.datos.codigo.toLowerCase(), email: `emp.a.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Eva Empleada' } });
  assert.equal(respuesta.estado, 201, JSON.stringify(respuesta.datos));
  ctx.empA = respuesta.datos.token;
  ctx.empAId = (await llamar('/yo', { token: ctx.empA })).datos.usuario.id;
  const reusar = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', aceptaCondiciones: true, codigo: inv.datos.codigo, email: `otro.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Otro' } });
  assert.equal(reusar.estado, 400, 'el código es de un solo uso');
});

test('el empleado no puede usar rutas de administrador', async () => {
  assert.equal((await llamar('/invitaciones', { metodo: 'POST', token: ctx.empA, cuerpo: {} })).estado, 403);
  assert.equal((await llamar('/empresa', { metodo: 'PATCH', token: ctx.empA, cuerpo: { nombre: 'Pirata' } })).estado, 403);
  assert.equal((await llamar(`/usuarios/${ctx.empAId}`, { metodo: 'PATCH', token: ctx.empA, cuerpo: { rol: 'admin' } })).estado, 403);
});

test('fichaje: inicio, pausa, reanudar y fin', async () => {
  let respuesta = await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'inicio' } });
  assert.equal(respuesta.estado, 200, JSON.stringify(respuesta.datos));
  assert.equal(respuesta.datos.jornadas.length, 1);
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'inicio' } })).estado, 400, 'no dos jornadas abiertas');
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'reanudar' } })).estado, 400, 'no reanudar sin pausa');
  respuesta = await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'pausa' } });
  assert.equal(respuesta.datos.pausas.length, 1);
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'pausa' } })).estado, 400);
  respuesta = await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'reanudar' } });
  assert.ok(respuesta.datos.pausas[0].fin);
  respuesta = await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'fin' } });
  assert.ok(respuesta.datos.jornadas[0].fin);
  ctx.jornadaId = respuesta.datos.jornadas[0].id;
});

test('fichaje sin conexión: acepta hora pasada (<72 h) y la marca', async () => {
  const momento = new Date(Date.now() - 2 * 3600_000).toISOString();
  const respuesta = await llamar('/fichaje', { metodo: 'POST', token: ctx.adminA, cuerpo: { accion: 'inicio', momento } });
  assert.equal(respuesta.estado, 200);
  assert.equal(respuesta.datos.jornadas.at(-1).origen, 'sin_conexion');
  const futuro = await llamar('/fichaje', { metodo: 'POST', token: ctx.adminA, cuerpo: { accion: 'fin', momento: new Date(Date.now() + 3600_000).toISOString() } });
  assert.equal(futuro.estado, 400, 'no se puede fichar en el futuro');
  await llamar('/fichaje', { metodo: 'POST', token: ctx.adminA, cuerpo: { accion: 'fin' } });
});

test('historial: el empleado solo ve lo suyo; el admin ve todo', async () => {
  const propio = await llamar(`/jornadas?${rango()}`, { token: ctx.empA });
  assert.equal(propio.estado, 200);
  assert.ok(propio.datos.jornadas.every((jornada: any) => jornada.usuario_id === ctx.empAId));
  assert.equal((await llamar(`/jornadas?${rango()}&usuario_id=todos`, { token: ctx.empA })).estado, 404, 'si no es tuyo: 404');
  const todas = await llamar(`/jornadas?${rango()}&usuario_id=todos`, { token: ctx.adminA });
  assert.equal(new Set(todas.datos.jornadas.map((jornada: any) => jornada.usuario_id)).size, 2);
});

test('la corrección del admin queda auditada', async () => {
  const jornada = (await llamar(`/jornadas?${rango(1)}&usuario_id=${ctx.empAId}`, { token: ctx.adminA })).datos.jornadas[0];
  const inicio = new Date(new Date(jornada.inicio).getTime() - 3600_000).toISOString();
  const respuesta = await llamar(`/jornadas/${jornada.id}`, { metodo: 'PATCH', token: ctx.adminA, cuerpo: { inicio, nota: 'Olvidó fichar' } });
  assert.equal(respuesta.estado, 200, JSON.stringify(respuesta.datos));
  assert.equal(respuesta.datos.origen, 'manual');
  const auditoria = await llamar('/auditoria', { token: ctx.adminA });
  const entrada = auditoria.datos.find((activacion: any) => activacion.fila_id === jornada.id && activacion.accion === 'UPDATE' && activacion.datos_despues.nota === 'Olvidó fichar');
  assert.ok(entrada, 'existe entrada de auditoría');
  assert.equal(entrada.cambiado_por, ctx.adminAId);
  const manual = await llamar('/jornadas', { metodo: 'POST', token: ctx.adminA, cuerpo: { usuario_id: ctx.empAId, inicio: '2026-12-01T08:00:00Z', fin: '2026-12-01T16:00:00Z', minutos_pausa: 30, nota: 'Alta manual' } });
  assert.equal(manual.estado, 201, JSON.stringify(manual.datos));
});

test('ausencias: solicitud del empleado y aprobación del admin', async () => {
  const respuesta = await llamar('/ausencias', { metodo: 'POST', token: ctx.empA, cuerpo: { tipo: 'vacaciones', fecha_desde: '2026-08-03', fecha_hasta: '2026-08-14', estado: 'aprobada' } });
  assert.equal(respuesta.estado, 201);
  assert.equal(respuesta.datos.estado, 'pendiente', 'el empleado no puede autoaprobarse');
  assert.equal((await llamar(`/ausencias/${respuesta.datos.id}`, { metodo: 'PATCH', token: ctx.empA, cuerpo: { estado: 'aprobada' } })).estado, 403);
  const respuestaAprobacion = await llamar(`/ausencias/${respuesta.datos.id}`, { metodo: 'PATCH', token: ctx.adminA, cuerpo: { estado: 'aprobada' } });
  assert.equal(respuestaAprobacion.datos.estado, 'aprobada');
  assert.equal(respuestaAprobacion.datos.revisado_por, ctx.adminAId);
  assert.equal((await llamar(`/ausencias/${respuesta.datos.id}`, { metodo: 'DELETE', token: ctx.empA })).estado, 403, 'ya aprobada');
  ctx.ausenciaId = respuesta.datos.id;
});

test('nóminas y documentos', async () => {
  const pdf = new Blob([Buffer.from('%PDF-1.4\n%prueba\n')], { type: 'application/pdf' });
  const formulario = new FormData();
  formulario.append('usuario_id', ctx.empAId); formulario.append('mes', '2026-11'); formulario.append('bruto', '2100,50'); formulario.append('neto', '1700'); formulario.append('archivo', pdf, 'nomina.pdf');
  const subida = await llamar('/nominas', { metodo: 'POST', token: ctx.adminA, formulario: formulario });
  assert.equal(subida.estado, 201, JSON.stringify(subida.datos));
  assert.equal(subida.datos.bruto, 2100.5);
  assert.equal((await llamar('/nominas', { token: ctx.empA })).datos.length, 1);
  const archivo = await llamar(`/nominas/${subida.datos.id}/archivo`, { token: ctx.empA });
  assert.equal(archivo.estado, 200);
  assert.match(Buffer.from(archivo.datos).toString(), /PDF/);
  assert.ok((await llamar('/nominas', { token: ctx.empA })).datos[0].visto_en, 'marcada como vista');
  const mala = new FormData(); mala.append('usuario_id', ctx.empAId); mala.append('mes', '2026-11'); mala.append('archivo', new Blob(['x'], { type: 'text/html' }), 'x.html');
  assert.equal((await llamar('/nominas', { metodo: 'POST', token: ctx.adminA, formulario: mala })).estado, 400, 'solo PDF o imagen');

  const formularioDocumento = new FormData(); formularioDocumento.append('titulo', 'Justificante médico'); formularioDocumento.append('categoria', 'Justificante'); formularioDocumento.append('archivo', pdf, 'justificante.pdf');
  const doc = await llamar('/documentos', { metodo: 'POST', token: ctx.empA, formulario: formularioDocumento });
  assert.equal(doc.estado, 201, JSON.stringify(doc.datos));
  assert.equal(doc.datos.usuario_id, ctx.empAId);
  ctx.documentoId = doc.datos.id; ctx.nominaId = subida.datos.id;
});

test('aislamiento entre empresas', async () => {
  const respuesta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', aceptaCondiciones: true, email: `admin.b.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Bruno', nombreEmpresa: 'Empresa B' } });
  assert.equal(respuesta.estado, 201);
  await activar2fa(respuesta.datos.token);
  const adminB = respuesta.datos.token;
  const todo = 'desde=2020-01-01T00:00:00Z&hasta=2030-01-01T00:00:00Z';
  assert.equal((await llamar(`/jornadas?${todo}&usuario_id=todos`, { token: adminB })).datos.jornadas.length, 0);
  assert.equal((await llamar(`/jornadas?${todo}&usuario_id=${ctx.empAId}`, { token: adminB })).datos.jornadas.length, 0);
  assert.equal((await llamar('/usuarios', { token: adminB })).datos.length, 1);
  assert.equal((await llamar('/nominas', { token: adminB })).datos.length, 0);
  assert.equal((await llamar(`/nominas/${ctx.nominaId}/archivo`, { token: adminB })).estado, 404);
  assert.equal((await llamar(`/documentos/${ctx.documentoId}/archivo`, { token: adminB })).estado, 404);
  assert.equal((await llamar(`/usuarios/${ctx.empAId}`, { metodo: 'PATCH', token: adminB, cuerpo: { activo: false } })).estado, 404);
  assert.equal((await llamar(`/ausencias/${ctx.ausenciaId}`, { metodo: 'PATCH', token: adminB, cuerpo: { estado: 'rechazada' } })).estado, 404);
  assert.equal((await llamar(`/jornadas/${ctx.jornadaId}`, { metodo: 'DELETE', token: adminB })).estado, 404);
});

test('desactivar a un empleado invalida su sesión', async () => {
  const respuesta = await llamar(`/usuarios/${ctx.empAId}`, { metodo: 'PATCH', token: ctx.adminA, cuerpo: { activo: false } });
  assert.equal(respuesta.estado, 200);
  assert.equal((await llamar('/yo', { token: ctx.empA })).estado, 401);
  const entrar = await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: `emp.a.${unico}@prueba.es`, contrasena: 'secreto-largo-123' } });
  assert.equal(entrar.estado, 401);
});

test('entrar con contraseña errónea', async () => {
  assert.equal((await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: `admin.a.${unico}@prueba.es`, contrasena: 'mala' } })).estado, 401);
  const bien = await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: `Admin.A.${unico}@prueba.es`, contrasena: 'secreto-largo-123' } });
  assert.equal(bien.estado, 200);
  assert.equal(bien.datos.fase, 'pendiente_2fa', 'el administrador con autenticador debe dar su código');
});

test('la contraseña se guarda con Argon2id y exige entre 12 y 128 caracteres', async () => {
  const baseDatos = app.get(BaseDatos);
  const usuario = await baseDatos.una('select hash_contrasena from usuarios where email = $1', [`admin.a.${unico}@prueba.es`]);
  assert.ok(usuario.hash_contrasena.startsWith('$argon2id$'));
  const once = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', aceptaCondiciones: true, email: `c.${unico}@prueba.es`, contrasena: '12345678901', nombreCompleto: 'Corta', nombreEmpresa: 'X1' } });
  assert.equal(once.estado, 400);
  const larga = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', aceptaCondiciones: true, email: `l.${unico}@prueba.es`, contrasena: 'a'.repeat(129), nombreCompleto: 'Larga', nombreEmpresa: 'X2' } });
  assert.equal(larga.estado, 400);
});

test('un hash bcrypt antiguo sigue valiendo y se renueva a Argon2id al entrar', async () => {
  const baseDatos = app.get(BaseDatos);
  const email = `admin.a.${unico}@prueba.es`;
  await baseDatos.consulta('update usuarios set hash_contrasena = $2 where email = $1', [email, await bcrypt.hash('secreto-largo-123', 4)]);
  assert.equal((await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email, contrasena: 'secreto-largo-123' } })).estado, 200);
  const usuario = await baseDatos.una('select hash_contrasena from usuarios where email = $1', [email]);
  assert.ok(usuario.hash_contrasena.startsWith('$argon2id$'));
});

test('5 fallos bloquean la cuenta 15 min, con el mismo mensaje exista o no el email', async () => {
  const entrar = (email: string, contrasena: string) => llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email, contrasena } });
  const real = `admin.b.${unico}@prueba.es`;
  const falso = `no.existe.${unico}@prueba.es`;
  const activacion = await entrar(real, 'mala-contrasena-1');
  const intento = await entrar(falso, 'mala-contrasena-1');
  assert.equal(activacion.estado, 401); assert.equal(intento.estado, 401);
  assert.equal(activacion.datos.message, intento.datos.message);
  for (let indice = 0; indice < 4; indice++) { await entrar(real, 'mala-contrasena-1'); await entrar(falso, 'mala-contrasena-1'); }
  // Ya bloqueados: ni con la contraseña buena entra
  const bloqueado = await entrar(real, 'secreto-largo-123');
  const bloqueadoFalso = await entrar(falso, 'secreto-largo-123');
  assert.equal(bloqueado.estado, 429); assert.equal(bloqueadoFalso.estado, 429);
  assert.equal(bloqueado.datos.message, bloqueadoFalso.datos.message);
  // Pasados los 15 min se puede volver a entrar
  await app.get(BaseDatos).consulta(`update intentos_acceso set bloqueado_hasta = now() - interval '1 second' where clave = $1`, [`email:${real}`]);
  assert.equal((await entrar(real, 'secreto-largo-123')).estado, 200);
});

test('salud responde sin sesión', async () => {
  const respuesta = await llamar('/salud');
  assert.equal(respuesta.estado, 200);
  assert.equal(respuesta.datos.ok, true);
});

// ───────── Seguridad (nivel alta) ─────────

test('un administrador sin autenticador no puede usar nada hasta configurarlo', async () => {
  const email = `sin2fa.${unico}@prueba.es`;
  const respuesta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', aceptaCondiciones: true, email, contrasena: 'secreto-largo-123', nombreCompleto: 'Sin Dos', nombreEmpresa: 'Empresa S' } });
  assert.equal(respuesta.datos.fase, 'configurar_2fa');
  assert.equal((await llamar(`/jornadas?${rango()}`, { token: respuesta.datos.token })).estado, 403);
  assert.equal((await llamar('/usuarios', { token: respuesta.datos.token })).estado, 403);
  const perfilPropio = await llamar('/yo', { token: respuesta.datos.token });
  assert.equal(perfilPropio.estado, 200);
  assert.equal(perfilPropio.datos.fase, 'configurar_2fa');
  assert.equal(perfilPropio.datos.empresa, undefined, 'no se da información de la empresa hasta tener sesión completa');
  // Código erróneo: no se activa
  await llamar('/2fa/preparar', { metodo: 'POST', token: respuesta.datos.token });
  assert.equal((await llamar('/2fa/activar', { metodo: 'POST', token: respuesta.datos.token, cuerpo: { codigo: '000000' } })).estado, 400);
  // Un administrador no puede desactivar su autenticador
  const activacion = await nuevaEmpresa('desact');
  assert.equal((await llamar('/2fa/desactivar', { metodo: 'POST', token: activacion.token, cuerpo: { contrasena: 'secreto-largo-123', codigo: generar(activacion.secreto) } })).estado, 403);
});

test('entrar con autenticador: código, código de recuperación de un solo uso y reutilización', async () => {
  const activacion = await nuevaEmpresa('dosfa');
  assert.equal(activacion.codigos.length, 10);
  const entrar = () => llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: activacion.email, contrasena: 'secreto-largo-123' } });
  let sesion = await entrar();
  assert.equal(sesion.datos.fase, 'pendiente_2fa');
  assert.equal((await llamar('/usuarios', { token: sesion.datos.token })).estado, 403, 'sin código no se entra');
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: sesion.datos.token, cuerpo: { codigo: '123456' } })).estado, 400);
  const bueno = await codigoNuevo(activacion.secreto, activacion.email);
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: sesion.datos.token, cuerpo: { codigo: bueno } })).estado, 200);
  assert.equal((await llamar('/usuarios', { token: sesion.datos.token })).estado, 200);
  // El mismo código no se puede usar dos veces
  sesion = await entrar();
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: sesion.datos.token, cuerpo: { codigo: bueno } })).estado, 400, 'código reutilizado');
  // Código de recuperación: vale una vez
  const rec = activacion.codigos[0];
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: sesion.datos.token, cuerpo: { codigoRecuperacion: rec } })).estado, 200);
  sesion = await entrar();
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: sesion.datos.token, cuerpo: { codigoRecuperacion: rec } })).estado, 400, 'recuperación gastada');
  // 5 fallos bloquean la verificación
  for (let indice = 0; indice < 5; indice++) await llamar('/2fa/verificar', { metodo: 'POST', token: sesion.datos.token, cuerpo: { codigo: '111111' } });
  const bloqueado = await llamar('/2fa/verificar', { metodo: 'POST', token: sesion.datos.token, cuerpo: { codigoRecuperacion: activacion.codigos[1] } });
  assert.equal(bloqueado.estado, 429);
});

test('dispositivo de confianza: no vuelve a pedir el código durante 90 días', async () => {
  const activacion = await nuevaEmpresa('confianza');
  const entrar = (extra: object = {}) => llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: activacion.email, contrasena: 'secreto-largo-123', ...extra } });
  const sesion = await entrar();
  const verificacion = await llamar('/2fa/verificar', { metodo: 'POST', token: sesion.datos.token, cuerpo: { codigo: await codigoNuevo(activacion.secreto, activacion.email), confiar: true } });
  assert.equal(verificacion.estado, 200);
  assert.ok(verificacion.datos.dispositivo);
  assert.equal((await entrar({ dispositivo: verificacion.datos.dispositivo })).datos.fase, 'completa');
  assert.equal((await entrar({ dispositivo: 'otro-dispositivo-falso' })).datos.fase, 'pendiente_2fa');
  // Si el administrador de la empresa le quita el autenticador, la sesión se cierra y tendrá que configurarlo otra vez
  const emp = await nuevoEmpleado(activacion.token, 'confianza-emp');
  const empId = (await llamar('/yo', { token: emp.token })).datos.usuario.id;
  assert.equal((await llamar(`/usuarios/${empId}`, { metodo: 'PATCH', token: activacion.token, cuerpo: { restablecer_2fa: true } })).estado, 200);
  assert.equal((await llamar('/yo', { token: emp.token })).estado, 401);
});

test('web: cookie HttpOnly, sin token en el cuerpo y protección CSRF', async () => {
  const activacion = await nuevaEmpresa('web');
  const emp = await nuevoEmpleado(activacion.token, 'web-emp');
  const respuesta = await llamar('/acceso/entrar', { web: true, metodo: 'POST', cuerpo: { email: emp.email, contrasena: 'secreto-largo-123' } });
  assert.equal(respuesta.estado, 200);
  assert.equal(respuesta.datos.token, undefined, 'el token no viaja en el cuerpo en la web');
  const sesion = respuesta.cookies.find((cookie) => cookie.startsWith('jornix_sesion='))!;
  const csrfCookie = respuesta.cookies.find((cookie) => cookie.startsWith('jornix_csrf='))!;
  assert.match(sesion, /HttpOnly/i);
  assert.match(sesion, /SameSite=Strict/i);
  assert.doesNotMatch(csrfCookie, /HttpOnly/i, 'el JS de la página debe poder leer el token CSRF');
  const cookies = `${sesion.split(';')[0]}; ${csrfCookie.split(';')[0]}`;
  const csrf = decodeURIComponent(csrfCookie.split(';')[0].split('=')[1]);
  assert.equal((await llamar('/yo', { web: true, cookies })).estado, 200, 'GET con cookie');
  const cuerpo = { accion: 'inicio' };
  assert.equal((await llamar('/fichaje', { web: true, cookies, metodo: 'POST', cuerpo })).estado, 403, 'POST con cookie y sin CSRF');
  assert.equal((await llamar('/fichaje', { web: true, cookies, metodo: 'POST', cuerpo, csrf: 'falso' })).estado, 403, 'CSRF falso');
  assert.equal((await llamar('/fichaje', { web: true, cookies, metodo: 'POST', cuerpo, csrf })).estado, 200, 'POST con CSRF correcto');
  // Salir cierra la sesión en el servidor, no solo borra la cookie
  assert.equal((await llamar('/acceso/salir', { web: true, cookies, metodo: 'POST', csrf })).estado, 200);
  assert.equal((await llamar('/yo', { web: true, cookies })).estado, 401);
});

test('mis sesiones: ver, cerrar una y cerrar las demás; la de otro usuario da 404', async () => {
  const activacion = await nuevaEmpresa('sesiones');
  const emp = await nuevoEmpleado(activacion.token, 'sesiones-emp');
  const otra = (await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: emp.email, contrasena: 'secreto-largo-123' } })).datos.token;
  const lista = await llamar('/sesiones', { token: emp.token });
  assert.equal(lista.datos.length, 2);
  assert.equal(lista.datos.filter((sesion: any) => sesion.actual).length, 1);
  const ajena = (await llamar('/sesiones', { token: activacion.token })).datos[0].id;
  assert.equal((await llamar(`/sesiones/${ajena}`, { metodo: 'DELETE', token: emp.token })).estado, 404);
  assert.equal((await llamar('/sesiones', { metodo: 'DELETE', token: emp.token })).estado, 200);
  assert.equal((await llamar('/yo', { token: otra })).estado, 401, 'la otra sesión se cerró');
  assert.equal((await llamar('/yo', { token: emp.token })).estado, 200, 'esta sigue abierta');
  // Caducidad por inactividad (24 h)
  await app.get(BaseDatos).consulta(`update sesiones set ultimo_uso = now() - interval '25 hours' where usuario_id = (select id from usuarios where email = $1)`, [emp.email]);
  assert.equal((await llamar('/yo', { token: emp.token })).estado, 401);
});

test('recuperar contraseña: enlace de un solo uso y de 1 h, cierra todas las sesiones', async () => {
  const activacion = await nuevaEmpresa('olvido');
  const baseDatos = app.get(BaseDatos); const bandeja = app.get(Correos).bandeja;
  bandeja.length = 0;
  const conocido = await llamar('/acceso/olvido', { metodo: 'POST', cuerpo: { email: activacion.email } });
  const desconocido = await llamar('/acceso/olvido', { metodo: 'POST', cuerpo: { email: `nadie.${unico}@prueba.es` } });
  assert.equal(conocido.estado, 200); assert.equal(desconocido.estado, 200);
  assert.deepEqual(conocido.datos, desconocido.datos, 'misma respuesta exista o no el email');
  assert.equal(bandeja.length, 1, 'solo se envía correo si el email existe');
  const token = bandeja[0].texto.match(/restablecer=([\w-]+)/)![1];
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token, contrasenaNueva: 'corta' } })).estado, 400);
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token: 'inventado', contrasenaNueva: 'otra-contrasena-larga' } })).estado, 400);
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token, contrasenaNueva: 'otra-contrasena-larga' } })).estado, 200);
  assert.equal((await llamar('/yo', { token: activacion.token })).estado, 401, 'las sesiones abiertas se cierran');
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token, contrasenaNueva: 'otra-contrasena-larga' } })).estado, 400, 'un solo uso');
  assert.equal((await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: activacion.email, contrasena: 'secreto-largo-123' } })).estado, 401);
  assert.equal((await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: activacion.email, contrasena: 'otra-contrasena-larga' } })).estado, 200);
  // Caducidad a la hora
  await llamar('/acceso/olvido', { metodo: 'POST', cuerpo: { email: activacion.email } });
  const tokenRestablecer = bandeja.at(-1)!.texto.match(/restablecer=([\w-]+)/)![1];
  await baseDatos.consulta(`update restablecimientos set caduca_en = now() - interval '1 minute'`);
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token: tokenRestablecer, contrasenaNueva: 'otra-contrasena-larga' } })).estado, 400, 'enlace caducado');
});

test('contraseña antigua de menos de 12 caracteres: obliga a cambiarla', async () => {
  const activacion = await nuevaEmpresa('corta');
  const emp = await nuevoEmpleado(activacion.token, 'corta-emp');
  await app.get(BaseDatos).consulta('update usuarios set hash_contrasena = $2 where email = $1', [emp.email, await bcrypt.hash('corta1234', 4)]);
  const respuesta = await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: emp.email, contrasena: 'corta1234' } });
  assert.equal(respuesta.estado, 200);
  assert.equal(respuesta.datos.debeCambiarContrasena, true);
  assert.equal((await llamar('/fichaje/hoy', { token: respuesta.datos.token })).estado, 403, 'no puede usar nada hasta cambiarla');
  const perfilPropio = await llamar('/yo', { token: respuesta.datos.token });
  assert.equal(perfilPropio.datos.debeCambiarContrasena, true);
  assert.equal((await llamar('/yo', { metodo: 'PATCH', token: respuesta.datos.token, cuerpo: { contrasenaActual: 'corta1234', contrasenaNueva: 'otra-corta' } })).estado, 400);
  assert.equal((await llamar('/yo', { metodo: 'PATCH', token: respuesta.datos.token, cuerpo: { contrasenaActual: 'corta1234', contrasenaNueva: 'contrasena-nueva-larga' } })).estado, 200);
  assert.equal((await llamar('/fichaje/hoy', { token: respuesta.datos.token })).estado, 200);
});

test('invitaciones: 72 horas, ligadas a un email si se indica, y se pueden anular', async () => {
  const activacion = await nuevaEmpresa('invita');
  const intento = await nuevaEmpresa('invitab');
  const bandeja = app.get(Correos).bandeja; bandeja.length = 0;
  const destino = `invitado.${unico}@prueba.es`;
  const inv = await llamar('/invitaciones', { metodo: 'POST', token: activacion.token, cuerpo: { rol: 'empleado', email: destino } });
  assert.equal(inv.estado, 201, JSON.stringify(inv.datos));
  const horas = (new Date(inv.datos.caduca_en).getTime() - Date.now()) / 3600_000;
  assert.ok(horas > 71 && horas <= 72, `caduca en ${horas} h`);
  assert.equal(inv.datos.codigo.length, 16);
  assert.equal(bandeja.length, 1);
  assert.ok(bandeja[0].texto.includes(`/?codigo=${inv.datos.codigo}`));
  const otroEmail = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', aceptaCondiciones: true, codigo: inv.datos.codigo, email: `otro.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Otro' } });
  assert.equal(otroEmail.estado, 400, 'la invitación es para otro email');
  assert.equal((await llamar(`/invitaciones/${inv.datos.codigo}`, { metodo: 'DELETE', token: intento.token })).estado, 404, 'no se puede anular la de otra empresa');
  // Caducada
  await app.get(BaseDatos).consulta(`update invitaciones set caduca_en = now() - interval '1 minute' where codigo = $1`, [inv.datos.codigo]);
  const tarde = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', aceptaCondiciones: true, codigo: inv.datos.codigo, email: destino, contrasena: 'secreto-largo-123', nombreCompleto: 'Tarde' } });
  assert.equal(tarde.estado, 400);
  // Anulada
  const inv2 = await llamar('/invitaciones', { metodo: 'POST', token: activacion.token, cuerpo: {} });
  assert.equal((await llamar(`/invitaciones/${inv2.datos.codigo}`, { metodo: 'DELETE', token: activacion.token })).estado, 200);
  const anulada = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', aceptaCondiciones: true, codigo: inv2.datos.codigo, email: `x.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'X' } });
  assert.equal(anulada.estado, 400);
});

test('cifrado AES-256-GCM con rotación de claves', () => {
  const claveUno = Buffer.alloc(32, 1).toString('base64'), claveDos = Buffer.alloc(32, 2).toString('base64');
  const anterior = process.env.CLAVES_CIFRADO;
  try {
    process.env.CLAVES_CIFRADO = `1:${claveUno}`;
    const viejo = new Cifrado().cifrar('secreto');
    assert.ok(viejo.startsWith('v1.1.'));
    process.env.CLAVES_CIFRADO = `1:${claveUno},2:${claveDos}`;
    const cookie = new Cifrado();
    assert.equal(cookie.descifrarTexto(viejo), 'secreto', 'la clave antigua sigue sirviendo para descifrar');
    assert.equal(cookie.esVigente(viejo), false);
    const nuevo = cookie.cifrar('secreto');
    assert.ok(nuevo.startsWith('v1.2.') && cookie.esVigente(nuevo));
    assert.notEqual(cookie.cifrar('secreto'), nuevo, 'cada cifrado usa un IV distinto');
    const manipulado = nuevo.slice(0, -2) + (nuevo.endsWith('A') ? 'B' : 'A') + nuevo.slice(-1);
    assert.throws(() => cookie.descifrar(manipulado), 'un dato alterado no se descifra');
    process.env.CLAVES_CIFRADO = `1:${claveUno},2:corta`;
    assert.throws(() => new Cifrado());
  } finally {
    if (anterior === undefined) delete process.env.CLAVES_CIFRADO; else process.env.CLAVES_CIFRADO = anterior;
  }
});


// ───────── Plataforma: superadmin, clientes, planes, entrar como ─────────

test('sin aceptar las condiciones no se puede registrar nadie', async () => {
  const respuesta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email: `sc.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Sin Condiciones', nombreEmpresa: 'SC SL', aceptaCondiciones: false } });
  assert.equal(respuesta.estado, 400);
  const baseDatos = app.get(BaseDatos);
  const respuestaAprobacion = await nuevaEmpresa('conds');
  const empresa = await baseDatos.una(`select e.condiciones_version, e.condiciones_aceptadas_en from empresas e join usuarios u on u.empresa_id = e.id where u.email = $1`, [respuestaAprobacion.email]);
  assert.ok(empresa.condiciones_aceptadas_en && empresa.condiciones_version, 'queda guardada la fecha y la versión aceptada');
});

test('la zona Plataforma solo existe para el superadmin (404 para los demás)', async () => {
  const activacion = await nuevaEmpresa('plat');
  const superadmin = await nuevoSuperadmin('uno');
  for (const ruta of ['/plataforma/resumen', '/plataforma/clientes', '/plataforma/actividad', '/plataforma/salud', '/plataforma/sugerencias']) {
    assert.equal((await llamar(ruta, { token: activacion.token })).estado, 404, `${ruta} para un administrador de cliente`);
    assert.equal((await llamar(ruta)).estado, 401, `${ruta} sin sesión`);
    assert.equal((await llamar(ruta, { token: superadmin.token })).estado, 200, `${ruta} para el superadmin`);
  }
  assert.equal((await llamar('/usuarios', { token: superadmin.token })).datos.length, 1, 'el superadmin no ve datos de negocio de nadie');
  ctx.sa = superadmin;
});

test('alta de cliente por el superadmin: invitación al administrador, prueba de 14 días y ficha', async () => {
  const bandeja = app.get(Correos).bandeja; bandeja.length = 0;
  const email = `cliente.nuevo.${unico}@prueba.es`;
  const respuesta = await llamar('/plataforma/clientes', { metodo: 'POST', token: ctx.sa.token, cuerpo: { nombre: 'Taller Nuevo SL', plan: 'basico', emailAdmin: email, nombreAdmin: 'Nora' } });
  assert.equal(respuesta.estado, 201, JSON.stringify(respuesta.datos));
  assert.equal(bandeja.length, 1);
  assert.equal(bandeja[0].para, email);
  const codigo = bandeja[0].texto.match(/codigo=([A-Z0-9]+)/)![1];
  assert.equal((await llamar('/plataforma/clientes', { metodo: 'POST', token: ctx.sa.token, cuerpo: { nombre: 'X', plan: 'inventado', emailAdmin: `p.${unico}@prueba.es` } })).estado, 400);
  // La administradora elige su contraseña con el enlace de la invitación
  const alta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', aceptaCondiciones: true, codigo, email, contrasena: 'secreto-largo-123', nombreCompleto: 'Nora Admin' } });
  assert.equal(alta.estado, 201, JSON.stringify(alta.datos));
  assert.equal(alta.datos.fase, 'configurar_2fa');
  assert.equal((await llamar('/plataforma/clientes', { metodo: 'POST', token: ctx.sa.token, cuerpo: { nombre: 'Taller Nuevo SL', emailAdmin: email } })).estado, 409, 'email repetido');
  ctx.clienteId = respuesta.datos.id; ctx.clienteAdmin = { email, token: alta.datos.token, ...(await activar2fa(alta.datos.token)) };
  const ficha = await llamar(`/plataforma/clientes/${respuesta.datos.id}`, { token: ctx.sa.token });
  assert.equal(ficha.datos.empresa.estado, 'prueba');
  assert.equal(ficha.datos.usuarios.length, 1);
  assert.equal(ficha.datos.usuarios[0].rol, 'admin');
  assert.equal(ficha.datos.plan.clave, 'basico');
  const dias = (new Date(ficha.datos.empresa.prueba_hasta).getTime() - Date.now()) / 86400_000;
  assert.ok(dias > 12 && dias <= 14.1, `prueba de ${dias} días`);
  const lista = await llamar('/plataforma/clientes?q=nuevo', { token: ctx.sa.token });
  assert.ok(lista.datos.filas.some((formulario: any) => formulario.id === respuesta.datos.id));
  assert.ok(!lista.datos.filas.some((formulario: any) => formulario.nombre.includes('Plataforma')), 'la empresa de la plataforma no aparece como cliente');
  assert.equal((await llamar(`/plataforma/clientes/${(await app.get(BaseDatos).una('select id from empresas where es_plataforma')).id}`, { token: ctx.sa.token })).estado, 404);
});

test('el cliente no ve las notas internas ni datos de gestión', async () => {
  await llamar(`/plataforma/clientes/${ctx.clienteId}`, { metodo: 'PATCH', token: ctx.sa.token, cuerpo: { notas_internas: 'Cliente difícil, no tocar' } });
  const perfilPropio = await llamar('/yo', { token: ctx.clienteAdmin.token });
  assert.equal(perfilPropio.datos.empresa.notas_internas, undefined);
  assert.equal(perfilPropio.datos.empresa.plan, 'basico');
  assert.equal(perfilPropio.datos.empresa.solo_lectura_efectiva, false);
  const exportado = await llamar('/empresa/exportar', { token: ctx.clienteAdmin.token });
  assert.equal(exportado.estado, 200);
  assert.doesNotMatch(JSON.stringify(exportado.datos), /notas_internas/);
});

test('suspender: cierra las sesiones y no deja entrar; reactivar lo devuelve a la normalidad', async () => {
  const cookie = ctx.clienteAdmin;
  assert.equal((await llamar(`/plataforma/clientes/${ctx.clienteId}`, { metodo: 'PATCH', token: ctx.sa.token, cuerpo: { estado: 'suspendida' } })).estado, 200);
  assert.equal((await llamar('/yo', { token: cookie.token })).estado, 401, 'sesión cerrada al momento');
  const intento = await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: cookie.email, contrasena: 'secreto-largo-123' } });
  assert.equal(intento.estado, 401);
  assert.match(intento.datos.message, /suspendida/);
  assert.equal((await llamar(`/plataforma/clientes/${ctx.clienteId}`, { metodo: 'PATCH', token: ctx.sa.token, cuerpo: { estado: 'activa' } })).estado, 200);
  const sesion = await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: cookie.email, contrasena: 'secreto-largo-123' } });
  assert.equal(sesion.datos.fase, 'pendiente_2fa');
  const verificacion = await llamar('/2fa/verificar', { metodo: 'POST', token: sesion.datos.token, cuerpo: { codigo: await codigoNuevo(cookie.secreto, cookie.email) } });
  assert.equal(verificacion.estado, 200);
  cookie.token = sesion.datos.token;
});

test('solo lectura (impago o prueba terminada): se consulta pero no se modifica (402)', async () => {
  const cookie = ctx.clienteAdmin; const baseDatos = app.get(BaseDatos);
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: cookie.token, cuerpo: { accion: 'inicio' } })).estado, 200);
  await llamar('/fichaje', { metodo: 'POST', token: cookie.token, cuerpo: { accion: 'fin' } });
  await llamar(`/plataforma/clientes/${ctx.clienteId}`, { metodo: 'PATCH', token: ctx.sa.token, cuerpo: { solo_lectura: true } });
  assert.equal((await llamar('/fichaje/hoy', { token: cookie.token })).estado, 200, 'consultar sí');
  assert.equal((await llamar('/yo', { token: cookie.token })).datos.empresa.solo_lectura_efectiva, true);
  const bloqueado = await llamar('/fichaje', { metodo: 'POST', token: cookie.token, cuerpo: { accion: 'inicio' } });
  assert.equal(bloqueado.estado, 402); assert.match(bloqueado.datos.message, /solo lectura/);
  assert.equal((await llamar('/sugerencias', { metodo: 'POST', token: cookie.token, cuerpo: { tipo: 'idea', titulo: 'Sigue funcionando', descripcion: 'Se puede sugerir aunque esté en solo lectura' } })).estado, 201);
  assert.equal((await llamar('/acceso/salir', { metodo: 'POST', token: (await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: cookie.email, contrasena: 'secreto-largo-123' } })).datos.token })).estado, 200);
  await llamar(`/plataforma/clientes/${ctx.clienteId}`, { metodo: 'PATCH', token: ctx.sa.token, cuerpo: { solo_lectura: false } });
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: cookie.token, cuerpo: { accion: 'inicio' } })).estado, 200);
  await llamar('/fichaje', { metodo: 'POST', token: cookie.token, cuerpo: { accion: 'fin' } });
  // Prueba terminada sin elegir plan: también solo lectura
  await baseDatos.consulta(`update empresas set estado = 'prueba', prueba_hasta = current_date - 1 where id = $1`, [ctx.clienteId]);
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: cookie.token, cuerpo: { accion: 'inicio' } })).estado, 402);
  await llamar(`/plataforma/clientes/${ctx.clienteId}`, { metodo: 'PATCH', token: ctx.sa.token, cuerpo: { estado: 'activa' } });
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: cookie.token, cuerpo: { accion: 'inicio' } })).estado, 200, 'al contratar vuelve a funcionar');
  await llamar('/fichaje', { metodo: 'POST', token: cookie.token, cuerpo: { accion: 'fin' } });
});

test('límite de usuarios del plan', async () => {
  const activacion = await nuevaEmpresa('limite'); const baseDatos = app.get(BaseDatos);
  const emp = (await baseDatos.una('select empresa_id from usuarios where email = $1', [activacion.email])).empresa_id;
  for (let indice = 0; indice < 9; indice++) await baseDatos.consulta(`insert into usuarios (empresa_id, email, hash_contrasena, nombre_completo) values ($1, $2, 'x', 'Relleno')`, [emp, `relleno${indice}.${unico}@prueba.es`]);
  const respuesta = await llamar('/invitaciones', { metodo: 'POST', token: activacion.token, cuerpo: {} });
  assert.equal(respuesta.estado, 403); assert.match(respuesta.datos.message, /límite de 10 usuarios/);
  await llamar(`/plataforma/clientes/${emp}`, { metodo: 'PATCH', token: ctx.sa.token, cuerpo: { plan: 'equipo' } });
  assert.equal((await llamar('/invitaciones', { metodo: 'POST', token: activacion.token, cuerpo: {} })).estado, 201, 'con el plan Equipo caben más');
  const sesion = await llamar('/suscripcion', { token: activacion.token });
  assert.equal(sesion.datos.plan.clave, 'equipo'); assert.equal(sesion.datos.uso.usuarios, 10);
  assert.equal((await llamar('/suscripcion', { token: (await nuevoEmpleado(activacion.token, 'limite-emp2').catch(() => ({ token: '' }))).token })).estado === 200, false, 'la suscripción es solo para administradores');
});

test('entrar como: solo lectura por defecto, banner, no se toca la seguridad y todo queda en Actividad', async () => {
  const activacion = await nuevaEmpresa('como');
  const emp = await nuevoEmpleado(activacion.token, 'como-emp');
  const empId = (await llamar('/yo', { token: emp.token })).datos.usuario.id;
  const empresaId = (await app.get(BaseDatos).una('select empresa_id from usuarios where id = $1', [empId])).empresa_id;
  const como = await llamar(`/plataforma/clientes/${empresaId}/entrar-como`, { metodo: 'POST', token: ctx.sa.token, cuerpo: { usuario_id: empId } });
  assert.equal(como.estado, 200, JSON.stringify(como.datos));
  const token = como.datos.token;
  const perfilPropio = await llamar('/yo', { token: token });
  assert.equal(perfilPropio.datos.usuario.id, empId);
  assert.ok(perfilPropio.datos.suplantador, 'el front muestra el banner «Estás viendo como…»');
  assert.equal((await llamar('/fichaje/hoy', { token: token })).estado, 200, 'ver sí');
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: token, cuerpo: { accion: 'inicio' } })).estado, 403, 'modificar no');
  for (const [ruta, metodo, cuerpo] of [['/yo', 'PATCH', { contrasenaActual: 'secreto-largo-123', contrasenaNueva: 'otra-contrasena-larga' }], ['/2fa/preparar', 'POST', {}], ['/sesiones', 'DELETE', undefined]] as const) {
    assert.equal((await llamar(ruta, { metodo, token: token, cuerpo })).estado, 403, `${metodo} ${ruta} no se puede mientras se ve la cuenta de otro`);
  }
  // Con permiso de escritura queda cada acción registrada
  const conEscritura = await llamar(`/plataforma/clientes/${empresaId}/entrar-como`, { metodo: 'POST', token: ctx.sa.token, cuerpo: { usuario_id: empId, escritura: true } });
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: conEscritura.datos.token, cuerpo: { accion: 'inicio' } })).estado, 200);
  const act = await llamar(`/plataforma/actividad?empresa_id=${empresaId}`, { token: ctx.sa.token });
  const tipos = act.datos.filas.map((formulario: any) => formulario.tipo);
  assert.ok(tipos.includes('entrar_como') && tipos.includes('accion_como'));
  assert.ok(act.datos.filas.find((formulario: any) => formulario.tipo === 'accion_como').suplantador, 'queda quién estaba dentro');
  // El administrador del cliente ve lo ocurrido, sin el nombre de quién fue (solo «Soporte de Jornix»)
  const suya = await llamar('/actividad', { token: activacion.token });
  assert.ok(suya.datos.filas.some((formulario: any) => formulario.suplantador === 'Soporte de Jornix'));
  // El superadmin no puede entrar como alguien de otra empresa distinta a la indicada ni como un superadmin
  const otra = await nuevaEmpresa('como-otra');
  assert.equal((await llamar(`/plataforma/clientes/${otra.token ? empresaId : empresaId}/entrar-como`, { metodo: 'POST', token: ctx.sa.token, cuerpo: { usuario_id: (await llamar('/yo', { token: otra.token })).datos.usuario.id } })).estado, 404);
  // Salir cierra la sesión prestada
  assert.equal((await llamar('/acceso/salir-como', { metodo: 'POST', token: token })).estado, 200);
  assert.equal((await llamar('/yo', { token: token })).estado, 401);
  assert.equal((await llamar('/acceso/salir-como', { metodo: 'POST', token: ctx.sa.token })).estado, 400, 'una sesión normal no puede «salir como»');
});

test('entrar como en la web: las cookies cambian y al salir se recupera la sesión original', async () => {
  const activacion = await nuevaEmpresa('comoweb');
  const emp = await nuevoEmpleado(activacion.token, 'comoweb-emp');
  const empId = (await llamar('/yo', { token: emp.token })).datos.usuario.id;
  const empresaId = (await app.get(BaseDatos).una('select empresa_id from usuarios where id = $1', [empId])).empresa_id;
  const superadmin = await nuevoSuperadmin('web');
  const nav = await entrarWeb(superadmin.email, CLAVE_SUPER, superadmin.secreto);
  assert.equal((await nav.llamar('/yo')).datos.usuario.rol, 'superadmin');
  const dentro = await nav.llamar(`/plataforma/clientes/${empresaId}/entrar-como`, { metodo: 'POST', cuerpo: { usuario_id: empId } });
  assert.equal(dentro.estado, 200);
  assert.equal(dentro.datos.token, undefined, 'en la web el token no viaja en el cuerpo');
  nav.aplicar(dentro.cookies);
  assert.equal((await nav.llamar('/yo')).datos.usuario.id, empId);
  const fuera = await nav.llamar('/acceso/salir-como', { metodo: 'POST' });
  assert.equal(fuera.estado, 200);
  nav.aplicar(fuera.cookies);
  assert.equal((await nav.llamar('/yo')).datos.usuario.rol, 'superadmin', 'vuelves a tu cuenta');
});

test('el administrador del cliente puede entrar como un empleado suyo, pero no como otro administrador ni de otra empresa', async () => {
  const activacion = await nuevaEmpresa('adm-como'); const intento = await nuevaEmpresa('adm-como-b');
  const emp = await nuevoEmpleado(activacion.token, 'adm-como-emp');
  const empId = (await llamar('/yo', { token: emp.token })).datos.usuario.id;
  const adminA = (await llamar('/yo', { token: activacion.token })).datos.usuario.id;
  const respuestaAprobacion = await llamar(`/usuarios/${empId}/entrar-como`, { metodo: 'POST', token: activacion.token, cuerpo: {} });
  assert.equal(respuestaAprobacion.estado, 200);
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: respuestaAprobacion.datos.token, cuerpo: { accion: 'inicio' } })).estado, 403, 'solo lectura por defecto');
  assert.equal((await llamar(`/usuarios/${empId}/entrar-como`, { metodo: 'POST', token: intento.token, cuerpo: {} })).estado, 404, 'empleado de otra empresa');
  assert.equal((await llamar(`/usuarios/${adminA}/entrar-como`, { metodo: 'POST', token: activacion.token, cuerpo: {} })).estado, 404, 'ni como otro administrador');
  assert.equal((await llamar(`/usuarios/${empId}/entrar-como`, { metodo: 'POST', token: emp.token, cuerpo: {} })).estado, 403, 'un empleado no puede');
});

test('la actividad es de solo inserción y cada empresa solo ve la suya', async () => {
  const baseDatos = app.get(BaseDatos);
  await assert.rejects(() => baseDatos.consulta(`update actividad set tipo = 'falso' where id = (select min(id) from actividad)`), /solo de inserción|solo inserción/);
  await assert.rejects(() => baseDatos.consulta('delete from actividad where id = (select min(id) from actividad)'), /solo de inserción|solo inserción/);
  await assert.rejects(() => baseDatos.consulta('truncate actividad'), /solo de inserción|solo inserción/);
  const activacion = await nuevaEmpresa('act-a'); const intento = await nuevaEmpresa('act-b');
  const deA = await llamar('/actividad', { token: activacion.token });
  const deB = await llamar('/actividad', { token: intento.token });
  assert.ok(deA.datos.filas.length > 0);
  assert.ok(deA.datos.filas.every((formulario: any) => formulario.usuario === 'Admin act-a' || formulario.usuario === null));
  assert.ok(deB.datos.filas.every((formulario: any) => formulario.usuario === 'Admin act-b' || formulario.usuario === null));
  const emp = await nuevoEmpleado(activacion.token, 'act-emp');
  assert.equal((await llamar('/actividad', { token: emp.token })).estado, 403);
});

test('avisos (campana) y sugerencias de mejora', async () => {
  const activacion = await nuevaEmpresa('sug'); const superadmin = ctx.sa;
  const emp = await nuevoEmpleado(activacion.token, 'sug-emp');
  const bandeja = app.get(Correos).bandeja; bandeja.length = 0;
  const sesion = await llamar('/sugerencias', { metodo: 'POST', token: emp.token, cuerpo: { tipo: 'idea', titulo: 'Fichar con NFC', descripcion: 'Poder fichar acercando el móvil a una etiqueta', pantalla: 'fichar' } });
  assert.equal(sesion.estado, 201, JSON.stringify(sesion.datos));
  assert.equal(sesion.datos.estado, 'nueva');
  assert.ok(bandeja.some((cookie) => cookie.asunto.includes('Fichar con NFC')), 'el superadmin recibe email');
  assert.equal((await llamar('/sugerencias', { metodo: 'POST', token: emp.token, cuerpo: { tipo: 'rara', titulo: 'x', descripcion: 'y' } })).estado, 400);
  // Campana del superadmin
  const campana = await llamar('/avisos', { token: superadmin.token });
  assert.ok(campana.datos.no_leidos >= 1);
  assert.ok(campana.datos.avisos.some((sesion: any) => sesion.tipo === 'sugerencia_nueva'));
  // Bandeja y respuesta
  const bandejaSuperadmin = await llamar('/plataforma/sugerencias?estado=nueva', { token: superadmin.token });
  const mia = bandejaSuperadmin.datos.find((sugerencia: any) => sugerencia.id === sesion.datos.id);
  assert.ok(mia && mia.empresa === 'Empresa sug' && mia.pantalla === 'fichar');
  assert.equal((await llamar(`/plataforma/sugerencias/${sesion.datos.id}`, { metodo: 'PATCH', token: superadmin.token, cuerpo: { estado: 'planificada', respuesta: 'Lo vemos para el próximo trimestre' } })).estado, 200);
  const suya = await llamar('/sugerencias/mias', { token: emp.token });
  assert.equal(suya.datos[0].estado, 'planificada'); assert.equal(suya.datos[0].respuesta, 'Lo vemos para el próximo trimestre');
  const avisosEmp = await llamar('/avisos', { token: emp.token });
  assert.equal(avisosEmp.datos.no_leidos, 1);
  assert.match(avisosEmp.datos.avisos[0].titulo, /planificada/);
  // Marcar como leídos y no ver los de otro
  assert.equal((await llamar('/avisos/leer', { metodo: 'POST', token: emp.token, cuerpo: {} })).datos.marcados, 1);
  assert.equal((await llamar('/avisos/contador', { token: emp.token })).datos.no_leidos, 0);
  assert.equal((await llamar('/sugerencias/mias', { token: activacion.token })).datos.length, 0, 'las sugerencias de otro no se ven');
  // Antispam: 5 por hora
  let ultimo = 0;
  for (let indice = 0; indice < 5; indice++) ultimo = (await llamar('/sugerencias', { metodo: 'POST', token: emp.token, cuerpo: { tipo: 'mejora', titulo: `Otra ${indice}`, descripcion: 'Texto de prueba' } })).estado;
  assert.equal(ultimo, 429);
});

test('acciones en bloque, papelera y borrado definitivo de clientes', async () => {
  const clienteUno = (await llamar('/plataforma/clientes', { metodo: 'POST', token: ctx.sa.token, cuerpo: { nombre: 'Bloque Uno', emailAdmin: `b1.${unico}@prueba.es` } })).datos.id;
  const clienteDos = (await llamar('/plataforma/clientes', { metodo: 'POST', token: ctx.sa.token, cuerpo: { nombre: 'Bloque Dos', emailAdmin: `b2.${unico}@prueba.es` } })).datos.id;
  const accion = (activacion: string, ids: string[]) => llamar('/plataforma/clientes/acciones', { metodo: 'POST', token: ctx.sa.token, cuerpo: { ids, accion: activacion } });
  assert.equal((await accion('archivar', [clienteUno, clienteDos])).datos.afectados, 2);
  assert.ok(!(await llamar('/plataforma/clientes?q=bloque', { token: ctx.sa.token })).datos.filas.length, 'archivados fuera de la vista normal');
  assert.equal((await llamar('/plataforma/clientes?q=bloque&vista=archivados', { token: ctx.sa.token })).datos.filas.length, 2);
  await accion('desarchivar', [clienteUno, clienteDos]);
  assert.equal((await llamar(`/plataforma/clientes/${clienteUno}`, { metodo: 'DELETE', token: ctx.sa.token })).estado, 400, 'primero a la papelera');
  assert.equal((await accion('papelera', [clienteUno])).datos.afectados, 1);
  assert.equal((await llamar('/plataforma/clientes?q=bloque&vista=papelera', { token: ctx.sa.token })).datos.filas.length, 1);
  assert.equal((await accion('restaurar', [clienteUno])).datos.afectados, 1);
  await accion('papelera', [clienteUno]);
  assert.equal((await llamar(`/plataforma/clientes/${clienteUno}`, { metodo: 'DELETE', token: ctx.sa.token })).estado, 200);
  assert.equal((await llamar(`/plataforma/clientes/${clienteUno}`, { token: ctx.sa.token })).estado, 404);
  const rastro = await app.get(BaseDatos).una(`select count(*)::int as n from actividad where empresa_id = $1 and tipo = 'cliente_borrado_definitivo'`, [clienteUno]);
  assert.equal(rastro.n, 1, 'la actividad sobrevive al borrado del cliente');
  assert.equal((await accion('inventada', [clienteDos])).estado, 400);
});

test('salud de la plataforma', async () => {
  const respuesta = await llamar('/plataforma/salud', { token: ctx.sa.token });
  assert.equal(respuesta.estado, 200);
  assert.ok(['ok', 'revisar'].includes(respuesta.datos.semaforo));
  assert.equal(respuesta.datos.base_datos.ok, true);
  assert.ok(respuesta.datos.versiones.migraciones >= 4);
  const resumen = await llamar('/plataforma/resumen', { token: ctx.sa.token });
  assert.ok(resumen.datos.clientes.en_prueba >= 1);
});
