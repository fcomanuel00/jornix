/* Jornix — cliente web/PWA/Capacitor (sin bundler). Habla con la API NestJS. */
'use strict';

const cfg = window.APP_CONFIG || {};
const API = (cfg.API_URL || '/api').replace(/\/$/, '');
const TKEY = 'jx_token';

class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

/** Llama a la API de Jornix. body puede ser objeto (JSON) o FormData. */
async function api(path, { method = 'GET', body, query, raw } = {}) {
  const url = new URL(API + path, location.href);
  if (query) Object.entries(query).forEach(([k, v]) => v != null && url.searchParams.set(k, v));
  const headers = {};
  const token = localStorage.getItem(TKEY);
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body && !(body instanceof FormData)) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
  let res;
  try { res = await fetch(url, { method, headers, body }); }
  catch { throw new ApiError('Failed to fetch', 0); }
  if (res.status === 401 && token && !path.startsWith('/auth/')) { logout(true); throw new ApiError('Tu sesión ha caducado', 401); }
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = Array.isArray(j.message) ? j.message[0] : j.message || msg; } catch {}
    throw new ApiError(msg, res.status);
  }
  if (raw) return res;
  return res.status === 204 ? null : res.json();
}

// ───────── Utilidades ─────────
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const DAY = 86400000;
// Plugins nativos de Capacitor (solo en la app Android)
const capPlugin = (n) => window.Capacitor?.Plugins?.[n] || window.Capacitor.registerPlugin(n);
const LEAVE_TYPES = { vacaciones: 'Vacaciones', asuntos: 'Asuntos propios', baja: 'Baja médica', permiso: 'Permiso retribuido', festivo: 'Festivo' };
const DOC_CATS = ['Contrato', 'Certificado', 'Justificante', 'Formación', 'Política interna', 'Otros'];

const fmtHM = (ms) => { const m = Math.round(Math.max(0, ms) / 60000); return `${Math.floor(m / 60)}h ${pad(m % 60)}m`; };
const fmtHMS = (ms) => { const s = Math.floor(Math.max(0, ms) / 1000); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
const fmtSigned = (ms) => (ms < 0 ? '−' : '+') + fmtHM(Math.abs(ms));
const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '—');
const fmtDate = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d).toLocaleDateString('es-ES', o);
const fmtMoney = (n) => (n == null ? '—' : Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }));
const dayKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const startOfDay = (d) => { d = new Date(d); d.setHours(0, 0, 0, 0); return d; };
const toLocalInput = (d) => { d = new Date(d); return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
}
function errMsg(e) {
  const m = e?.message || String(e);
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sin conexión con el servidor';
  return m;
}
const isNetworkError = (e) => e?.status === 0 || /Failed to fetch|NetworkError|Load failed/i.test(e?.message || '');

// Días laborables (L-V) entre dos fechas, ambas incluidas
function workingDays(from, to) {
  let n = 0;
  for (let d = startOfDay(from); d <= startOfDay(to); d = new Date(d.getTime() + DAY)) {
    const w = d.getDay(); if (w !== 0 && w !== 6) n++;
  }
  return n;
}

// Trabajo efectivo de una jornada (ms), opcionalmente recortado a un día
function workedMs(wd, pauses, clipFrom = null, clipTo = null) {
  const now = Date.now();
  const clip = (a, b) => {
    let s = new Date(a).getTime(), e = b ? new Date(b).getTime() : now;
    if (clipFrom) s = Math.max(s, clipFrom); if (clipTo) e = Math.min(e, clipTo);
    return Math.max(0, e - s);
  };
  const total = clip(wd.started_at, wd.ended_at);
  const paused = pauses.filter((p) => p.workday_id === wd.id).reduce((a, p) => a + clip(p.started_at, p.ended_at), 0);
  return Math.max(0, total - paused);
}
const pausedMs = (wd, pauses) => pauses.filter((p) => p.workday_id === wd.id)
  .reduce((a, p) => a + ((p.ended_at ? new Date(p.ended_at) : Date.now()) - new Date(p.started_at)), 0);

// ───────── Estado ─────────
const S = {
  token: null, profile: null, company: null, members: [],
  view: 'fichar', openDay: null, pauses: [], todayDays: [],
  hist: { period: 'week', anchor: new Date(), userId: null },
  leaveYear: new Date().getFullYear(), fileKind: 'payslip',
};
const isAdmin = () => S.profile?.role === 'admin';
const memberName = (id) => S.members.find((m) => m.id === id)?.full_name || (id === S.profile?.id ? S.profile.full_name : '—');

// ───────── Diálogo genérico ─────────
function openDialog(html, onSubmit) {
  const dlg = $('#dialog'), form = $('#dialogForm');
  form.innerHTML = html;
  form.onsubmit = async (ev) => {
    const btn = ev.submitter?.value;
    if (btn === 'cancel') return;
    ev.preventDefault();
    const err = $('.error', form);
    try {
      $$('button', form).forEach((b) => (b.disabled = true));
      const keep = await onSubmit(btn, new FormData(form), form);
      if (keep !== true) dlg.close();
    } catch (e) { if (err) err.textContent = errMsg(e); else toast(errMsg(e)); }
    finally { $$('button', form).forEach((b) => (b.disabled = false)); }
  };
  dlg.showModal();
}
const dlgButtons = (extra = '') => `<p class="error"></p><div class="row gap">${extra}<span class="spacer"></span>
  <button class="btn" value="cancel" formnovalidate>Cancelar</button><button class="btn primary" value="save">Guardar</button></div>`;

// ───────── Archivos: descargar / compartir ─────────
async function saveFile(filename, blob) {
  if (isNative) {
    const Filesystem = capPlugin('Filesystem'), Share = capPlugin('Share');
    const data = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
    const res = await Filesystem.writeFile({ path: filename, data, directory: 'CACHE' });
    await Share.share({ title: filename, url: res.uri, dialogTitle: 'Guardar o enviar' });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
/** Descarga un archivo protegido de la API y lo abre (web) o lo comparte (Android). */
async function openStored(path, fallbackName) {
  const res = await api(path, { raw: true });
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') || '';
  const name = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/) || [])[1] || fallbackName || 'archivo');
  if (isNative) return saveFile(name, blob);
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank');
  if (!w) await saveFile(name, blob);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function checkUpload(file) {
  if (!file || !file.size) throw new Error('Elige un archivo');
  if (file.size > 10 * 1024 * 1024) throw new Error('Máximo 10 MB');
}

// ───────── Cola offline de fichajes ─────────
const QKEY = 'ch_clock_queue';
const queue = () => JSON.parse(localStorage.getItem(QKEY) || '[]');
const setQueue = (q) => localStorage.setItem(QKEY, JSON.stringify(q));
async function flushQueue() {
  let q = queue(); if (!q.length || !navigator.onLine || !S.token) return;
  while (q.length) {
    const ev = q[0];
    try { await api('/clock', { method: 'POST', body: { action: ev.action, at: ev.at } }); }
    catch (e) { if (isNetworkError(e)) return; toast(`Fichaje sin conexión descartado: ${errMsg(e)}`, 5000); }
    q.shift(); setQueue(q);
  }
  toast('Fichajes sin conexión sincronizados');
  await loadClock(); if (S.view === 'fichar') renderFichar();
}
function updateOnline() { $('#offlineBadge').hidden = navigator.onLine; if (navigator.onLine) flushQueue(); }
window.addEventListener('online', updateOnline);
window.addEventListener('offline', updateOnline);

// ───────── Arranque y sesión ─────────
async function boot() {
  updateOnline();
  S.token = localStorage.getItem(TKEY);
  await route();
}

function setToken(t) { S.token = t; localStorage.setItem(TKEY, t); }

function logout(expired = false) {
  ['jx_token', 'ch_profile', 'ch_clock_cache'].forEach((k) => localStorage.removeItem(k));
  Object.assign(S, { token: null, profile: null, company: null, members: [], todayDays: [], pauses: [], openDay: null, view: 'fichar' });
  clearInterval(tickTimer);
  renderAuth();
  if (expired) toast('Tu sesión ha caducado. Vuelve a entrar.');
}

async function route() {
  if (!S.token) return renderAuth();
  let me;
  try { me = await api('/me'); }
  catch (e) {
    if (!isNetworkError(e)) return;
    const cached = JSON.parse(localStorage.getItem('ch_profile') || 'null');
    if (cached) { Object.assign(S, cached); return startApp(); }
    return showMain(`<div class="card center">Sin conexión. Vuelve a intentarlo cuando tengas red.</div>`);
  }
  S.profile = me.user; S.company = me.company;
  await loadMembers();
  localStorage.setItem('ch_profile', JSON.stringify({ profile: S.profile, company: S.company, members: S.members }));
  startApp();
}

async function loadMembers() {
  S.members = await api('/users').catch(() => S.members);
}

function startApp() {
  $('#companyName').textContent = S.company?.name || '';
  $('#tabbar').hidden = false;
  $$('#tabbar button').forEach((b) => (b.onclick = () => go(b.dataset.view)));
  flushQueue();
  go(S.view);
}

function showMain(html, after) {
  $('#tabbar').hidden = !S.profile;
  $('#main').innerHTML = html;
  if (after) after();
}

// ───────── Pantallas de acceso ─────────
function renderAuth(mode = 'login') {
  $('#companyName').textContent = '';
  const params = new URLSearchParams(location.search);
  if (params.get('code')) { localStorage.setItem('ch_invite', params.get('code').toUpperCase()); history.replaceState(null, '', location.pathname); mode = 'signup'; }
  const invite = localStorage.getItem('ch_invite') || '';
  showMain(`
  <div class="card auth">
    <div class="logo">⏱</div>
    <h2 class="center">${mode === 'login' ? 'Entrar en Jornix' : 'Crear cuenta'}</h2>
    ${mode === 'signup' ? `
      <div class="seg wide" id="obSeg"><button type="button" data-t="join">Tengo un código</button><button type="button" data-t="create">Crear empresa</button></div>
      <p class="muted small mt" id="obHelp"></p>` : ''}
    <form id="authForm">
      ${mode === 'signup' ? `
        <div data-only="join"><label>Código de invitación<input name="code" value="${esc(invite)}" autocapitalize="characters"></label></div>
        <div data-only="create"><label>Nombre de la empresa<input name="companyName"></label><label>CIF<input name="cif"></label></div>
        <label>Tu nombre y apellidos<input name="fullName" required autocomplete="name"></label>
        <label>DNI/NIE<input name="dni"></label>` : ''}
      <label>Email<input type="email" name="email" required autocomplete="email"></label>
      <label>Contraseña<input type="password" name="password" required minlength="${mode === 'login' ? 1 : 8}" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"></label>
      <p class="error"></p>
      <button class="btn primary full">${mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
    </form>
    <div class="center mt">
      ${mode === 'login' ? '<button class="link" data-m="signup">Crear cuenta nueva</button><br><span class="muted small">¿Olvidaste la contraseña? Pide a tu administrador que te asigne una nueva.</span>'
        : '<button class="link" data-m="login">Ya tengo cuenta</button>'}
    </div>
  </div>`, () => {
    $$('[data-m]').forEach((b) => (b.onclick = () => renderAuth(b.dataset.m)));
    let tab = invite ? 'join' : 'create';
    const sync = () => {
      $$('#obSeg button').forEach((b) => b.classList.toggle('active', b.dataset.t === tab));
      $$('[data-only]').forEach((d) => (d.hidden = d.dataset.only !== tab));
      if ($('#obHelp')) $('#obHelp').textContent = tab === 'join' ? 'Usa el código que te ha enviado tu empresa.' : 'Da de alta tu empresa; serás su administrador e invitarás a tu equipo.';
    };
    $$('#obSeg button').forEach((b) => (b.onclick = () => { tab = b.dataset.t; sync(); }));
    sync();
    $('#authForm').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(ev.target));
      const err = $('.error'), btn = $('button.primary', ev.target); btn.disabled = true; err.textContent = '';
      try {
        let r;
        if (mode === 'login') r = await api('/auth/login', { method: 'POST', body: { email: f.email, password: f.password } });
        else {
          if (tab === 'join' && !f.code) throw new Error('Escribe el código de invitación');
          if (tab === 'create' && !f.companyName) throw new Error('Escribe el nombre de la empresa');
          r = await api('/auth/register', { method: 'POST', body: {
            mode: tab, email: f.email, password: f.password, fullName: f.fullName, dni: f.dni || undefined,
            ...(tab === 'join' ? { code: f.code } : { companyName: f.companyName, cif: f.cif || undefined }) } });
          localStorage.removeItem('ch_invite');
        }
        setToken(r.token);
        await route();
      } catch (e) { err.textContent = errMsg(e); } finally { btn.disabled = false; }
    };
  });
}

// ───────── Navegación ─────────
let tickTimer = null;
function go(view) {
  S.view = view; clearInterval(tickTimer);
  $$('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  ({ fichar: viewFichar, historial: viewHistorial, ausencias: viewAusencias, archivo: viewArchivo, mas: viewMas })[view]();
  window.scrollTo(0, 0);
}

// ───────── FICHAR ─────────
async function loadClock() {
  let r;
  try { r = await api('/clock/today'); } catch (e) { if (isNetworkError(e)) return; throw e; }
  setClock(r);
}
function setClock({ days, pauses }) {
  S.todayDays = days || []; S.pauses = pauses || [];
  S.openDay = S.todayDays.find((d) => !d.ended_at) || null;
  localStorage.setItem('ch_clock_cache', JSON.stringify({ todayDays: S.todayDays, pauses: S.pauses }));
}

function clockState() {
  if (!S.openDay) return 'off';
  return S.pauses.some((p) => p.workday_id === S.openDay.id && !p.ended_at) ? 'paused' : 'working';
}

// Aplica un fichaje localmente (para el modo sin conexión)
function applyLocal(action, at) {
  if (action === 'start') { S.openDay = { id: 'local-' + at, started_at: at, ended_at: null, source: 'offline' }; S.todayDays.push(S.openDay); }
  else if (action === 'pause') S.pauses.push({ id: 'lp' + at, workday_id: S.openDay.id, started_at: at, ended_at: null });
  else if (action === 'resume') { const p = S.pauses.find((x) => x.workday_id === S.openDay.id && !x.ended_at); if (p) p.ended_at = at; }
  else if (action === 'end') { S.pauses.filter((x) => x.workday_id === S.openDay.id && !x.ended_at).forEach((p) => (p.ended_at = at)); S.openDay.ended_at = at; S.openDay = null; }
}

async function doClock(action) {
  const labels = { start: 'Jornada iniciada', pause: 'Pausa iniciada', resume: 'Jornada reanudada', end: 'Jornada finalizada' };
  if (action === 'end' && !confirm('¿Finalizar la jornada de hoy?')) return;
  const at = new Date().toISOString();
  if (!navigator.onLine) {
    setQueue([...queue(), { action, at }]); applyLocal(action, at);
    toast(`${labels[action]} (se sincronizará al tener conexión)`); return renderFichar();
  }
  try { setClock(await api('/clock', { method: 'POST', body: { action } })); }
  catch (e) {
    if (isNetworkError(e)) { setQueue([...queue(), { action, at }]); applyLocal(action, at); toast(`${labels[action]} (sin conexión)`); return renderFichar(); }
    toast(errMsg(e)); await loadClock(); return renderFichar();
  }
  if (navigator.vibrate) navigator.vibrate(40);
  toast(labels[action]); renderFichar();
}

async function viewFichar() {
  const cached = JSON.parse(localStorage.getItem('ch_clock_cache') || 'null');
  if (cached && !S.todayDays.length) { Object.assign(S, cached); S.openDay = S.todayDays.find((d) => !d.ended_at) || null; }
  renderFichar();
  await loadClock().catch((e) => toast(errMsg(e)));
  if (S.view === 'fichar') renderFichar();
}

function renderFichar() {
  const st = clockState();
  const todayStart = startOfDay(new Date()).getTime();
  const goalMs = (S.company?.daily_hours ?? 8) * 3600000;
  const pending = queue().length;
  showMain(`
  <div class="card clock-card">
    <div class="muted cap">${fmtDate(new Date())}</div>
    <div class="status ${st}">${{ off: 'Sin fichar', working: 'Trabajando', paused: 'En pausa' }[st]}</div>
    <div id="timer" class="timer">00:00:00</div>
    <div class="muted small">Trabajado hoy · objetivo ${fmtHM(goalMs)}</div>
    <div class="progress"><div id="progressBar"></div></div>
    <div class="actions">
      ${st === 'off' ? '<button class="btn big primary" data-a="start">▶ Iniciar jornada</button>' : ''}
      ${st === 'working' ? '<button class="btn big warn" data-a="pause">⏸ Pausa</button>' : ''}
      ${st === 'paused' ? '<button class="btn big primary" data-a="resume">▶ Reanudar</button>' : ''}
      ${st !== 'off' ? '<button class="btn big danger" data-a="end">⏹ Finalizar jornada</button>' : ''}
    </div>
    ${pending ? `<p class="small muted mt">⏳ ${pending} fichaje(s) pendientes de sincronizar</p>` : ''}
  </div>
  <div class="card"><h2>Registros de hoy</h2><div id="todayList"></div></div>`, () => {
    $$('[data-a]').forEach((b) => (b.onclick = () => doClock(b.dataset.a)));
    const events = [];
    S.todayDays.forEach((d) => {
      if (new Date(d.started_at).getTime() >= todayStart - DAY) events.push({ t: d.started_at, l: '▶ Inicio de jornada', o: d.source === 'offline' });
      if (d.ended_at) events.push({ t: d.ended_at, l: '⏹ Fin de jornada' });
    });
    S.pauses.forEach((p) => { events.push({ t: p.started_at, l: '⏸ Pausa' }); if (p.ended_at) events.push({ t: p.ended_at, l: '▶ Reanudación' }); });
    const list = events.filter((e) => new Date(e.t).getTime() >= todayStart).sort((a, b) => new Date(a.t) - new Date(b.t));
    $('#todayList').innerHTML = list.length
      ? list.map((e) => `<div class="item"><span>${e.l} ${e.o ? '<span class="pill offline">sin conexión</span>' : ''}</span><b>${fmtTime(e.t)}</b></div>`).join('')
      : '<div class="empty">Aún no has fichado hoy</div>';
    const tick = () => {
      const ms = S.todayDays.reduce((a, d) => a + workedMs(d, S.pauses, todayStart, todayStart + DAY), 0);
      const t = $('#timer'); if (!t) return;
      t.textContent = fmtHMS(ms);
      $('#progressBar').style.width = Math.min(100, (ms / goalMs) * 100) + '%';
    };
    tick(); clearInterval(tickTimer); tickTimer = setInterval(tick, 1000);
  });
}

// ───────── HISTORIAL ─────────
function periodRange() {
  const a = new Date(S.hist.anchor);
  if (S.hist.period === 'week') {
    const s = startOfDay(a); s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
    const e = new Date(s); e.setDate(e.getDate() + 7);
    return [s, e, `Semana del ${fmtDate(s, { day: 'numeric', month: 'short' })} al ${fmtDate(new Date(e - 1), { day: 'numeric', month: 'short', year: 'numeric' })}`];
  }
  const s = new Date(a.getFullYear(), a.getMonth(), 1), e = new Date(a.getFullYear(), a.getMonth() + 1, 1);
  return [s, e, fmtDate(s, { month: 'long', year: 'numeric' })];
}

async function fetchHistory(from, to, userId) {
  return api('/workdays', { query: { from: from.toISOString(), to: to.toISOString(), user_id: userId || 'all' } });
}

async function viewHistorial() {
  if (!S.hist.userId) S.hist.userId = S.profile.id;
  const [from, to, label] = periodRange();
  showMain(`
  <div class="card">
    ${isAdmin() ? `<label>Empleado<select id="hUser"><option value="all">Todos los empleados</option>${S.members.map((m) => `<option value="${m.id}" ${m.id === S.hist.userId ? 'selected' : ''}>${esc(m.full_name || '(sin nombre)')}</option>`).join('')}</select></label>` : ''}
    <div class="row">
      <button class="btn icon" id="prev" aria-label="Anterior">‹</button>
      <div class="seg"><button data-p="week" class="${S.hist.period === 'week' ? 'active' : ''}">Semana</button><button data-p="month" class="${S.hist.period === 'month' ? 'active' : ''}">Mes</button></div>
      <button class="btn icon" id="next" aria-label="Siguiente">›</button>
    </div>
    <div class="period-label">${label}</div>
    <div class="stats"><div><span id="sTotal">…</span><small>trabajadas</small></div><div><span id="sDays">…</span><small>días</small></div><div><span id="sBal">…</span><small>saldo</small></div></div>
    <div class="row gap">
      <button class="btn" id="csv">Exportar CSV</button>
      <button class="btn" id="pdf">Exportar PDF</button>
      ${isAdmin() ? '<button class="btn" id="add">+ Añadir jornada</button>' : ''}
    </div>
  </div>
  <div id="hList"><div class="card center muted">Cargando…</div></div>`, () => {
    if (S.hist.userId === 'all' && $('#hUser')) $('#hUser').value = 'all';
    $('#hUser')?.addEventListener('change', (e) => { S.hist.userId = e.target.value; viewHistorial(); });
    $$('[data-p]').forEach((b) => (b.onclick = () => { S.hist.period = b.dataset.p; viewHistorial(); }));
    const shift = (n) => { const a = new Date(S.hist.anchor); if (S.hist.period === 'week') a.setDate(a.getDate() + 7 * n); else a.setMonth(a.getMonth() + n); S.hist.anchor = a; viewHistorial(); };
    $('#prev').onclick = () => shift(-1); $('#next').onclick = () => shift(1);
    $('#add')?.addEventListener('click', () => editWorkday(null));
  });

  try {
    const uid = S.hist.userId === 'all' ? null : S.hist.userId;
    const { days, pauses } = await fetchHistory(from, to, uid);
    if (S.view !== 'historial') return;
    const goal = (S.company?.daily_hours ?? 8) * 3600000;
    // agrupar por usuario+día
    const groups = new Map();
    days.forEach((d) => { const k = `${dayKey(d.started_at)}|${d.user_id}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(d); });
    let total = 0;
    const cards = [...groups.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, list]) => {
      const [dk, uid2] = k.split('|');
      const ms = list.reduce((a, d) => a + workedMs(d, pauses), 0); total += ms;
      const diff = ms - goal;
      return `<div class="card"><div class="day-head"><span>${fmtDate(dk + 'T12:00')}${!uid ? ` · ${esc(memberName(uid2))}` : ''}</span><span>${fmtHM(ms)} <small class="${diff < 0 ? 'neg' : 'pos'}">${fmtSigned(diff)}</small></span></div>
        ${list.map((d) => `<div class="item ${isAdmin() ? 'day' : ''}" data-id="${d.id}"><span>${fmtTime(d.started_at)} – ${d.ended_at ? fmtTime(d.ended_at) : '<span class="pill working">en curso</span>'}
          <small class="muted">· pausas ${fmtHM(pausedMs(d, pauses))}</small> ${d.source !== 'app' ? `<span class="pill offline">${d.source}</span>` : ''}</span>
          ${d.note ? `<small class="muted">${esc(d.note)}</small>` : ''}${isAdmin() ? '<span>✏️</span>' : ''}</div>`).join('')}</div>`;
    });
    const nDays = new Set(days.map((d) => dayKey(d.started_at) + d.user_id)).size;
    $('#sTotal').textContent = fmtHM(total); $('#sDays').textContent = nDays;
    $('#sBal').textContent = uid ? fmtSigned(total - nDays * goal) : '—';
    $('#hList').innerHTML = cards.join('') || '<div class="card empty">No hay registros en este periodo</div>';
    if (isAdmin()) $$('.day[data-id]').forEach((el) => (el.onclick = () => editWorkday(days.find((d) => d.id === el.dataset.id), pauses)));
    $('#csv').onclick = () => exportCSV(days, pauses, label);
    $('#pdf').onclick = () => exportPDF(days, pauses, label, uid);
  } catch (e) { $('#hList').innerHTML = `<div class="card empty">${esc(errMsg(e))}</div>`; }
}

function editWorkday(wd, pauses = []) {
  const pMin = wd ? Math.round(pausedMs(wd, pauses) / 60000) : 0;
  openDialog(`
    <h2>${wd ? 'Corregir jornada' : 'Añadir jornada'}</h2>
    ${wd ? `<p class="muted small">${esc(memberName(wd.user_id))}. Los cambios quedan registrados en la auditoría.</p>` :
      `<label>Empleado<select name="user">${S.members.map((m) => `<option value="${m.id}" ${m.id === (S.hist.userId === 'all' ? S.profile.id : S.hist.userId) ? 'selected' : ''}>${esc(m.full_name)}</option>`).join('')}</select></label>`}
    <label>Inicio<input type="datetime-local" name="start" required value="${wd ? toLocalInput(wd.started_at) : toLocalInput(new Date().setHours(9, 0, 0, 0))}"></label>
    <label>Fin<input type="datetime-local" name="end" value="${wd?.ended_at ? toLocalInput(wd.ended_at) : wd ? '' : toLocalInput(new Date().setHours(17, 0, 0, 0))}"></label>
    ${wd ? `<p class="muted small">Pausas registradas: ${pMin} min</p>` : '<label>Minutos de pausa<input type="number" name="pause" min="0" value="0"></label>'}
    <label>Motivo de la corrección<input name="note" maxlength="160" value="${esc(wd?.note || '')}" ${wd ? 'required' : ''}></label>
    ${dlgButtons(wd ? '<button class="btn danger" value="delete" formnovalidate>Borrar</button>' : '')}`,
  async (btn, f) => {
    if (btn === 'delete') {
      if (!confirm('¿Borrar esta jornada? Quedará constancia en la auditoría.')) return true;
      await api('/workdays/' + wd.id, { method: 'DELETE' });
    } else {
      const start = new Date(f.get('start')), end = f.get('end') ? new Date(f.get('end')) : null;
      if (end && end < start) throw new Error('El fin no puede ser anterior al inicio');
      if (wd) {
        await api('/workdays/' + wd.id, { method: 'PATCH', body: { started_at: start.toISOString(), ended_at: end?.toISOString() ?? null, note: f.get('note') } });
      } else {
        await api('/workdays', { method: 'POST', body: { user_id: f.get('user'), started_at: start.toISOString(), ended_at: end?.toISOString() ?? null,
          pause_minutes: Number(f.get('pause') || 0), note: f.get('note') || undefined } });
      }
    }
    toast('Guardado'); viewHistorial();
  });
}

function historyRows(days, pauses) {
  return days.map((d) => ({
    empleado: memberName(d.user_id), dni: S.members.find((m) => m.id === d.user_id)?.dni || '',
    fecha: new Date(d.started_at).toLocaleDateString('es-ES'), entrada: fmtTime(d.started_at), salida: d.ended_at ? fmtTime(d.ended_at) : '',
    pausas: fmtHM(pausedMs(d, pauses)), total: fmtHM(workedMs(d, pauses)), horas: (workedMs(d, pauses) / 3600000).toFixed(2).replace('.', ','),
    origen: d.source, nota: d.note || '',
  }));
}

function exportCSV(days, pauses, label) {
  const rows = historyRows(days, pauses);
  const head = ['Empleado', 'DNI', 'Fecha', 'Entrada', 'Salida', 'Pausas', 'Total', 'Horas', 'Origen', 'Nota'];
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = '﻿' + [head, ...rows.map((r) => Object.values(r))].map((r) => r.map(q).join(';')).join('\r\n');
  saveFile(`registro-jornada-${label.replace(/\s+/g, '-')}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' })).catch((e) => toast(errMsg(e)));
}

function exportPDF(days, pauses, label, uid) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const users = uid ? [uid] : [...new Set(days.map((d) => d.user_id))];
  if (!users.length) users.push(S.profile.id);
  users.forEach((u, i) => {
    if (i) doc.addPage();
    const m = S.members.find((x) => x.id === u) || S.profile;
    const ud = days.filter((d) => d.user_id === u);
    doc.setFontSize(15); doc.text('Registro diario de jornada', 40, 50);
    doc.setFontSize(10);
    doc.text(`Empresa: ${S.company.name}${S.company.cif ? ' · CIF ' + S.company.cif : ''}`, 40, 72);
    doc.text(`Trabajador/a: ${m.full_name || ''}${m.dni ? ' · DNI ' + m.dni : ''}`, 40, 86);
    doc.text(`Periodo: ${label}`, 40, 100);
    const rows = historyRows(ud, pauses).map((r) => [r.fecha, r.entrada, r.salida, r.pausas, r.total, r.nota]);
    const total = ud.reduce((a, d) => a + workedMs(d, pauses), 0);
    doc.autoTable({ startY: 115, head: [['Fecha', 'Entrada', 'Salida', 'Pausas', 'Total', 'Observaciones']], body: rows,
      foot: [['', '', '', 'Total', fmtHM(total), '']], styles: { fontSize: 9 }, headStyles: { fillColor: [15, 118, 110] }, footStyles: { fillColor: [226, 232, 240], textColor: 20 } });
    const y = doc.lastAutoTable.finalY + 60;
    doc.text('Firma de la empresa', 60, y); doc.text('Firma del trabajador/a', 340, y);
    doc.line(60, y - 15, 230, y - 15); doc.line(340, y - 15, 510, y - 15);
    doc.setFontSize(8); doc.text(`Generado el ${new Date().toLocaleString('es-ES')} · Art. 34.9 ET: conservar 4 años`, 40, 810);
  });
  saveFile(`registro-jornada-${label.replace(/\s+/g, '-')}.pdf`, doc.output('blob')).catch((e) => toast(errMsg(e)));
}

// ───────── AUSENCIAS ─────────
async function viewAusencias() {
  const y = S.leaveYear;
  showMain(`
  <div class="card">
    <div class="row"><button class="btn icon" id="py">‹</button><h2 class="nomargin">${y}</h2><button class="btn icon" id="ny">›</button></div>
    <div class="stats mt"><div><span id="vT">${S.company.vacation_days}</span><small>días/año</small></div><div><span id="vU">…</span><small>usados</small></div><div><span id="vL">…</span><small>disponibles</small></div></div>
    <button class="btn primary full" id="req">+ Solicitar ausencia</button>
  </div>
  ${isAdmin() ? '<div class="card"><h2>Pendientes de aprobar</h2><div id="pend"></div></div>' : ''}
  <div class="card"><h2>${isAdmin() ? 'Todas las ausencias' : 'Mis ausencias'}</h2><div id="lList">Cargando…</div></div>`, () => {
    $('#py').onclick = () => { S.leaveYear--; viewAusencias(); };
    $('#ny').onclick = () => { S.leaveYear++; viewAusencias(); };
    $('#req').onclick = () => editLeave(null);
  });
  let all;
  try { all = await api('/leaves', { query: { year: y } }); } catch (e) { return ($('#lList').textContent = errMsg(e)); }
  if (S.view !== 'ausencias') return;
  // El empleado ve sus ausencias y, aparte, las aprobadas de sus compañeros
  const data = isAdmin() ? all : all.filter((l) => l.user_id === S.profile.id);
  const team = isAdmin() ? [] : all.filter((l) => l.user_id !== S.profile.id);
  const clipDays = (l) => workingDays(new Date(Math.max(new Date(l.date_from), new Date(`${y}-01-01`))), new Date(Math.min(new Date(l.date_to), new Date(`${y}-12-31`))));
  const used = data.filter((l) => l.user_id === S.profile.id && l.type === 'vacaciones' && l.status === 'aprobada').reduce((a, l) => a + clipDays(l), 0);
  $('#vU').textContent = used; $('#vL').textContent = S.company.vacation_days - used;
  const row = (l, actions) => `<div class="item"><div class="grow"><div class="title">${LEAVE_TYPES[l.type]}${isAdmin() ? ' · ' + esc(memberName(l.user_id)) : ''}</div>
    <small class="muted">${fmtDate(l.date_from, { day: 'numeric', month: 'short' })} – ${fmtDate(l.date_to, { day: 'numeric', month: 'short', year: 'numeric' })} · ${workingDays(l.date_from, l.date_to)} días lab.${l.note ? ' · ' + esc(l.note) : ''}</small></div>
    ${actions || `<span class="pill ${l.status}">${l.status}</span>`}</div>`;
  if (isAdmin()) {
    const pend = data.filter((l) => l.status === 'pendiente');
    $('#pend').innerHTML = pend.length ? pend.map((l) => row(l, `<div class="row gap"><button class="btn" data-ok="${l.id}">✓</button><button class="btn" data-no="${l.id}">✕</button></div>`)).join('') : '<div class="empty">Nada pendiente</div>';
    const review = async (id, status) => {
      try { await api('/leaves/' + id, { method: 'PATCH', body: { status } }); } catch (e) { return toast(errMsg(e)); }
      toast(status === 'aprobada' ? 'Aprobada' : 'Rechazada'); viewAusencias();
    };
    $$('[data-ok]').forEach((b) => (b.onclick = () => review(b.dataset.ok, 'aprobada')));
    $$('[data-no]').forEach((b) => (b.onclick = () => review(b.dataset.no, 'rechazada')));
  }
  $('#lList').innerHTML = data.length ? data.map((l) => `<div data-l="${l.id}">${row(l)}</div>`).join('') : '<div class="empty">Sin ausencias este año</div>';
  $$('[data-l]').forEach((el) => { const l = data.find((x) => x.id === el.dataset.l); if (isAdmin() || l.status === 'pendiente') el.onclick = () => editLeave(l); });
  if (team.length) $('#lList').insertAdjacentHTML('afterend', `<h2 class="mt">Ausencias del equipo</h2>${team.map((l) => `<div class="item"><div class="grow"><div class="title">${esc(memberName(l.user_id))} · ${LEAVE_TYPES[l.type]}</div>
    <small class="muted">${fmtDate(l.date_from, { day: 'numeric', month: 'short' })} – ${fmtDate(l.date_to, { day: 'numeric', month: 'short' })}</small></div></div>`).join('')}`);
}

function editLeave(l) {
  const today = dayKey(new Date());
  openDialog(`
    <h2>${l ? 'Ausencia' : 'Solicitar ausencia'}</h2>
    ${isAdmin() && !l ? `<label>Empleado<select name="user">${S.members.map((m) => `<option value="${m.id}" ${m.id === S.profile.id ? 'selected' : ''}>${esc(m.full_name)}</option>`).join('')}</select></label>` : ''}
    <label>Tipo<select name="type">${Object.entries(LEAVE_TYPES).map(([k, v]) => `<option value="${k}" ${l?.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="row gap"><label>Desde<input type="date" name="from" required value="${l?.date_from || today}"></label><label>Hasta<input type="date" name="to" required value="${l?.date_to || today}"></label></div>
    ${isAdmin() ? `<label>Estado<select name="status">${['pendiente', 'aprobada', 'rechazada'].map((s) => `<option ${(l?.status || 'aprobada') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>` : ''}
    <label>Nota<input name="note" maxlength="160" value="${esc(l?.note || '')}"></label>
    ${dlgButtons(l ? '<button class="btn danger" value="delete" formnovalidate>Borrar</button>' : '')}`,
  async (btn, f) => {
    if (btn === 'delete') { await api('/leaves/' + l.id, { method: 'DELETE' }); toast('Borrada'); return viewAusencias(); }
    if (f.get('to') < f.get('from')) throw new Error('La fecha final es anterior a la inicial');
    const rec = { type: f.get('type'), date_from: f.get('from'), date_to: f.get('to'), note: f.get('note') || undefined };
    if (isAdmin()) rec.status = f.get('status');
    if (l) await api('/leaves/' + l.id, { method: 'PATCH', body: rec });
    else await api('/leaves', { method: 'POST', body: { ...rec, user_id: isAdmin() ? f.get('user') : undefined } });
    toast(isAdmin() ? 'Guardada' : 'Solicitud enviada'); viewAusencias();
  });
}

// ───────── NÓMINAS Y DOCUMENTOS ─────────
async function viewArchivo() {
  const k = S.fileKind;
  showMain(`
  <div class="card">
    <div class="seg wide"><button data-k="payslip" class="${k === 'payslip' ? 'active' : ''}">Nóminas</button><button data-k="doc" class="${k === 'doc' ? 'active' : ''}">Documentos</button></div>
    <div id="fSum" class="stats mt"></div>
    ${k === 'doc' || isAdmin() ? `<button class="btn primary full" id="up">+ Subir ${k === 'payslip' ? 'nómina' : 'documento'}</button>` : ''}
  </div>
  <div class="card"><div id="fList">Cargando…</div></div>`, () => {
    $$('[data-k]').forEach((b) => (b.onclick = () => { S.fileKind = b.dataset.k; viewArchivo(); }));
    $('#up')?.addEventListener('click', () => (k === 'payslip' ? uploadPayslip() : uploadDoc()));
  });
  if (k === 'payslip') {
    let data;
    try { data = await api('/payslips'); } catch (e) { return ($('#fList').textContent = errMsg(e)); }
    if (S.view !== 'archivo') return;
    const year = new Date().getFullYear();
    const mine = data.filter((p) => p.user_id === S.profile.id && new Date(p.period).getFullYear() === year);
    $('#fSum').innerHTML = isAdmin() ? `<div><span>${data.length}</span><small>nóminas</small></div><div><span>${new Set(data.map((p) => p.user_id)).size}</span><small>empleados</small></div><div><span>${data.filter((p) => !p.viewed_at).length}</span><small>sin abrir</small></div>`
      : `<div><span>${mine.length}</span><small>en ${year}</small></div><div><span>${fmtMoney(mine.reduce((a, p) => a + Number(p.gross || 0), 0))}</span><small>bruto</small></div><div><span>${fmtMoney(mine.reduce((a, p) => a + Number(p.net || 0), 0))}</span><small>neto</small></div>`;
    $('#fList').innerHTML = data.length ? data.map((p) => `<div class="item"><div class="grow" data-open="${p.id}"><div class="title">📄 ${fmtDate(p.period + 'T12:00', { month: 'long', year: 'numeric' })}${isAdmin() ? ' · ' + esc(memberName(p.user_id)) : ''}</div>
      <small class="muted">Bruto ${fmtMoney(p.gross)} · Neto ${fmtMoney(p.net)}${!p.viewed_at ? ' · <b>sin abrir</b>' : ''}</small></div>${isAdmin() ? `<button class="btn" data-del="${p.id}" aria-label="Borrar">🗑</button>` : ''}</div>`).join('') : '<div class="empty">No hay nóminas todavía</div>';
    $$('[data-open]').forEach((el) => (el.onclick = async () => {
      const p = data.find((x) => x.id === el.dataset.open);
      try { await openStored(`/payslips/${p.id}/file`, `nomina-${p.period.slice(0, 7)}.pdf`); } catch (e) { toast(errMsg(e)); }
    }));
    $$('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!confirm('¿Borrar esta nómina?')) return;
      try { await api('/payslips/' + b.dataset.del, { method: 'DELETE' }); viewArchivo(); } catch (e) { toast(errMsg(e)); }
    }));
  } else {
    let data;
    try { data = await api('/documents'); } catch (e) { return ($('#fList').textContent = errMsg(e)); }
    if (S.view !== 'archivo') return;
    $('#fSum').innerHTML = `<div><span>${data.length}</span><small>documentos</small></div><div><span>${data.filter((d) => !d.user_id).length}</span><small>de empresa</small></div><div><span>${data.filter((d) => d.user_id).length}</span><small>personales</small></div>`;
    $('#fList').innerHTML = data.length ? data.map((d) => `<div class="item"><div class="grow" data-open="${d.id}"><div class="title">📎 ${esc(d.title)}</div>
      <small class="muted">${esc(d.category)}${d.doc_date ? ' · ' + new Date(d.doc_date + 'T12:00').toLocaleDateString('es-ES') : ''} · ${d.user_id ? esc(memberName(d.user_id)) : 'Toda la empresa'}</small></div>
      ${isAdmin() || d.uploaded_by === S.profile.id ? `<button class="btn" data-del="${d.id}" aria-label="Borrar">🗑</button>` : ''}</div>`).join('') : '<div class="empty">No hay documentos todavía</div>';
    $$('[data-open]').forEach((el) => (el.onclick = () => openStored(`/documents/${el.dataset.open}/file`).catch((e) => toast(errMsg(e)))));
    $$('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!confirm('¿Borrar este documento?')) return;
      try { await api('/documents/' + b.dataset.del, { method: 'DELETE' }); viewArchivo(); } catch (e) { toast(errMsg(e)); }
    }));
  }
}

function uploadPayslip() {
  const ym = new Date(); ym.setMonth(ym.getMonth() - 1);
  openDialog(`
    <h2>Subir nómina</h2>
    <label>Empleado<select name="user_id" required>${S.members.filter((m) => m.active).map((m) => `<option value="${m.id}">${esc(m.full_name)}</option>`).join('')}</select></label>
    <label>Mes<input type="month" name="month" required value="${ym.getFullYear()}-${pad(ym.getMonth() + 1)}"></label>
    <div class="row gap"><label>Bruto (€)<input type="number" name="gross" step="0.01" min="0"></label><label>Neto (€)<input type="number" name="net" step="0.01" min="0"></label></div>
    <label>Archivo PDF<input type="file" name="file" accept="application/pdf,image/*" required></label>
    ${dlgButtons()}`,
  async (_b, f) => {
    checkUpload(f.get('file'));
    await api('/payslips', { method: 'POST', body: f });
    toast('Nómina subida'); viewArchivo();
  });
}

function uploadDoc() {
  openDialog(`
    <h2>Subir documento</h2>
    ${isAdmin() ? `<label>Para<select name="user_id"><option value="">Toda la empresa</option>${S.members.map((m) => `<option value="${m.id}">${esc(m.full_name)}</option>`).join('')}</select></label>` : '<p class="muted small">Justificantes, certificados… Lo verá tu empresa.</p>'}
    <label>Título<input name="title" required maxlength="100"></label>
    <label>Categoría<select name="category">${DOC_CATS.map((c) => `<option>${c}</option>`).join('')}</select></label>
    <label>Fecha<input type="date" name="doc_date" value="${dayKey(new Date())}"></label>
    <label>Archivo (PDF o imagen)<input type="file" name="file" accept="application/pdf,image/*" required></label>
    ${dlgButtons()}`,
  async (_b, f) => {
    checkUpload(f.get('file'));
    await api('/documents', { method: 'POST', body: f });
    toast('Documento subido'); viewArchivo();
  });
}

// ───────── MÁS: perfil, empresa, equipo ─────────
async function viewMas() {
  showMain(`
  <form class="card" id="profForm">
    <h2>Mi perfil</h2>
    <p class="muted small">${esc(S.profile.email || '')} · ${isAdmin() ? 'Administrador' : 'Empleado'}</p>
    <label>Nombre y apellidos<input name="fullName" value="${esc(S.profile.full_name)}" required></label>
    <label>DNI/NIE<input name="dni" value="${esc(S.profile.dni || '')}"></label>
    <details><summary class="link">Cambiar contraseña</summary>
      <label>Contraseña actual<input type="password" name="currentPassword" autocomplete="current-password"></label>
      <label>Nueva contraseña<input type="password" name="newPassword" minlength="8" autocomplete="new-password"></label>
    </details>
    <button class="btn primary mt">Guardar</button>
  </form>
  ${isAdmin() ? `
  <form class="card" id="compForm">
    <h2>Empresa</h2>
    <label>Nombre<input name="name" value="${esc(S.company.name)}" required></label>
    <label>CIF<input name="cif" value="${esc(S.company.cif || '')}"></label>
    <div class="row gap"><label>Jornada diaria (h)<input type="number" step="0.25" min="0" max="24" name="daily_hours" value="${S.company.daily_hours}"></label>
    <label>Vacaciones/año (días lab.)<input type="number" min="0" max="60" name="vacation_days" value="${S.company.vacation_days}"></label></div>
    <button class="btn primary">Guardar</button>
  </form>
  <div class="card">
    <div class="row"><h2 class="nomargin">Equipo</h2><button class="btn primary" id="inv">+ Invitar</button></div>
    <div id="team" class="mt">Cargando…</div>
  </div>
  <div class="card"><button class="btn full" id="auditBtn">Ver auditoría de cambios</button></div>` : ''}
  <div class="card"><button class="btn danger full" id="logout">Cerrar sesión</button></div>
  <p class="muted small center">Jornix v1.0</p>`, () => {
    $('#profForm').onsubmit = async (ev) => {
      ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
      const body = { fullName: f.fullName, dni: f.dni || undefined };
      if (f.newPassword) Object.assign(body, { currentPassword: f.currentPassword, newPassword: f.newPassword });
      try {
        const r = await api('/me', { method: 'PATCH', body });
        S.profile = r.user; if (r.token) setToken(r.token);
        await loadMembers(); toast(r.token ? 'Contraseña cambiada' : 'Perfil guardado'); viewMas();
      } catch (e) { toast(errMsg(e)); }
    };
    $('#logout').onclick = () => logout();
    if (!isAdmin()) return;
    $('#compForm').onsubmit = async (ev) => {
      ev.preventDefault(); const f = new FormData(ev.target);
      try {
        S.company = await api('/company', { method: 'PATCH', body: { name: f.get('name'), cif: f.get('cif') || undefined, daily_hours: Number(f.get('daily_hours')), vacation_days: Number(f.get('vacation_days')) } });
        $('#companyName').textContent = S.company.name; toast('Empresa guardada');
      } catch (e) { toast(errMsg(e)); }
    };
    $('#inv').onclick = invite;
    $('#auditBtn').onclick = showAudit;
    renderTeam();
  });
}

async function showAudit() {
  const rows = await api('/audit', { query: { limit: 100 } }).catch((e) => (toast(errMsg(e)), null));
  if (!rows) return;
  const who = (r) => memberName((r.new_data || r.old_data)?.user_id);
  const desc = (r) => {
    const o = r.old_data || {}, n = r.new_data || {};
    const t = r.table_name === 'pauses' ? 'Pausa' : 'Jornada';
    if (r.action === 'INSERT') return `${t} creada: ${fmtTime(n.started_at)}${n.ended_at ? '–' + fmtTime(n.ended_at) : ''}`;
    if (r.action === 'DELETE') return `${t} borrada: ${new Date(o.started_at).toLocaleDateString('es-ES')} ${fmtTime(o.started_at)}–${fmtTime(o.ended_at)}`;
    return `${t} modificada: ${fmtTime(o.started_at)}–${fmtTime(o.ended_at)} → ${fmtTime(n.started_at)}–${fmtTime(n.ended_at)}`;
  };
  // Solo mostramos cambios manuales o borrados; los fichajes normales no aportan
  const list = rows.filter((r) => r.action === 'DELETE' || (r.new_data?.source === 'manual') || (r.action === 'UPDATE' && r.table_name === 'workdays' && r.new_data?.source === 'manual'));
  openDialog(`<h2>Auditoría de cambios</h2>
    <p class="muted small">Correcciones y borrados en el registro de jornada (últimos 100 movimientos).</p>
    <div style="max-height:60vh;overflow:auto">${list.length ? list.map((r) => `<div class="item"><div class="grow"><div class="title">${esc(who(r))}</div>
      <small class="muted">${esc(desc(r))}<br>por ${esc(r.changed_by_name || 'sistema')} · ${new Date(r.changed_at).toLocaleString('es-ES')}${r.new_data?.note ? ' · ' + esc(r.new_data.note) : ''}</small></div></div>`).join('') : '<div class="empty">Sin correcciones</div>'}</div>
    <div class="row gap mt"><span class="spacer"></span><button class="btn primary" value="cancel">Cerrar</button></div>`, async () => true);
}

async function renderTeam() {
  await loadMembers();
  const st = await api('/team/status').catch(() => []);
  const status = (uid) => { const s = st.find((x) => x.user_id === uid)?.status || 'off'; return [s, { off: 'fuera', paused: 'pausa', working: 'trabajando' }[s]]; };
  $('#team').innerHTML = S.members.map((m) => { const [c, l] = status(m.id); return `<div class="item"><div class="grow"><div class="title">${esc(m.full_name || '(sin nombre)')}</div>
    <small class="muted">${esc(m.email || '')} · ${m.role === 'admin' ? 'Administrador' : 'Empleado'}${m.active ? '' : ' · desactivado'}</small></div>
    <span class="pill ${c}">${l}</span>${m.id !== S.profile.id ? `<button class="btn" data-m="${m.id}" aria-label="Opciones">⋯</button>` : ''}</div>`; }).join('');
  $$('[data-m]').forEach((b) => (b.onclick = () => {
    const m = S.members.find((x) => x.id === b.dataset.m);
    openDialog(`<h2>${esc(m.full_name)}</h2>
      <label>Rol<select name="role"><option value="employee" ${m.role === 'employee' ? 'selected' : ''}>Empleado</option><option value="admin" ${m.role === 'admin' ? 'selected' : ''}>Administrador</option></select></label>
      <label>Estado<select name="active"><option value="true" ${m.active ? 'selected' : ''}>Activo</option><option value="false" ${!m.active ? 'selected' : ''}>Desactivado (baja)</option></select></label>
      <label>Nueva contraseña (opcional)<input type="password" name="password" minlength="8" autocomplete="new-password"></label>
      ${dlgButtons()}`, async (_b, f) => {
      await api('/users/' + m.id, { method: 'PATCH', body: { role: f.get('role'), active: f.get('active') === 'true', password: f.get('password') || undefined } });
      toast('Guardado'); renderTeam();
    });
  }));
}

async function invite() {
  openDialog(`<h2>Invitar al equipo</h2><label>Rol<select name="role"><option value="employee">Empleado</option><option value="admin">Administrador</option></select></label>
    <p class="muted small">Se genera un código de un solo uso válido 14 días.</p>${dlgButtons()}`, async (_b, f) => {
    const { code } = await api('/invitations', { method: 'POST', body: { role: f.get('role') } });
    const link = `${cfg.APP_URL || location.origin + location.pathname}?code=${code}`;
    setTimeout(() => openDialog(`<h2>Código de invitación</h2><div class="code">${esc(code)}</div>
      <p class="small muted">Envíale este enlace. Se registra con su email y entra directamente en tu empresa:</p>
      <input readonly value="${esc(link)}" onclick="this.select()">
      <div class="row gap mt"><span class="spacer"></span><button class="btn" value="share">Compartir</button><button class="btn primary" value="cancel">Cerrar</button></div>`,
    async (btn) => {
      const text = `Únete a ${S.company.name} en Jornix: ${link} (código ${code})`;
      if (btn === 'share') {
        if (isNative) await capPlugin('Share').share({ text });
        else if (navigator.share) await navigator.share({ text }).catch(() => {});
        else { await navigator.clipboard.writeText(text); toast('Copiado'); }
      }
      return true;
    }), 50);
  });
}

// ───────── PWA: instalación y service worker ─────────
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; $('#installBtn').hidden = false; });
$('#installBtn').addEventListener('click', async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('#installBtn').hidden = true; });
if ('serviceWorker' in navigator && !isNative && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

boot().catch((e) => showMain(`<div class="card">${esc(errMsg(e))}</div>`));
