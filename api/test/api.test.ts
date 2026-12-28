// Pruebas de extremo a extremo contra una base de datos PostgreSQL real.
// Uso: DATABASE_URL=... JWT_SECRET=... NODE_ENV=test npm test
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { crearApp } from '../src/main.js';
import { Bd } from '../src/bd.service.js';

let app: INestApplication;
let base = '';
const unico = Date.now().toString(36);

async function llamar(ruta: string, op: { metodo?: string; token?: string; cuerpo?: unknown; formulario?: FormData } = {}) {
  const cabeceras: Record<string, string> = {};
  if (op.token) cabeceras.Authorization = `Bearer ${op.token}`;
  let cuerpo: any;
  if (op.formulario) cuerpo = op.formulario;
  else if (op.cuerpo !== undefined) { cabeceras['Content-Type'] = 'application/json'; cuerpo = JSON.stringify(op.cuerpo); }
  const res = await fetch(base + '/api' + ruta, { method: op.metodo ?? 'GET', headers: cabeceras, body: cuerpo });
  const tipo = res.headers.get('content-type') ?? '';
  const datos = tipo.includes('json') ? await res.json() : await res.arrayBuffer();
  return { estado: res.status, datos: datos as any };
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
  ctx.adminA = r.datos.token;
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
  assert.equal((await llamar('/acceso/entrar', { metodo: 'POST', cuerpo: { email: `Admin.A.${unico}@prueba.es`, contrasena: 'secreto-largo-123' } })).estado, 200);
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
