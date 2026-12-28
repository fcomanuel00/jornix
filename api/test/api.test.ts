// Pruebas de extremo a extremo contra una base de datos PostgreSQL real.
// Uso: DATABASE_URL=... JWT_SECRET=... NODE_ENV=test npm test
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import * as OTPAuth from 'otpauth';
import { crearApp } from '../src/main.js';
import { Bd } from '../src/bd.service.js';
import { Cifrado } from '../src/cifrado.service.js';
import { Correos } from '../src/correo.service.js';

let app: INestApplication;
let base = '';
const unico = Date.now().toString(36);

interface Opciones { metodo?: string; token?: string; cuerpo?: unknown; formulario?: FormData; web?: boolean; cookies?: string; csrf?: string }
// Por defecto se llama como la app Android (devuelve el token en el cuerpo); con web:true, como el navegador (cookies)
async function llamar(ruta: string, op: Opciones = {}) {
  const cabeceras: Record<string, string> = {};
  if (!op.web) cabeceras['x-cliente'] = 'app';
  if (op.token) cabeceras.Authorization = `Bearer ${op.token}`;
  if (op.cookies) cabeceras.Cookie = op.cookies;
  if (op.csrf) cabeceras['x-csrf-token'] = op.csrf;
  let cuerpo: any;
  if (op.formulario) cuerpo = op.formulario;
  else if (op.cuerpo !== undefined) { cabeceras['Content-Type'] = 'application/json'; cuerpo = JSON.stringify(op.cuerpo); }
  const res = await fetch(base + '/api' + ruta, { method: op.metodo ?? 'GET', headers: cabeceras, body: cuerpo });
  const tipo = res.headers.get('content-type') ?? '';
  const datos = tipo.includes('json') ? await res.json() : await res.arrayBuffer();
  return { estado: res.status, datos: datos as any, cookies: res.headers.getSetCookie() };
}

// Autenticador: genera el código actual de un secreto. Se reinicia el "último paso usado" para poder reutilizar la ventana de 30 s en pruebas.
const generar = (secreto: string) => new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secreto), digits: 6, period: 30, algorithm: 'SHA1' }).generate();
async function codigoNuevo(secreto: string, email: string) {
  await app.get(Bd).consulta('update usuarios set totp_ultimo_paso = null where lower(email) = $1', [email.toLowerCase()]);
  return generar(secreto);
}
async function activar2fa(token: string) {
  const p = await llamar('/2fa/preparar', { metodo: 'POST', token });
  assert.equal(p.estado, 200, JSON.stringify(p.datos));
  const a = await llamar('/2fa/activar', { metodo: 'POST', token, cuerpo: { codigo: generar(p.datos.secreto) } });
  assert.equal(a.estado, 200, JSON.stringify(a.datos));
  return { secreto: p.datos.secreto as string, codigos: a.datos.codigosRecuperacion as string[] };
}
/** Alta de una empresa nueva con su administrador y el autenticador ya activado. */
async function nuevaEmpresa(etiqueta: string) {
  const email = `${etiqueta}.${unico}@prueba.es`;
  const r = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email, contrasena: 'secreto-largo-123', nombreCompleto: `Admin ${etiqueta}`, nombreEmpresa: `Empresa ${etiqueta}` } });
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  const dobleFactor = await activar2fa(r.datos.token);
  return { email, token: r.datos.token as string, ...dobleFactor };
}
async function nuevoEmpleado(tokenAdmin: string, etiqueta: string, email?: string) {
  const inv = await llamar('/invitaciones', { metodo: 'POST', token: tokenAdmin, cuerpo: { rol: 'empleado' } });
  const correo = email ?? `${etiqueta}.${unico}@prueba.es`;
  const r = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', codigo: inv.datos.codigo, email: correo, contrasena: 'secreto-largo-123', nombreCompleto: `Emp ${etiqueta}` } });
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  return { email: correo, token: r.datos.token as string };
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
  const r = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email: `admin.a.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Ana Admin', dni: '1A', nombreEmpresa: 'Empresa A', cif: 'B1' } });
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  assert.equal(r.datos.fase, 'configurar_2fa', 'el administrador debe configurar el autenticador');
  ctx.adminA = r.datos.token;
  Object.assign(ctx, { adminAEmail: `admin.a.${unico}@prueba.es` });
  ctx.adminA2fa = await activar2fa(ctx.adminA);
  const yo = await llamar('/yo', { token: ctx.adminA });
  assert.equal(yo.datos.usuario.rol, 'admin');
  assert.equal(yo.datos.empresa.nombre, 'Empresa A');
  ctx.adminAId = yo.datos.usuario.id;
});

test('email duplicado, contraseña corta y campos no previstos se rechazan', async () => {
  const duplicado = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email: `ADMIN.a.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Xavi', nombreEmpresa: 'Otra' } });
  assert.equal(duplicado.estado, 409);
  const corta = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email: `x.${unico}@prueba.es`, contrasena: '123', nombreCompleto: 'Xavi', nombreEmpresa: 'Otra' } });
  assert.equal(corta.estado, 400);
  const colado = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email: `y.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Yago', nombreEmpresa: 'Otra', rol: 'admin' } });
  assert.equal(colado.estado, 400, 'campo rol no previsto');
});

test('invitación y alta de empleado', async () => {
  const inv = await llamar('/invitaciones', { metodo: 'POST', token: ctx.adminA, cuerpo: { rol: 'empleado' } });
  assert.equal(inv.estado, 201);
  const r = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', codigo: inv.datos.codigo.toLowerCase(), email: `emp.a.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Eva Empleada' } });
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  ctx.empA = r.datos.token;
  ctx.empAId = (await llamar('/yo', { token: ctx.empA })).datos.usuario.id;
  const reusar = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', codigo: inv.datos.codigo, email: `otro.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Otro' } });
  assert.equal(reusar.estado, 400, 'el código es de un solo uso');
});

test('el empleado no puede usar rutas de administrador', async () => {
  assert.equal((await llamar('/invitaciones', { metodo: 'POST', token: ctx.empA, cuerpo: {} })).estado, 403);
  assert.equal((await llamar('/empresa', { metodo: 'PATCH', token: ctx.empA, cuerpo: { nombre: 'Pirata' } })).estado, 403);
  assert.equal((await llamar(`/usuarios/${ctx.empAId}`, { metodo: 'PATCH', token: ctx.empA, cuerpo: { rol: 'admin' } })).estado, 403);
});

test('fichaje: inicio, pausa, reanudar y fin', async () => {
  let r = await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'inicio' } });
  assert.equal(r.estado, 200, JSON.stringify(r.datos));
  assert.equal(r.datos.jornadas.length, 1);
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'inicio' } })).estado, 400, 'no dos jornadas abiertas');
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'reanudar' } })).estado, 400, 'no reanudar sin pausa');
  r = await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'pausa' } });
  assert.equal(r.datos.pausas.length, 1);
  assert.equal((await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'pausa' } })).estado, 400);
  r = await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'reanudar' } });
  assert.ok(r.datos.pausas[0].fin);
  r = await llamar('/fichaje', { metodo: 'POST', token: ctx.empA, cuerpo: { accion: 'fin' } });
  assert.ok(r.datos.jornadas[0].fin);
  ctx.jornadaId = r.datos.jornadas[0].id;
});

test('fichaje sin conexión: acepta hora pasada (<72 h) y la marca', async () => {
  const momento = new Date(Date.now() - 2 * 3600_000).toISOString();
  const r = await llamar('/fichaje', { metodo: 'POST', token: ctx.adminA, cuerpo: { accion: 'inicio', momento } });
  assert.equal(r.estado, 200);
  assert.equal(r.datos.jornadas.at(-1).origen, 'sin_conexion');
  const futuro = await llamar('/fichaje', { metodo: 'POST', token: ctx.adminA, cuerpo: { accion: 'fin', momento: new Date(Date.now() + 3600_000).toISOString() } });
  assert.equal(futuro.estado, 400, 'no se puede fichar en el futuro');
  await llamar('/fichaje', { metodo: 'POST', token: ctx.adminA, cuerpo: { accion: 'fin' } });
});

test('historial: el empleado solo ve lo suyo; el admin ve todo', async () => {
  const propio = await llamar(`/jornadas?${rango()}`, { token: ctx.empA });
  assert.equal(propio.estado, 200);
  assert.ok(propio.datos.jornadas.every((j: any) => j.usuario_id === ctx.empAId));
  assert.equal((await llamar(`/jornadas?${rango()}&usuario_id=todos`, { token: ctx.empA })).estado, 404, 'si no es tuyo: 404');
  const todas = await llamar(`/jornadas?${rango()}&usuario_id=todos`, { token: ctx.adminA });
  assert.equal(new Set(todas.datos.jornadas.map((j: any) => j.usuario_id)).size, 2);
});

test('la corrección del admin queda auditada', async () => {
  const j = (await llamar(`/jornadas?${rango(1)}&usuario_id=${ctx.empAId}`, { token: ctx.adminA })).datos.jornadas[0];
  const inicio = new Date(new Date(j.inicio).getTime() - 3600_000).toISOString();
  const r = await llamar(`/jornadas/${j.id}`, { metodo: 'PATCH', token: ctx.adminA, cuerpo: { inicio, nota: 'Olvidó fichar' } });
  assert.equal(r.estado, 200, JSON.stringify(r.datos));
  assert.equal(r.datos.origen, 'manual');
  const auditoria = await llamar('/auditoria', { token: ctx.adminA });
  const entrada = auditoria.datos.find((a: any) => a.fila_id === j.id && a.accion === 'UPDATE' && a.datos_despues.nota === 'Olvidó fichar');
  assert.ok(entrada, 'existe entrada de auditoría');
  assert.equal(entrada.cambiado_por, ctx.adminAId);
  const manual = await llamar('/jornadas', { metodo: 'POST', token: ctx.adminA, cuerpo: { usuario_id: ctx.empAId, inicio: '2026-12-01T08:00:00Z', fin: '2026-12-01T16:00:00Z', minutos_pausa: 30, nota: 'Alta manual' } });
  assert.equal(manual.estado, 201, JSON.stringify(manual.datos));
});

test('ausencias: solicitud del empleado y aprobación del admin', async () => {
  const r = await llamar('/ausencias', { metodo: 'POST', token: ctx.empA, cuerpo: { tipo: 'vacaciones', fecha_desde: '2026-08-03', fecha_hasta: '2026-08-14', estado: 'aprobada' } });
  assert.equal(r.estado, 201);
  assert.equal(r.datos.estado, 'pendiente', 'el empleado no puede autoaprobarse');
  assert.equal((await llamar(`/ausencias/${r.datos.id}`, { metodo: 'PATCH', token: ctx.empA, cuerpo: { estado: 'aprobada' } })).estado, 403);
  const ok = await llamar(`/ausencias/${r.datos.id}`, { metodo: 'PATCH', token: ctx.adminA, cuerpo: { estado: 'aprobada' } });
  assert.equal(ok.datos.estado, 'aprobada');
  assert.equal(ok.datos.revisado_por, ctx.adminAId);
  assert.equal((await llamar(`/ausencias/${r.datos.id}`, { metodo: 'DELETE', token: ctx.empA })).estado, 403, 'ya aprobada');
  ctx.ausenciaId = r.datos.id;
});

test('nóminas y documentos', async () => {
  const pdf = new Blob([Buffer.from('%PDF-1.4\n%prueba\n')], { type: 'application/pdf' });
  const f = new FormData();
  f.append('usuario_id', ctx.empAId); f.append('mes', '2026-11'); f.append('bruto', '2100,50'); f.append('neto', '1700'); f.append('archivo', pdf, 'nomina.pdf');
  const subida = await llamar('/nominas', { metodo: 'POST', token: ctx.adminA, formulario: f });
  assert.equal(subida.estado, 201, JSON.stringify(subida.datos));
  assert.equal(subida.datos.bruto, 2100.5);
  assert.equal((await llamar('/nominas', { token: ctx.empA })).datos.length, 1);
  const archivo = await llamar(`/nominas/${subida.datos.id}/archivo`, { token: ctx.empA });
  assert.equal(archivo.estado, 200);
  assert.match(Buffer.from(archivo.datos).toString(), /PDF/);
  assert.ok((await llamar('/nominas', { token: ctx.empA })).datos[0].visto_en, 'marcada como vista');
  const mala = new FormData(); mala.append('usuario_id', ctx.empAId); mala.append('mes', '2026-11'); mala.append('archivo', new Blob(['x'], { type: 'text/html' }), 'x.html');
  assert.equal((await llamar('/nominas', { metodo: 'POST', token: ctx.adminA, formulario: mala })).estado, 400, 'solo PDF o imagen');

  const d = new FormData(); d.append('titulo', 'Justificante médico'); d.append('categoria', 'Justificante'); d.append('archivo', pdf, 'justificante.pdf');
  const doc = await llamar('/documentos', { metodo: 'POST', token: ctx.empA, formulario: d });
  assert.equal(doc.estado, 201, JSON.stringify(doc.datos));
  assert.equal(doc.datos.usuario_id, ctx.empAId);
  ctx.documentoId = doc.datos.id; ctx.nominaId = subida.datos.id;
});

test('aislamiento entre empresas', async () => {
  const r = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email: `admin.b.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Bruno', nombreEmpresa: 'Empresa B' } });
  assert.equal(r.estado, 201);
  await activar2fa(r.datos.token);
  const adminB = r.datos.token;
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
  const r = await llamar(`/usuarios/${ctx.empAId}`, { metodo: 'PATCH', token: ctx.adminA, cuerpo: { activo: false } });
  assert.equal(r.estado, 200);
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
  const bd = app.get(Bd);
  const u = await bd.una('select hash_contrasena from usuarios where email = $1', [`admin.a.${unico}@prueba.es`]);
  assert.ok(u.hash_contrasena.startsWith('$argon2id$'));
  const once = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email: `c.${unico}@prueba.es`, contrasena: '12345678901', nombreCompleto: 'Corta', nombreEmpresa: 'X1' } });
  assert.equal(once.estado, 400);
  const larga = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email: `l.${unico}@prueba.es`, contrasena: 'a'.repeat(129), nombreCompleto: 'Larga', nombreEmpresa: 'X2' } });
  assert.equal(larga.estado, 400);
});

test('un hash bcrypt antiguo sigue valiendo y se renueva a Argon2id al entrar', async () => {
  const bd = app.get(Bd);
  const email = `admin.a.${unico}@prueba.es`;
  await bd.consulta('update usuarios set hash_contrasena = $2 where email = $1', [email, await bcrypt.hash('secreto-largo-123', 4)]);
  assert.equal((await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email, contrasena: 'secreto-largo-123' } })).estado, 200);
  const u = await bd.una('select hash_contrasena from usuarios where email = $1', [email]);
  assert.ok(u.hash_contrasena.startsWith('$argon2id$'));
});

test('5 fallos bloquean la cuenta 15 min, con el mismo mensaje exista o no el email', async () => {
  const entrar = (email: string, contrasena: string) => llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email, contrasena } });
  const real = `admin.b.${unico}@prueba.es`;
  const falso = `no.existe.${unico}@prueba.es`;
  const a = await entrar(real, 'mala-contrasena-1');
  const b = await entrar(falso, 'mala-contrasena-1');
  assert.equal(a.estado, 401); assert.equal(b.estado, 401);
  assert.equal(a.datos.message, b.datos.message);
  for (let i = 0; i < 4; i++) { await entrar(real, 'mala-contrasena-1'); await entrar(falso, 'mala-contrasena-1'); }
  // Ya bloqueados: ni con la contraseña buena entra
  const bloqueado = await entrar(real, 'secreto-largo-123');
  const bloqueadoFalso = await entrar(falso, 'secreto-largo-123');
  assert.equal(bloqueado.estado, 429); assert.equal(bloqueadoFalso.estado, 429);
  assert.equal(bloqueado.datos.message, bloqueadoFalso.datos.message);
  // Pasados los 15 min se puede volver a entrar
  await app.get(Bd).consulta(`update intentos_acceso set bloqueado_hasta = now() - interval '1 second' where clave = $1`, [`email:${real}`]);
  assert.equal((await entrar(real, 'secreto-largo-123')).estado, 200);
});

test('salud responde sin sesión', async () => {
  const r = await llamar('/salud');
  assert.equal(r.estado, 200);
  assert.equal(r.datos.ok, true);
});

// ───────── Seguridad (nivel alta) ─────────

test('un administrador sin autenticador no puede usar nada hasta configurarlo', async () => {
  const email = `sin2fa.${unico}@prueba.es`;
  const r = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'crear', email, contrasena: 'secreto-largo-123', nombreCompleto: 'Sin Dos', nombreEmpresa: 'Empresa S' } });
  assert.equal(r.datos.fase, 'configurar_2fa');
  assert.equal((await llamar(`/jornadas?${rango()}`, { token: r.datos.token })).estado, 403);
  assert.equal((await llamar('/usuarios', { token: r.datos.token })).estado, 403);
  const yo = await llamar('/yo', { token: r.datos.token });
  assert.equal(yo.estado, 200);
  assert.equal(yo.datos.fase, 'configurar_2fa');
  assert.equal(yo.datos.empresa, undefined, 'no se da información de la empresa hasta tener sesión completa');
  // Código erróneo: no se activa
  await llamar('/2fa/preparar', { metodo: 'POST', token: r.datos.token });
  assert.equal((await llamar('/2fa/activar', { metodo: 'POST', token: r.datos.token, cuerpo: { codigo: '000000' } })).estado, 400);
  // Un administrador no puede desactivar su autenticador
  const a = await nuevaEmpresa('desact');
  assert.equal((await llamar('/2fa/desactivar', { metodo: 'POST', token: a.token, cuerpo: { contrasena: 'secreto-largo-123', codigo: generar(a.secreto) } })).estado, 403);
});

test('entrar con autenticador: código, código de recuperación de un solo uso y reutilización', async () => {
  const a = await nuevaEmpresa('dosfa');
  assert.equal(a.codigos.length, 10);
  const entrar = () => llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: a.email, contrasena: 'secreto-largo-123' } });
  let s = await entrar();
  assert.equal(s.datos.fase, 'pendiente_2fa');
  assert.equal((await llamar('/usuarios', { token: s.datos.token })).estado, 403, 'sin código no se entra');
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: s.datos.token, cuerpo: { codigo: '123456' } })).estado, 400);
  const bueno = await codigoNuevo(a.secreto, a.email);
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: s.datos.token, cuerpo: { codigo: bueno } })).estado, 200);
  assert.equal((await llamar('/usuarios', { token: s.datos.token })).estado, 200);
  // El mismo código no se puede usar dos veces
  s = await entrar();
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: s.datos.token, cuerpo: { codigo: bueno } })).estado, 400, 'código reutilizado');
  // Código de recuperación: vale una vez
  const rec = a.codigos[0];
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: s.datos.token, cuerpo: { codigoRecuperacion: rec } })).estado, 200);
  s = await entrar();
  assert.equal((await llamar('/2fa/verificar', { metodo: 'POST', token: s.datos.token, cuerpo: { codigoRecuperacion: rec } })).estado, 400, 'recuperación gastada');
  // 5 fallos bloquean la verificación
  for (let i = 0; i < 5; i++) await llamar('/2fa/verificar', { metodo: 'POST', token: s.datos.token, cuerpo: { codigo: '111111' } });
  const bloqueado = await llamar('/2fa/verificar', { metodo: 'POST', token: s.datos.token, cuerpo: { codigoRecuperacion: a.codigos[1] } });
  assert.equal(bloqueado.estado, 429);
});

test('dispositivo de confianza: no vuelve a pedir el código durante 90 días', async () => {
  const a = await nuevaEmpresa('confianza');
  const entrar = (extra: object = {}) => llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: a.email, contrasena: 'secreto-largo-123', ...extra } });
  const s = await entrar();
  const v = await llamar('/2fa/verificar', { metodo: 'POST', token: s.datos.token, cuerpo: { codigo: await codigoNuevo(a.secreto, a.email), confiar: true } });
  assert.equal(v.estado, 200);
  assert.ok(v.datos.dispositivo);
  assert.equal((await entrar({ dispositivo: v.datos.dispositivo })).datos.fase, 'completa');
  assert.equal((await entrar({ dispositivo: 'otro-dispositivo-falso' })).datos.fase, 'pendiente_2fa');
  // Si el administrador de la empresa le quita el autenticador, la sesión se cierra y tendrá que configurarlo otra vez
  const emp = await nuevoEmpleado(a.token, 'confianza-emp');
  const empId = (await llamar('/yo', { token: emp.token })).datos.usuario.id;
  assert.equal((await llamar(`/usuarios/${empId}`, { metodo: 'PATCH', token: a.token, cuerpo: { restablecer_2fa: true } })).estado, 200);
  assert.equal((await llamar('/yo', { token: emp.token })).estado, 401);
});

test('web: cookie HttpOnly, sin token en el cuerpo y protección CSRF', async () => {
  const a = await nuevaEmpresa('web');
  const emp = await nuevoEmpleado(a.token, 'web-emp');
  const r = await llamar('/acceso/entrar', { web: true, metodo: 'POST', cuerpo: { email: emp.email, contrasena: 'secreto-largo-123' } });
  assert.equal(r.estado, 200);
  assert.equal(r.datos.token, undefined, 'el token no viaja en el cuerpo en la web');
  const sesion = r.cookies.find((c) => c.startsWith('jornix_sesion='))!;
  const csrfCookie = r.cookies.find((c) => c.startsWith('jornix_csrf='))!;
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
  const a = await nuevaEmpresa('sesiones');
  const emp = await nuevoEmpleado(a.token, 'sesiones-emp');
  const otra = (await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: emp.email, contrasena: 'secreto-largo-123' } })).datos.token;
  const lista = await llamar('/sesiones', { token: emp.token });
  assert.equal(lista.datos.length, 2);
  assert.equal(lista.datos.filter((x: any) => x.actual).length, 1);
  const ajena = (await llamar('/sesiones', { token: a.token })).datos[0].id;
  assert.equal((await llamar(`/sesiones/${ajena}`, { metodo: 'DELETE', token: emp.token })).estado, 404);
  assert.equal((await llamar('/sesiones', { metodo: 'DELETE', token: emp.token })).estado, 200);
  assert.equal((await llamar('/yo', { token: otra })).estado, 401, 'la otra sesión se cerró');
  assert.equal((await llamar('/yo', { token: emp.token })).estado, 200, 'esta sigue abierta');
  // Caducidad por inactividad (24 h)
  await app.get(Bd).consulta(`update sesiones set ultimo_uso = now() - interval '25 hours' where usuario_id = (select id from usuarios where email = $1)`, [emp.email]);
  assert.equal((await llamar('/yo', { token: emp.token })).estado, 401);
});

test('recuperar contraseña: enlace de un solo uso y de 1 h, cierra todas las sesiones', async () => {
  const a = await nuevaEmpresa('olvido');
  const bd = app.get(Bd); const bandeja = app.get(Correos).bandeja;
  bandeja.length = 0;
  const conocido = await llamar('/acceso/olvido', { metodo: 'POST', cuerpo: { email: a.email } });
  const desconocido = await llamar('/acceso/olvido', { metodo: 'POST', cuerpo: { email: `nadie.${unico}@prueba.es` } });
  assert.equal(conocido.estado, 200); assert.equal(desconocido.estado, 200);
  assert.deepEqual(conocido.datos, desconocido.datos, 'misma respuesta exista o no el email');
  assert.equal(bandeja.length, 1, 'solo se envía correo si el email existe');
  const token = bandeja[0].texto.match(/restablecer=([\w-]+)/)![1];
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token, contrasenaNueva: 'corta' } })).estado, 400);
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token: 'inventado', contrasenaNueva: 'otra-contrasena-larga' } })).estado, 400);
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token, contrasenaNueva: 'otra-contrasena-larga' } })).estado, 200);
  assert.equal((await llamar('/yo', { token: a.token })).estado, 401, 'las sesiones abiertas se cierran');
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token, contrasenaNueva: 'otra-contrasena-larga' } })).estado, 400, 'un solo uso');
  assert.equal((await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: a.email, contrasena: 'secreto-largo-123' } })).estado, 401);
  assert.equal((await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: a.email, contrasena: 'otra-contrasena-larga' } })).estado, 200);
  // Caducidad a la hora
  await llamar('/acceso/olvido', { metodo: 'POST', cuerpo: { email: a.email } });
  const t2 = bandeja.at(-1)!.texto.match(/restablecer=([\w-]+)/)![1];
  await bd.consulta(`update restablecimientos set caduca_en = now() - interval '1 minute'`);
  assert.equal((await llamar('/acceso/restablecer', { metodo: 'POST', cuerpo: { token: t2, contrasenaNueva: 'otra-contrasena-larga' } })).estado, 400, 'enlace caducado');
});

test('contraseña antigua de menos de 12 caracteres: obliga a cambiarla', async () => {
  const a = await nuevaEmpresa('corta');
  const emp = await nuevoEmpleado(a.token, 'corta-emp');
  await app.get(Bd).consulta('update usuarios set hash_contrasena = $2 where email = $1', [emp.email, await bcrypt.hash('corta1234', 4)]);
  const r = await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: emp.email, contrasena: 'corta1234' } });
  assert.equal(r.estado, 200);
  assert.equal(r.datos.debeCambiarContrasena, true);
  assert.equal((await llamar('/fichaje/hoy', { token: r.datos.token })).estado, 403, 'no puede usar nada hasta cambiarla');
  const yo = await llamar('/yo', { token: r.datos.token });
  assert.equal(yo.datos.debeCambiarContrasena, true);
  assert.equal((await llamar('/yo', { metodo: 'PATCH', token: r.datos.token, cuerpo: { contrasenaActual: 'corta1234', contrasenaNueva: 'otra-corta' } })).estado, 400);
  assert.equal((await llamar('/yo', { metodo: 'PATCH', token: r.datos.token, cuerpo: { contrasenaActual: 'corta1234', contrasenaNueva: 'contrasena-nueva-larga' } })).estado, 200);
  assert.equal((await llamar('/fichaje/hoy', { token: r.datos.token })).estado, 200);
});

test('invitaciones: 72 horas, ligadas a un email si se indica, y se pueden anular', async () => {
  const a = await nuevaEmpresa('invita');
  const b = await nuevaEmpresa('invitab');
  const bandeja = app.get(Correos).bandeja; bandeja.length = 0;
  const destino = `invitado.${unico}@prueba.es`;
  const inv = await llamar('/invitaciones', { metodo: 'POST', token: a.token, cuerpo: { rol: 'empleado', email: destino } });
  assert.equal(inv.estado, 201, JSON.stringify(inv.datos));
  const horas = (new Date(inv.datos.caduca_en).getTime() - Date.now()) / 3600_000;
  assert.ok(horas > 71 && horas <= 72, `caduca en ${horas} h`);
  assert.equal(inv.datos.codigo.length, 16);
  assert.equal(bandeja.length, 1);
  assert.ok(bandeja[0].texto.includes(`/?codigo=${inv.datos.codigo}`));
  const otroEmail = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', codigo: inv.datos.codigo, email: `otro.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'Otro' } });
  assert.equal(otroEmail.estado, 400, 'la invitación es para otro email');
  assert.equal((await llamar(`/invitaciones/${inv.datos.codigo}`, { metodo: 'DELETE', token: b.token })).estado, 404, 'no se puede anular la de otra empresa');
  // Caducada
  await app.get(Bd).consulta(`update invitaciones set caduca_en = now() - interval '1 minute' where codigo = $1`, [inv.datos.codigo]);
  const tarde = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', codigo: inv.datos.codigo, email: destino, contrasena: 'secreto-largo-123', nombreCompleto: 'Tarde' } });
  assert.equal(tarde.estado, 400);
  // Anulada
  const inv2 = await llamar('/invitaciones', { metodo: 'POST', token: a.token, cuerpo: {} });
  assert.equal((await llamar(`/invitaciones/${inv2.datos.codigo}`, { metodo: 'DELETE', token: a.token })).estado, 200);
  const anulada = await llamar('/acceso/registro', { metodo: 'POST', cuerpo: { modo: 'unirse', codigo: inv2.datos.codigo, email: `x.${unico}@prueba.es`, contrasena: 'secreto-largo-123', nombreCompleto: 'X' } });
  assert.equal(anulada.estado, 400);
});

test('cifrado AES-256-GCM con rotación de claves', () => {
  const k1 = Buffer.alloc(32, 1).toString('base64'), k2 = Buffer.alloc(32, 2).toString('base64');
  const anterior = process.env.CLAVES_CIFRADO;
  try {
    process.env.CLAVES_CIFRADO = `1:${k1}`;
    const viejo = new Cifrado().cifrar('secreto');
    assert.ok(viejo.startsWith('v1.1.'));
    process.env.CLAVES_CIFRADO = `1:${k1},2:${k2}`;
    const c = new Cifrado();
    assert.equal(c.descifrarTexto(viejo), 'secreto', 'la clave antigua sigue sirviendo para descifrar');
    assert.equal(c.esVigente(viejo), false);
    const nuevo = c.cifrar('secreto');
    assert.ok(nuevo.startsWith('v1.2.') && c.esVigente(nuevo));
    assert.notEqual(c.cifrar('secreto'), nuevo, 'cada cifrado usa un IV distinto');
    const manipulado = nuevo.slice(0, -2) + (nuevo.endsWith('A') ? 'B' : 'A') + nuevo.slice(-1);
    assert.throws(() => c.descifrar(manipulado), 'un dato alterado no se descifra');
    process.env.CLAVES_CIFRADO = `1:${k1},2:corta`;
    assert.throws(() => new Cifrado());
  } finally {
    if (anterior === undefined) delete process.env.CLAVES_CIFRADO; else process.env.CLAVES_CIFRADO = anterior;
  }
});
