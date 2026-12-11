// Pruebas de extremo a extremo contra una base de datos PostgreSQL real.
// Uso: DATABASE_URL=... JWT_SECRET=... NODE_ENV=test npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/main.js';

let app: INestApplication;
let base = '';
const uniq = Date.now().toString(36);

async function call(path: string, opts: { method?: string; token?: string; body?: unknown; form?: FormData } = {}) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: any;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }
  const res = await fetch(base + '/api' + path, { method: opts.method ?? 'GET', headers, body });
  const ct = res.headers.get('content-type') ?? '';
  const data = ct.includes('json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data: data as any, headers: res.headers };
}

const ctx: Record<string, any> = {};

before(async () => {
  app = await createApp();
  await app.listen(0);
  base = await app.getUrl();
  base = base.replace('[::1]', 'localhost');
});
after(async () => { await app.close(); });

test('alta de empresa A con admin', async () => {
  const r = await call('/auth/register', { method: 'POST', body: { mode: 'create', email: `admin.a.${uniq}@test.es`, password: 'secreto123', fullName: 'Ana Admin', dni: '1A', companyName: 'Empresa A', cif: 'B1' } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  ctx.adminA = r.data.token;
  const me = await call('/me', { token: ctx.adminA });
  assert.equal(me.data.user.role, 'admin');
  assert.equal(me.data.company.name, 'Empresa A');
  ctx.adminAId = me.data.user.id;
});

test('email duplicado y contraseña corta se rechazan', async () => {
  const dup = await call('/auth/register', { method: 'POST', body: { mode: 'create', email: `ADMIN.a.${uniq}@test.es`, password: 'secreto123', fullName: 'Xavi', companyName: 'Otra' } });
  assert.equal(dup.status, 409);
  const short = await call('/auth/register', { method: 'POST', body: { mode: 'create', email: `x.${uniq}@test.es`, password: '123', fullName: 'X', companyName: 'Otra' } });
  assert.equal(short.status, 400);
});

test('invitación y alta de empleado', async () => {
  const inv = await call('/invitations', { method: 'POST', token: ctx.adminA, body: { role: 'employee' } });
  assert.equal(inv.status, 201);
  const r = await call('/auth/register', { method: 'POST', body: { mode: 'join', code: inv.data.code.toLowerCase(), email: `emp.a.${uniq}@test.es`, password: 'secreto123', fullName: 'Eva Empleada' } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  ctx.empA = r.data.token;
  ctx.empAId = (await call('/me', { token: ctx.empA })).data.user.id;
  const reuse = await call('/auth/register', { method: 'POST', body: { mode: 'join', code: inv.data.code, email: `otro.${uniq}@test.es`, password: 'secreto123', fullName: 'Otro' } });
  assert.equal(reuse.status, 400, 'el código es de un solo uso');
});

test('el empleado no puede usar rutas de admin', async () => {
  assert.equal((await call('/invitations', { method: 'POST', token: ctx.empA, body: {} })).status, 403);
  assert.equal((await call('/company', { method: 'PATCH', token: ctx.empA, body: { name: 'Hack' } })).status, 403);
  assert.equal((await call(`/users/${ctx.empAId}`, { method: 'PATCH', token: ctx.empA, body: { role: 'admin' } })).status, 403);
});

test('fichaje: inicio, pausa, reanudar, fin', async () => {
  let r = await call('/clock', { method: 'POST', token: ctx.empA, body: { action: 'start' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.days.length, 1);
  assert.equal((await call('/clock', { method: 'POST', token: ctx.empA, body: { action: 'start' } })).status, 400, 'no dos jornadas abiertas');
  assert.equal((await call('/clock', { method: 'POST', token: ctx.empA, body: { action: 'resume' } })).status, 400, 'no reanudar sin pausa');
  r = await call('/clock', { method: 'POST', token: ctx.empA, body: { action: 'pause' } });
  assert.equal(r.data.pauses.length, 1);
  assert.equal((await call('/clock', { method: 'POST', token: ctx.empA, body: { action: 'pause' } })).status, 400);
  r = await call('/clock', { method: 'POST', token: ctx.empA, body: { action: 'resume' } });
  assert.ok(r.data.pauses[0].ended_at);
  r = await call('/clock', { method: 'POST', token: ctx.empA, body: { action: 'end' } });
  assert.ok(r.data.days[0].ended_at);
  ctx.wdId = r.data.days[0].id;
});

test('fichaje sin conexión: acepta hora pasada (<72h) y la marca', async () => {
  const at = new Date(Date.now() - 2 * 3600_000).toISOString();
  const r = await call('/clock', { method: 'POST', token: ctx.adminA, body: { action: 'start', at } });
  assert.equal(r.status, 200);
  assert.equal(r.data.days.at(-1).source, 'offline');
  const fut = await call('/clock', { method: 'POST', token: ctx.adminA, body: { action: 'end', at: new Date(Date.now() + 3600_000).toISOString() } });
  assert.equal(fut.status, 400, 'no se puede fichar en el futuro');
  await call('/clock', { method: 'POST', token: ctx.adminA, body: { action: 'end' } });
});

test('historial: el empleado solo ve lo suyo; el admin ve todo', async () => {
  const from = new Date(Date.now() - 86400_000 * 3).toISOString(), to = new Date(Date.now() + 86400_000).toISOString();
  const own = await call(`/workdays?from=${from}&to=${to}`, { token: ctx.empA });
  assert.equal(own.status, 200);
  assert.ok(own.data.days.every((d: any) => d.user_id === ctx.empAId));
  assert.equal((await call(`/workdays?from=${from}&to=${to}&user_id=all`, { token: ctx.empA })).status, 403);
  const all = await call(`/workdays?from=${from}&to=${to}&user_id=all`, { token: ctx.adminA });
  assert.equal(new Set(all.data.days.map((d: any) => d.user_id)).size, 2);
});

test('corrección del admin queda auditada', async () => {
  const wd = (await call(`/workdays?from=${new Date(Date.now() - 86400_000).toISOString()}&to=${new Date(Date.now() + 86400_000).toISOString()}&user_id=${ctx.empAId}`, { token: ctx.adminA })).data.days[0];
  const start = new Date(new Date(wd.started_at).getTime() - 3600_000).toISOString();
  const r = await call(`/workdays/${wd.id}`, { method: 'PATCH', token: ctx.adminA, body: { started_at: start, note: 'Olvidó fichar' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.source, 'manual');
  const audit = await call('/audit', { token: ctx.adminA });
  const entry = audit.data.find((a: any) => a.row_id === wd.id && a.action === 'UPDATE' && a.new_data.note === 'Olvidó fichar');
  assert.ok(entry, 'existe entrada de auditoría');
  assert.equal(entry.changed_by, ctx.adminAId);
  const manual = await call('/workdays', { method: 'POST', token: ctx.adminA, body: { user_id: ctx.empAId, started_at: '2026-12-01T08:00:00Z', ended_at: '2026-12-01T16:00:00Z', pause_minutes: 30, note: 'Alta manual' } });
  assert.equal(manual.status, 201, JSON.stringify(manual.data));
});

test('ausencias: solicitud del empleado y aprobación del admin', async () => {
  const r = await call('/leaves', { method: 'POST', token: ctx.empA, body: { type: 'vacaciones', date_from: '2026-08-03', date_to: '2026-08-14', status: 'aprobada' } });
  assert.equal(r.status, 201);
  assert.equal(r.data.status, 'pendiente', 'el empleado no puede autoaprobarse');
  assert.equal((await call(`/leaves/${r.data.id}`, { method: 'PATCH', token: ctx.empA, body: { status: 'aprobada' } })).status, 403);
  const ok = await call(`/leaves/${r.data.id}`, { method: 'PATCH', token: ctx.adminA, body: { status: 'aprobada' } });
  assert.equal(ok.data.status, 'aprobada');
  assert.equal(ok.data.reviewed_by, ctx.adminAId);
  assert.equal((await call(`/leaves/${r.data.id}`, { method: 'DELETE', token: ctx.empA })).status, 403, 'ya aprobada');
  ctx.leaveId = r.data.id;
});

test('nóminas y documentos', async () => {
  const pdf = new Blob([Buffer.from('%PDF-1.4\n%prueba\n')], { type: 'application/pdf' });
  const f = new FormData();
  f.append('user_id', ctx.empAId); f.append('month', '2026-11'); f.append('gross', '2100,50'); f.append('net', '1700'); f.append('file', pdf, 'nomina.pdf');
  const up = await call('/payslips', { method: 'POST', token: ctx.adminA, form: f });
  assert.equal(up.status, 201, JSON.stringify(up.data));
  assert.equal(up.data.gross, 2100.5);
  const list = await call('/payslips', { token: ctx.empA });
  assert.equal(list.data.length, 1);
  const file = await call(`/payslips/${up.data.id}/file`, { token: ctx.empA });
  assert.equal(file.status, 200);
  assert.match(Buffer.from(file.data).toString(), /PDF/);
  assert.ok((await call('/payslips', { token: ctx.empA })).data[0].viewed_at, 'marcada como vista');
  const bad = new FormData(); bad.append('user_id', ctx.empAId); bad.append('month', '2026-11'); bad.append('file', new Blob(['x'], { type: 'text/html' }), 'x.html');
  assert.equal((await call('/payslips', { method: 'POST', token: ctx.adminA, form: bad })).status, 400, 'solo PDF/imagen');

  const d = new FormData(); d.append('title', 'Justificante médico'); d.append('category', 'Justificante'); d.append('file', pdf, 'just.pdf');
  const doc = await call('/documents', { method: 'POST', token: ctx.empA, form: d });
  assert.equal(doc.status, 201, JSON.stringify(doc.data));
  assert.equal(doc.data.user_id, ctx.empAId);
  ctx.docId = doc.data.id; ctx.payslipId = up.data.id;
});

test('aislamiento entre empresas', async () => {
  const r = await call('/auth/register', { method: 'POST', body: { mode: 'create', email: `admin.b.${uniq}@test.es`, password: 'secreto123', fullName: 'Bruno', companyName: 'Empresa B' } });
  const adminB = r.data.token;
  const from = '2020-01-01T00:00:00Z', to = '2030-01-01T00:00:00Z';
  assert.equal((await call(`/workdays?from=${from}&to=${to}&user_id=all`, { token: adminB })).data.days.length, 0);
  assert.equal((await call(`/workdays?from=${from}&to=${to}&user_id=${ctx.empAId}`, { token: adminB })).data.days.length, 0);
  assert.equal((await call('/users', { token: adminB })).data.length, 1);
  assert.equal((await call('/payslips', { token: adminB })).data.length, 0);
  assert.equal((await call(`/payslips/${ctx.payslipId}/file`, { token: adminB })).status, 404);
  assert.equal((await call(`/documents/${ctx.docId}/file`, { token: adminB })).status, 404);
  assert.equal((await call(`/users/${ctx.empAId}`, { method: 'PATCH', token: adminB, body: { active: false } })).status, 404);
  assert.equal((await call(`/leaves/${ctx.leaveId}`, { method: 'PATCH', token: adminB, body: { status: 'rechazada' } })).status, 404);
  assert.equal((await call(`/workdays/${ctx.wdId}`, { method: 'DELETE', token: adminB })).status, 404);
});

test('desactivar empleado invalida su sesión', async () => {
  const r = await call(`/users/${ctx.empAId}`, { method: 'PATCH', token: ctx.adminA, body: { active: false } });
  assert.equal(r.status, 200);
  assert.equal((await call('/me', { token: ctx.empA })).status, 401);
  const login = await call('/auth/login', { method: 'POST', body: { email: `emp.a.${uniq}@test.es`, password: 'secreto123' } });
  assert.equal(login.status, 401);
});

test('login con contraseña errónea', async () => {
  const r = await call('/auth/login', { method: 'POST', body: { email: `admin.a.${uniq}@test.es`, password: 'mala' } });
  assert.equal(r.status, 401);
  const ok = await call('/auth/login', { method: 'POST', body: { email: `Admin.A.${uniq}@test.es`, password: 'secreto123' } });
  assert.equal(ok.status, 200);
});
