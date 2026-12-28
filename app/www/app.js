/* Jornix — cliente web/PWA/Capacitor (sin compilación). Habla con la API NestJS. */
'use strict';

const configuracion = window.CONFIGURACION_JORNIX || {};
const URL_API = (configuracion.URL_API || '/api').replace(/\/$/, '');
const CLAVE_TOKEN = 'jornix_token';
const CLAVE_PERFIL = 'jornix_perfil';
const CLAVE_FICHAJE = 'jornix_fichaje';
const CLAVE_COLA = 'jornix_cola';
const CLAVE_INVITACION = 'jornix_invitacion';
const CLAVE_DISPOSITIVO = 'jornix_dispositivo';
const CLAVE_TOKEN_ORIGEN = 'jornix_token_origen'; // app Android: sesión original mientras se ve la cuenta de otra persona

const leerCookie = (nombre) => document.cookie.split('; ').map((c) => c.split('=')).find(([k]) => k === nombre)?.[1];

class ErrorApi extends Error { constructor(mensaje, estado) { super(mensaje); this.estado = estado; } }

/** Llama a la API. cuerpo puede ser un objeto (JSON) o un FormData. */
async function api(ruta, { metodo = 'GET', cuerpo, parametros, crudo } = {}) {
  const url = new URL(URL_API + ruta, location.href);
  if (parametros) Object.entries(parametros).forEach(([k, v]) => v != null && url.searchParams.set(k, v));
  const cabeceras = {};
  if (esNativa) {
    // App Android: otro origen, sin cookies; el token se guarda en el móvil
    cabeceras['x-cliente'] = 'app';
    const token = localStorage.getItem(CLAVE_TOKEN);
    if (token) cabeceras.Authorization = 'Bearer ' + token;
  } else {
    // Web: la sesión va en una cookie HttpOnly que el JS no puede leer; solo se reenvía el token CSRF
    const csrf = leerCookie('jornix_csrf');
    if (csrf) cabeceras['x-csrf-token'] = csrf;
  }
  if (cuerpo && !(cuerpo instanceof FormData)) { cabeceras['Content-Type'] = 'application/json'; cuerpo = JSON.stringify(cuerpo); }
  let res;
  try { res = await fetch(url, { method: metodo, headers: cabeceras, body: cuerpo }); }
  catch { throw new ErrorApi('Sin conexión con el servidor', 0); }
  if (res.status === 401 && E.sesion && !ruta.startsWith('/acceso/')) { cerrarSesion(true); throw new ErrorApi('Tu sesión ha caducado', 401); }
  if (!res.ok) {
    let mensaje = res.statusText;
    try { const j = await res.json(); mensaje = Array.isArray(j.message) ? j.message[0] : j.message || mensaje; } catch {}
    // El servidor exige un paso de seguridad pendiente (código del autenticador, activarlo o cambiar la contraseña)
    if (res.status === 403 && /^(Falta el código|Debes activar|Debes cambiar)/.test(mensaje) && E.sesion) { E.sesion = false; enrutar(); }
    throw new ErrorApi(mensaje, res.status);
  }
  if (crudo) return res;
  return res.status === 204 ? null : res.json();
}

// ───────── Utilidades ─────────
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dosCifras = (n) => String(n).padStart(2, '0');
const esNativa = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const DIA_MS = 86400000;
// Plugins nativos de Capacitor (solo en la app Android)
const pluginNativo = (n) => window.Capacitor?.Plugins?.[n] || window.Capacitor.registerPlugin(n);
const TIPOS_AUSENCIA = { vacaciones: 'Vacaciones', asuntos: 'Asuntos propios', baja: 'Baja médica', permiso: 'Permiso retribuido', festivo: 'Festivo' };
const CATEGORIAS_DOCUMENTO = ['Contrato', 'Certificado', 'Justificante', 'Formación', 'Política interna', 'Otros'];
const TEXTO_ORIGEN = { app: '', sin_conexion: 'sin conexión', manual: 'manual' };

const formatoHM = (ms) => { const m = Math.round(Math.max(0, ms) / 60000); return `${Math.floor(m / 60)}h ${dosCifras(m % 60)}m`; };
const formatoHMS = (ms) => { const s = Math.floor(Math.max(0, ms) / 1000); return `${dosCifras(Math.floor(s / 3600))}:${dosCifras(Math.floor(s / 60) % 60)}:${dosCifras(s % 60)}`; };
const formatoConSigno = (ms) => (ms < 0 ? '−' : '+') + formatoHM(Math.abs(ms));
const formatoHora = (d) => (d ? new Date(d).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '—');
const formatoFecha = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(d).toLocaleDateString('es-ES', o);
const formatoEuros = (n) => (n == null ? '—' : Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }));
const claveDia = (d) => { d = new Date(d); return `${d.getFullYear()}-${dosCifras(d.getMonth() + 1)}-${dosCifras(d.getDate())}`; };
const inicioDelDia = (d) => { d = new Date(d); d.setHours(0, 0, 0, 0); return d; };
const aCampoFechaHora = (d) => { d = new Date(d); return `${claveDia(d)}T${dosCifras(d.getHours())}:${dosCifras(d.getMinutes())}`; };

function avisar(mensaje, ms = 2600) {
  const t = $('#avisoFlotante'); t.textContent = mensaje; t.hidden = false;
  clearTimeout(avisar._t); avisar._t = setTimeout(() => (t.hidden = true), ms);
}
const textoError = (e) => e?.message || String(e);
const esErrorDeRed = (e) => e?.estado === 0;

// Días laborables (L-V) entre dos fechas, ambas incluidas
function diasLaborables(desde, hasta) {
  let n = 0;
  for (let d = inicioDelDia(desde); d <= inicioDelDia(hasta); d = new Date(d.getTime() + DIA_MS)) {
    const s = d.getDay(); if (s !== 0 && s !== 6) n++;
  }
  return n;
}

// Trabajo efectivo de una jornada (ms), opcionalmente recortado a un intervalo
function msTrabajados(jornada, pausas, recorteDesde = null, recorteHasta = null) {
  const ahora = Date.now();
  const recortar = (a, b) => {
    let i = new Date(a).getTime(), f = b ? new Date(b).getTime() : ahora;
    if (recorteDesde) i = Math.max(i, recorteDesde); if (recorteHasta) f = Math.min(f, recorteHasta);
    return Math.max(0, f - i);
  };
  const total = recortar(jornada.inicio, jornada.fin);
  const enPausa = pausas.filter((p) => p.jornada_id === jornada.id).reduce((a, p) => a + recortar(p.inicio, p.fin), 0);
  return Math.max(0, total - enPausa);
}
const msEnPausa = (jornada, pausas) => pausas.filter((p) => p.jornada_id === jornada.id)
  .reduce((a, p) => a + ((p.fin ? new Date(p.fin) : Date.now()) - new Date(p.inicio)), 0);

// ───────── Estado ─────────
const E = {
  sesion: false, usuario: null, empresa: null, suplantador: null, miembros: [],
  vista: 'fichar', jornadaAbierta: null, pausas: [], jornadasHoy: [],
  historial: { periodo: 'semana', referencia: new Date(), usuarioId: null },
  anioAusencias: new Date().getFullYear(), tipoArchivo: 'nomina',
};
const esAdmin = () => E.usuario?.rol === 'admin';
const nombreMiembro = (id) => E.miembros.find((m) => m.id === id)?.nombre_completo || (id === E.usuario?.id ? E.usuario.nombre_completo : '—');

// ───────── Diálogo genérico ─────────
function abrirDialogo(html, alEnviar) {
  const dialogo = $('#dialogo'), form = $('#formDialogo');
  form.innerHTML = html;
  form.onsubmit = async (ev) => {
    const boton = ev.submitter?.value;
    if (boton === 'cancelar') return;
    ev.preventDefault();
    const error = $('.error', form);
    try {
      $$('button', form).forEach((b) => (b.disabled = true));
      const mantener = await alEnviar(boton, new FormData(form), form);
      if (mantener !== true) dialogo.close();
    } catch (e) { if (error) error.textContent = textoError(e); else avisar(textoError(e)); }
    finally { $$('button', form).forEach((b) => (b.disabled = false)); }
  };
  dialogo.showModal();
}
const botonesDialogo = (extra = '') => `<p class="error"></p><div class="fila hueco">${extra}<span class="relleno"></span>
  <button class="boton" value="cancelar" formnovalidate>Cancelar</button><button class="boton principal" value="guardar">Guardar</button></div>`;

// ───────── Archivos: descargar / compartir ─────────
async function guardarArchivo(nombre, blob) {
  if (esNativa) {
    const Filesystem = pluginNativo('Filesystem'), Share = pluginNativo('Share');
    const datos = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
    const res = await Filesystem.writeFile({ path: nombre, data: datos, directory: 'CACHE' });
    await Share.share({ title: nombre, url: res.uri, dialogTitle: 'Guardar o enviar' });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Descarga un archivo protegido de la API y lo abre (web) o lo comparte (Android). */
async function abrirArchivoGuardado(ruta, nombrePorDefecto) {
  const res = await api(ruta, { crudo: true });
  const blob = await res.blob();
  const disposicion = res.headers.get('Content-Disposition') || '';
  const nombre = decodeURIComponent((disposicion.match(/filename\*=UTF-8''([^;]+)/) || [])[1] || nombrePorDefecto || 'archivo');
  if (esNativa) return guardarArchivo(nombre, blob);
  const url = URL.createObjectURL(blob);
  const ventana = window.open(url, '_blank');
  if (!ventana) await guardarArchivo(nombre, blob);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function comprobarSubida(archivo) {
  if (!archivo || !archivo.size) throw new Error('Elige un archivo');
  if (archivo.size > 10 * 1024 * 1024) throw new Error('Máximo 10 MB');
}

// ───────── Cola de fichajes sin conexión ─────────
const cola = () => JSON.parse(localStorage.getItem(CLAVE_COLA) || '[]');
const guardarCola = (c) => localStorage.setItem(CLAVE_COLA, JSON.stringify(c));
async function vaciarCola() {
  const c = cola(); if (!c.length || !navigator.onLine || !E.sesion) return;
  while (c.length) {
    const fichaje = c[0];
    try { await api('/fichaje', { metodo: 'POST', cuerpo: { accion: fichaje.accion, momento: fichaje.momento } }); }
    catch (e) { if (esErrorDeRed(e)) return; avisar(`Fichaje sin conexión descartado: ${textoError(e)}`, 5000); }
    c.shift(); guardarCola(c);
  }
  avisar('Fichajes sin conexión sincronizados');
  await cargarFichaje(); if (E.vista === 'fichar') pintarFichar();
}
function actualizarConexion() { $('#avisoSinConexion').hidden = navigator.onLine; if (navigator.onLine) vaciarCola(); }
window.addEventListener('online', actualizarConexion);
window.addEventListener('offline', actualizarConexion);

// ───────── Arranque y sesión ─────────
async function arrancar() {
  actualizarConexion();
  const params = new URLSearchParams(location.search);
  if (params.get('restablecer')) return pintarRestablecer(params.get('restablecer'));
  await enrutar();
}

/** Solo la app Android guarda el token (la web usa una cookie HttpOnly). */
function guardarToken(t) { if (esNativa && t) localStorage.setItem(CLAVE_TOKEN, t); }

function cerrarSesion(caducada = false) {
  if (!caducada) api('/acceso/salir', { metodo: 'POST' }).catch(() => {});
  [CLAVE_TOKEN, CLAVE_TOKEN_ORIGEN, CLAVE_PERFIL, CLAVE_FICHAJE].forEach((k) => localStorage.removeItem(k));
  Object.assign(E, { sesion: false, usuario: null, empresa: null, suplantador: null, miembros: [], jornadasHoy: [], pausas: [], jornadaAbierta: null, vista: 'fichar' });
  clearInterval(temporizador);
  pintarAcceso();
  if (caducada) avisar('Tu sesión ha caducado. Vuelve a entrar.');
}

async function enrutar() {
  if (esNativa && !localStorage.getItem(CLAVE_TOKEN)) return pintarAcceso();
  let yo;
  try { yo = await api('/yo'); }
  catch (e) {
    if (e.estado === 401) return pintarAcceso();
    if (!esErrorDeRed(e)) return mostrar(`<div class="tarjeta">${escapar(textoError(e))}</div>`);
    const guardado = JSON.parse(localStorage.getItem(CLAVE_PERFIL) || 'null');
    if (guardado) { E.sesion = true; Object.assign(E, guardado); return iniciarApp(); }
    return mostrar(`<div class="tarjeta centro">Sin conexión. Vuelve a intentarlo cuando tengas red.</div>`);
  }
  E.sesion = true; E.usuario = null;
  // Pasos de seguridad pendientes antes de dejar entrar
  if (yo.fase === 'pendiente_2fa') return pintarVerificar2fa();
  if (yo.fase === 'configurar_2fa') return pintarConfigurar2fa();
  if (yo.debeCambiarContrasena) return pintarCambioObligatorio();
  E.usuario = yo.usuario; E.empresa = yo.empresa; E.suplantador = yo.suplantador || null;
  await cargarMiembros();
  // Al ver la cuenta de otra persona no se guarda nada en el dispositivo
  if (!E.suplantador) localStorage.setItem(CLAVE_PERFIL, JSON.stringify({ usuario: E.usuario, empresa: E.empresa, miembros: E.miembros }));
  iniciarApp();
}

async function cargarMiembros() {
  E.miembros = await api('/usuarios').catch(() => E.miembros);
}

const PESTANAS = {
  equipo: [['fichar', '⏱', 'Fichar'], ['historial', '📊', 'Historial'], ['ausencias', '🏖', 'Ausencias'], ['archivo', '📁', 'Nóminas'], ['mas', '☰', 'Más']],
  plataforma: [['resumen', '🏠', 'Resumen'], ['clientes', '🏢', 'Clientes'], ['sugerencias', '💡', 'Ideas'], ['actividad', '🧾', 'Actividad'], ['salud', '🩺', 'Salud']],
};
const VISTAS_PLATAFORMA = ['resumen', 'clientes', 'sugerencias', 'actividad', 'salud', 'mas'];
const esSuperadmin = () => E.usuario?.rol === 'superadmin';

function iniciarApp() {
  const plataforma = esSuperadmin();
  $('#nombreEmpresa').textContent = plataforma ? 'Plataforma' : E.empresa?.nombre || '';
  // La barra inferior depende del rol: la plataforma ve otras pantallas que el equipo de un cliente
  $('#barraPestanas').innerHTML = PESTANAS[plataforma ? 'plataforma' : 'equipo'].map(([v, icono, texto]) => `<button data-vista="${v}"><span>${icono}</span>${texto}</button>`).join('');
  $$('#barraPestanas button').forEach((b) => (b.onclick = () => ir(b.dataset.vista)));
  if (plataforma && !VISTAS_PLATAFORMA.includes(E.vista)) E.vista = 'resumen';
  if (!plataforma && (!PESTANAS.equipo.some(([v]) => v === E.vista) && !['actividad'].includes(E.vista))) E.vista = 'fichar';
  if (!plataforma) vaciarCola();
  actualizarContadorAvisos();
  ir(E.vista);
}

function mostrar(html, despues) {
  const dentro = !!E.usuario;
  $('#barraPestanas').hidden = !dentro;
  $('#botonAvisos').hidden = !dentro;
  $('#botonSugerir').hidden = !dentro || esSuperadmin();
  $('#botonPerfil').hidden = !dentro || !esSuperadmin();
  pintarBanners();
  $('#principal').innerHTML = html;
  if (despues) despues();
}

// ───────── Pantalla de acceso ─────────
function pintarAcceso(modo = 'entrar') {
  $('#nombreEmpresa').textContent = '';
  const params = new URLSearchParams(location.search);
  if (params.get('codigo')) { localStorage.setItem(CLAVE_INVITACION, params.get('codigo').toUpperCase()); history.replaceState(null, '', location.pathname); modo = 'registro'; }
  const invitacion = localStorage.getItem(CLAVE_INVITACION) || '';
  mostrar(`
  <div class="tarjeta acceso">
    <div class="logotipo">⏱</div>
    <h2 class="centro">${modo === 'entrar' ? 'Entrar en Jornix' : 'Crear cuenta'}</h2>
    ${modo === 'registro' ? `
      <div class="segmento ancho" id="segmentoAlta"><button type="button" data-pestana="unirse">Tengo un código</button><button type="button" data-pestana="crear">Crear empresa</button></div>
      <p class="tenue peq margen-arriba" id="ayudaAlta"></p>` : ''}
    <form id="formAcceso">
      ${modo === 'registro' ? `
        <div data-solo="unirse"><label>Código de invitación<input name="codigo" value="${escapar(invitacion)}" autocapitalize="characters"></label></div>
        <div data-solo="crear"><label>Nombre de la empresa<input name="nombreEmpresa"></label><label>CIF<input name="cif"></label></div>
        <label>Tu nombre y apellidos<input name="nombreCompleto" required autocomplete="name"></label>
        <label>DNI/NIE<input name="dni"></label>` : ''}
      <label>Email<input type="email" name="email" required autocomplete="email"></label>
      <label>Contraseña${modo === 'entrar' ? '' : ' <small class="tenue">(12 caracteres o más)</small>'}<input type="password" name="contrasena" required minlength="${modo === 'entrar' ? 1 : 12}" maxlength="128" autocomplete="${modo === 'entrar' ? 'current-password' : 'new-password'}"></label>
      ${modo === 'registro' ? '<label class="fila casilla"><input type="checkbox" name="aceptaCondiciones" required><span>Acepto las condiciones de uso y la política de privacidad</span></label>' : ''}
      <p class="error"></p>
      <button class="boton principal completo">${modo === 'entrar' ? 'Entrar' : 'Crear cuenta'}</button>
    </form>
    <div class="centro margen-arriba">
      ${modo === 'entrar' ? '<button class="enlace" data-modo="registro">Crear cuenta nueva</button><br><button class="enlace" id="olvido">He olvidado mi contraseña</button>'
        : '<button class="enlace" data-modo="entrar">Ya tengo cuenta</button>'}
    </div>
  </div>`, () => {
    $$('[data-modo]').forEach((b) => (b.onclick = () => pintarAcceso(b.dataset.modo)));
    if ($('#olvido')) $('#olvido').onclick = pintarOlvido;
    let pestana = invitacion ? 'unirse' : 'crear';
    const sincronizar = () => {
      $$('#segmentoAlta button').forEach((b) => b.classList.toggle('activo', b.dataset.pestana === pestana));
      $$('[data-solo]').forEach((d) => (d.hidden = d.dataset.solo !== pestana));
      if ($('#ayudaAlta')) $('#ayudaAlta').textContent = pestana === 'unirse' ? 'Usa el código que te ha enviado tu empresa.' : 'Da de alta tu empresa; serás su administrador e invitarás a tu equipo.';
    };
    $$('#segmentoAlta button').forEach((b) => (b.onclick = () => { pestana = b.dataset.pestana; sincronizar(); }));
    sincronizar();
    $('#formAcceso').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(ev.target));
      const error = $('.error'), boton = $('button.principal', ev.target); boton.disabled = true; error.textContent = '';
      try {
        let r;
        if (modo === 'entrar') r = await api('/acceso/entrar', { metodo: 'POST', cuerpo: { email: f.email, contrasena: f.contrasena, dispositivo: (esNativa && localStorage.getItem(CLAVE_DISPOSITIVO)) || undefined } });
        else {
          if (pestana === 'unirse' && !f.codigo) throw new Error('Escribe el código de invitación');
          if (pestana === 'crear' && !f.nombreEmpresa) throw new Error('Escribe el nombre de la empresa');
          r = await api('/acceso/registro', { metodo: 'POST', cuerpo: {
            modo: pestana, email: f.email, contrasena: f.contrasena, nombreCompleto: f.nombreCompleto, dni: f.dni || undefined, aceptaCondiciones: f.aceptaCondiciones === 'on',
            ...(pestana === 'unirse' ? { codigo: f.codigo } : { nombreEmpresa: f.nombreEmpresa, cif: f.cif || undefined }) } });
          localStorage.removeItem(CLAVE_INVITACION);
        }
        guardarToken(r.token);
        await enrutar();
      } catch (e) { error.textContent = textoError(e); } finally { boton.disabled = false; }
    };
  });
}


// ───────── Seguridad: autenticador, recuperar contraseña, cambio obligatorio ─────────
const tarjetaSeguridad = (titulo, cuerpo) => `<div class="tarjeta acceso"><div class="logotipo">🔐</div><h2 class="centro">${titulo}</h2>${cuerpo}</div>`;

function pintarVerificar2fa() {
  mostrar(tarjetaSeguridad('Verificación en dos pasos', `
    <form id="formCodigo">
      <p class="tenue peq">Abre tu app de autenticación (Google Authenticator, Microsoft Authenticator…) y escribe el código de 6 cifras.</p>
      <label id="etiquetaCodigo">Código<input name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="20" required autofocus></label>
      <label class="fila"><input type="checkbox" name="confiar" style="width:auto"> <span class="relleno">Recordar este dispositivo 90 días</span></label>
      <p class="error"></p>
      <button class="boton principal completo">Verificar</button>
    </form>
    <div class="centro margen-arriba"><button class="enlace" id="usarRecuperacion">Usar un código de recuperación</button><br><button class="enlace" id="cancelar2fa">Cancelar</button></div>`), () => {
    let recuperacion = false;
    $('#usarRecuperacion').onclick = () => {
      recuperacion = !recuperacion;
      $('#etiquetaCodigo').firstChild.textContent = recuperacion ? 'Código de recuperación' : 'Código';
      $('#usarRecuperacion').textContent = recuperacion ? 'Usar el código del autenticador' : 'Usar un código de recuperación';
    };
    $('#cancelar2fa').onclick = () => cerrarSesion();
    $('#formCodigo').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target), error = $('.error'), boton = $('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        const r = await api('/2fa/verificar', { metodo: 'POST', cuerpo: { [recuperacion ? 'codigoRecuperacion' : 'codigo']: f.get('codigo').trim(), confiar: f.get('confiar') === 'on' } });
        if (esNativa && r.dispositivo) localStorage.setItem(CLAVE_DISPOSITIVO, r.dispositivo);
        if (recuperacion && r.codigosRestantes <= 3) avisar(`Te quedan ${r.codigosRestantes} códigos de recuperación`, 5000);
        await enrutar();
      } catch (e) { error.textContent = textoError(e); } finally { boton.disabled = false; }
    };
  });
}

async function pintarConfigurar2fa() {
  let datos;
  try { datos = await api('/2fa/preparar', { metodo: 'POST' }); }
  catch (e) { return mostrar(`<div class="tarjeta">${escapar(textoError(e))}</div>`); }
  mostrar(tarjetaSeguridad('Activa el autenticador', `
    <p class="tenue peq">${E.usuario ? '' : 'Los administradores deben proteger su cuenta con un segundo paso. '}1) Instala Google Authenticator o Microsoft Authenticator. 2) Escanea este código QR. 3) Escribe el código que te muestra.</p>
    <div class="centro"><img src="${datos.qr}" alt="Código QR del autenticador" width="220" height="220" style="max-width:100%"></div>
    <p class="tenue peq centro">¿No puedes escanearlo? Clave manual:<br><code class="clave-manual">${escapar(datos.secreto)}</code></p>
    <form id="formActivar"><label>Código de 6 cifras<input name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></label>
      <p class="error"></p><button class="boton principal completo">Activar</button></form>
    <div class="centro margen-arriba"><button class="enlace" id="cancelar2fa">Cancelar</button></div>`), () => {
    $('#cancelar2fa').onclick = () => (E.usuario ? vistaMas() : cerrarSesion());
    $('#formActivar').onsubmit = async (ev) => {
      ev.preventDefault();
      const error = $('.error'), boton = $('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        const r = await api('/2fa/activar', { metodo: 'POST', cuerpo: { codigo: new FormData(ev.target).get('codigo').trim() } });
        mostrarCodigosRecuperacion(r.codigosRecuperacion);
      } catch (e) { error.textContent = textoError(e); } finally { boton.disabled = false; }
    };
  });
}

function mostrarCodigosRecuperacion(codigos) {
  mostrar(tarjetaSeguridad('Guarda tus códigos de recuperación', `
    <p class="tenue peq">Si pierdes el móvil, cada uno de estos códigos te deja entrar <b>una sola vez</b>. Guárdalos en un lugar seguro: no se volverán a mostrar.</p>
    <div class="codigo" style="font-size:1.05rem;line-height:1.8">${codigos.map(escapar).join('<br>')}</div>
    <div class="fila hueco margen-arriba"><button class="boton completo" id="copiarCodigos">Copiar</button><button class="boton completo" id="descargarCodigos">Descargar</button></div>
    <label class="fila margen-arriba"><input type="checkbox" id="guardados" style="width:auto"> <span class="relleno">Ya los he guardado</span></label>
    <button class="boton principal completo margen-arriba" id="continuar" disabled>Continuar</button>`), () => {
    const texto = 'Códigos de recuperación de Jornix\n\n' + codigos.join('\n') + '\n';
    $('#copiarCodigos').onclick = async () => { await navigator.clipboard.writeText(texto).catch(() => {}); avisar('Copiados'); };
    $('#descargarCodigos').onclick = () => guardarArchivo('jornix-codigos-recuperacion.txt', new Blob([texto], { type: 'text/plain' })).catch((e) => avisar(textoError(e)));
    $('#guardados').onchange = (ev) => ($('#continuar').disabled = !ev.target.checked);
    $('#continuar').onclick = () => (E.usuario ? vistaMas() : enrutar());
  });
}

function pintarCambioObligatorio() {
  mostrar(tarjetaSeguridad('Cambia tu contraseña', `
    <p class="tenue peq">Por seguridad, las contraseñas deben tener al menos 12 caracteres. Elige una nueva para seguir.</p>
    <form id="formCambio">
      <label>Contraseña actual<input type="password" name="actual" required autocomplete="current-password"></label>
      <label>Contraseña nueva<input type="password" name="nueva" required minlength="12" maxlength="128" autocomplete="new-password"></label>
      <label>Repite la nueva<input type="password" name="repetir" required minlength="12" maxlength="128" autocomplete="new-password"></label>
      <p class="error"></p><button class="boton principal completo">Cambiar contraseña</button>
    </form><div class="centro margen-arriba"><button class="enlace" id="cancelarCambio">Salir</button></div>`), () => {
    $('#cancelarCambio').onclick = () => cerrarSesion();
    $('#formCambio').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target), error = $('.error'), boton = $('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        if (f.get('nueva') !== f.get('repetir')) throw new Error('Las contraseñas nuevas no coinciden');
        await api('/yo', { metodo: 'PATCH', cuerpo: { contrasenaActual: f.get('actual'), contrasenaNueva: f.get('nueva') } });
        avisar('Contraseña cambiada'); await enrutar();
      } catch (e) { error.textContent = textoError(e); } finally { boton.disabled = false; }
    };
  });
}

function pintarOlvido() {
  mostrar(tarjetaSeguridad('Recuperar contraseña', `
    <form id="formOlvido"><p class="tenue peq">Escribe tu email y te enviaremos un enlace (válido 1 hora) para elegir una contraseña nueva.</p>
      <label>Email<input type="email" name="email" required autocomplete="email"></label>
      <p class="error"></p><button class="boton principal completo">Enviar enlace</button></form>
    <div class="centro margen-arriba"><button class="enlace" id="volver">Volver</button></div>`), () => {
    $('#volver').onclick = () => pintarAcceso();
    $('#formOlvido').onsubmit = async (ev) => {
      ev.preventDefault();
      const error = $('.error'), boton = $('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        const r = await api('/acceso/olvido', { metodo: 'POST', cuerpo: { email: new FormData(ev.target).get('email') } });
        $('#formOlvido').innerHTML = `<p>${escapar(r.mensaje)}</p>`;
      } catch (e) { error.textContent = textoError(e); boton.disabled = false; }
    };
  });
}

function pintarRestablecer(token) {
  history.replaceState(null, '', location.pathname);
  mostrar(tarjetaSeguridad('Elige tu nueva contraseña', `
    <form id="formRestablecer">
      <label>Contraseña nueva <small class="tenue">(12 caracteres o más)</small><input type="password" name="nueva" required minlength="12" maxlength="128" autocomplete="new-password"></label>
      <label>Repítela<input type="password" name="repetir" required minlength="12" maxlength="128" autocomplete="new-password"></label>
      <p class="error"></p><button class="boton principal completo">Guardar contraseña</button>
    </form>`), () => {
    $('#formRestablecer').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target), error = $('.error'), boton = $('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        if (f.get('nueva') !== f.get('repetir')) throw new Error('Las contraseñas no coinciden');
        await api('/acceso/restablecer', { metodo: 'POST', cuerpo: { token, contrasenaNueva: f.get('nueva') } });
        await enrutar(); avisar('Contraseña cambiada. Ya puedes entrar.', 4000);
      } catch (e) { error.textContent = textoError(e); boton.disabled = false; }
    };
  });
}

/** Tarjeta «Seguridad» de la vista Más: autenticador y sesiones abiertas. */
async function pintarSeguridad() {
  const caja = $('#cajaSeguridad'); if (!caja) return;
  const [dosFa, sesiones] = await Promise.all([api('/2fa').catch(() => null), api('/sesiones').catch(() => [])]);
  if (!dosFa) { caja.innerHTML = '<p class="tenue peq">Sin conexión</p>'; return; }
  caja.innerHTML = `
    <div class="elemento"><div class="crece"><div class="titulo">Autenticador (2 pasos)</div>
      <small class="tenue">${dosFa.activo ? `Activado · ${dosFa.codigosRestantes} códigos de recuperación sin usar` : 'Desactivado'}${dosFa.obligatorio ? ' · obligatorio para administradores' : ''}</small></div>
      ${dosFa.activo ? '<button class="boton" id="codigosNuevos">Códigos nuevos</button>' : '<button class="boton principal" id="activar2fa">Activar</button>'}</div>
    ${dosFa.activo && !dosFa.obligatorio ? '<button class="enlace" id="quitar2fa">Desactivar el autenticador</button>' : ''}
    <h3 class="margen-arriba">Sesiones abiertas</h3>
    ${sesiones.map((x) => `<div class="elemento"><div class="crece"><div class="titulo">${x.actual ? 'Este dispositivo' : escapar(nombreDispositivo(x.agente))}</div>
      <small class="tenue">Último uso ${new Date(x.ultimo_uso).toLocaleString('es-ES')} · ${escapar(x.ip || '')}</small></div>
      ${x.actual ? '' : `<button class="boton" data-cerrar="${x.id}">Cerrar</button>`}</div>`).join('')}
    ${sesiones.length > 1 ? '<button class="boton completo" id="cerrarOtras">Cerrar todas las demás</button>' : ''}`;
  const confirmar = (titulo, aceptar) => abrirDialogo(`<h2>${titulo}</h2>
    <label>Contraseña<input type="password" name="contrasena" required autocomplete="current-password"></label>
    <label>Código del autenticador<input name="codigo" inputmode="numeric" autocomplete="one-time-code" required></label>${botonesDialogo()}`,
    async (_b, f) => { await aceptar({ contrasena: f.get('contrasena'), codigo: f.get('codigo').trim() }); });
  if ($('#activar2fa')) $('#activar2fa').onclick = pintarConfigurar2fa;
  if ($('#codigosNuevos')) $('#codigosNuevos').onclick = () => confirmar('Generar códigos de recuperación nuevos', async (c) => {
    const r = await api('/2fa/codigos', { metodo: 'POST', cuerpo: c }); setTimeout(() => mostrarCodigosRecuperacion(r.codigosRecuperacion), 50);
  });
  if ($('#quitar2fa')) $('#quitar2fa').onclick = () => confirmar('Desactivar el autenticador', async (c) => { await api('/2fa/desactivar', { metodo: 'POST', cuerpo: c }); avisar('Autenticador desactivado'); pintarSeguridad(); });
  $$('[data-cerrar]').forEach((b) => (b.onclick = async () => { await api('/sesiones/' + b.dataset.cerrar, { metodo: 'DELETE' }).catch((e) => avisar(textoError(e))); pintarSeguridad(); }));
  if ($('#cerrarOtras')) $('#cerrarOtras').onclick = async () => { await api('/sesiones', { metodo: 'DELETE' }); avisar('Sesiones cerradas'); pintarSeguridad(); };
}
function nombreDispositivo(agente = '') {
  if (/Android/i.test(agente)) return 'Móvil Android';
  if (/iPhone|iPad/i.test(agente)) return 'iPhone / iPad';
  if (/Windows/i.test(agente)) return 'Windows';
  if (/Mac/i.test(agente)) return 'Mac';
  if (/Linux/i.test(agente)) return 'Linux';
  return 'Otro dispositivo';
}

// ───────── Navegación ─────────
let temporizador = null;
function ir(vista) {
  E.vista = vista; clearInterval(temporizador);
  $$('#barraPestanas button').forEach((b) => b.classList.toggle('activo', b.dataset.vista === vista));
  ({ fichar: vistaFichar, historial: vistaHistorial, ausencias: vistaAusencias, archivo: vistaArchivo, mas: vistaMas,
    resumen: vistaResumen, clientes: vistaClientes, sugerencias: vistaSugerencias, actividad: vistaActividad, salud: vistaSalud })[vista]();
  window.scrollTo(0, 0);
}

// ───────── FICHAR ─────────
async function cargarFichaje() {
  let r;
  try { r = await api('/fichaje/hoy'); } catch (e) { if (esErrorDeRed(e)) return; throw e; }
  ponerFichaje(r);
}
function ponerFichaje({ jornadas, pausas }) {
  E.jornadasHoy = jornadas || []; E.pausas = pausas || [];
  E.jornadaAbierta = E.jornadasHoy.find((j) => !j.fin) || null;
  localStorage.setItem(CLAVE_FICHAJE, JSON.stringify({ jornadasHoy: E.jornadasHoy, pausas: E.pausas }));
}

function estadoFichaje() {
  if (!E.jornadaAbierta) return 'fuera';
  return E.pausas.some((p) => p.jornada_id === E.jornadaAbierta.id && !p.fin) ? 'pausa' : 'trabajando';
}

// Aplica un fichaje en local (modo sin conexión)
function aplicarEnLocal(accion, momento) {
  if (accion === 'inicio') { E.jornadaAbierta = { id: 'local-' + momento, inicio: momento, fin: null, origen: 'sin_conexion' }; E.jornadasHoy.push(E.jornadaAbierta); }
  else if (accion === 'pausa') E.pausas.push({ id: 'lp' + momento, jornada_id: E.jornadaAbierta.id, inicio: momento, fin: null });
  else if (accion === 'reanudar') { const p = E.pausas.find((x) => x.jornada_id === E.jornadaAbierta.id && !x.fin); if (p) p.fin = momento; }
  else if (accion === 'fin') { E.pausas.filter((x) => x.jornada_id === E.jornadaAbierta.id && !x.fin).forEach((p) => (p.fin = momento)); E.jornadaAbierta.fin = momento; E.jornadaAbierta = null; }
}

async function fichar(accion) {
  const textos = { inicio: 'Jornada iniciada', pausa: 'Pausa iniciada', reanudar: 'Jornada reanudada', fin: 'Jornada finalizada' };
  if (accion === 'fin' && !confirm('¿Finalizar la jornada de hoy?')) return;
  const momento = new Date().toISOString();
  const enCola = (sufijo) => { guardarCola([...cola(), { accion, momento }]); aplicarEnLocal(accion, momento); avisar(`${textos[accion]} (${sufijo})`); pintarFichar(); };
  if (!navigator.onLine) return enCola('se sincronizará al tener conexión');
  try { ponerFichaje(await api('/fichaje', { metodo: 'POST', cuerpo: { accion } })); }
  catch (e) {
    if (esErrorDeRed(e)) return enCola('sin conexión');
    avisar(textoError(e)); await cargarFichaje(); return pintarFichar();
  }
  if (navigator.vibrate) navigator.vibrate(40);
  avisar(textos[accion]); pintarFichar();
}

async function vistaFichar() {
  const guardado = JSON.parse(localStorage.getItem(CLAVE_FICHAJE) || 'null');
  if (guardado && !E.jornadasHoy.length) { Object.assign(E, guardado); E.jornadaAbierta = E.jornadasHoy.find((j) => !j.fin) || null; }
  pintarFichar();
  await cargarFichaje().catch((e) => avisar(textoError(e)));
  if (E.vista === 'fichar') pintarFichar();
}

function pintarFichar() {
  const estado = estadoFichaje();
  const hoy = inicioDelDia(new Date()).getTime();
  const objetivoMs = (E.empresa?.horas_diarias ?? 8) * 3600000;
  const pendientes = cola().length;
  mostrar(`
  <div class="tarjeta tarjeta-reloj">
    <div class="tenue mayuscula">${formatoFecha(new Date())}</div>
    <div class="estado ${estado}">${{ fuera: 'Sin fichar', trabajando: 'Trabajando', pausa: 'En pausa' }[estado]}</div>
    <div id="cronometro" class="cronometro">00:00:00</div>
    <div class="tenue peq">Trabajado hoy · objetivo ${formatoHM(objetivoMs)}</div>
    <div class="progreso"><div id="barraProgreso"></div></div>
    <div class="acciones">
      ${estado === 'fuera' ? '<button class="boton grande principal" data-accion="inicio">▶ Iniciar jornada</button>' : ''}
      ${estado === 'trabajando' ? '<button class="boton grande alerta" data-accion="pausa">⏸ Pausa</button>' : ''}
      ${estado === 'pausa' ? '<button class="boton grande principal" data-accion="reanudar">▶ Reanudar</button>' : ''}
      ${estado !== 'fuera' ? '<button class="boton grande peligro" data-accion="fin">⏹ Finalizar jornada</button>' : ''}
    </div>
    ${pendientes ? `<p class="peq tenue margen-arriba">⏳ ${pendientes} fichaje(s) pendientes de sincronizar</p>` : ''}
  </div>
  <div class="tarjeta"><h2>Registros de hoy</h2><div id="registrosHoy"></div></div>`, () => {
    $$('[data-accion]').forEach((b) => (b.onclick = () => fichar(b.dataset.accion)));
    const eventos = [];
    E.jornadasHoy.forEach((j) => {
      eventos.push({ momento: j.inicio, texto: '▶ Inicio de jornada', sinConexion: j.origen === 'sin_conexion' });
      if (j.fin) eventos.push({ momento: j.fin, texto: '⏹ Fin de jornada' });
    });
    E.pausas.forEach((p) => { eventos.push({ momento: p.inicio, texto: '⏸ Pausa' }); if (p.fin) eventos.push({ momento: p.fin, texto: '▶ Reanudación' }); });
    const deHoy = eventos.filter((e) => new Date(e.momento).getTime() >= hoy).sort((a, b) => new Date(a.momento) - new Date(b.momento));
    $('#registrosHoy').innerHTML = deHoy.length
      ? deHoy.map((e) => `<div class="elemento"><span>${e.texto} ${e.sinConexion ? '<span class="etiqueta sin_conexion">sin conexión</span>' : ''}</span><b>${formatoHora(e.momento)}</b></div>`).join('')
      : '<div class="vacio">Aún no has fichado hoy</div>';
    const actualizarCronometro = () => {
      const ms = E.jornadasHoy.reduce((a, j) => a + msTrabajados(j, E.pausas, hoy, hoy + DIA_MS), 0);
      const c = $('#cronometro'); if (!c) return;
      c.textContent = formatoHMS(ms);
      $('#barraProgreso').style.width = Math.min(100, (ms / objetivoMs) * 100) + '%';
    };
    actualizarCronometro(); clearInterval(temporizador); temporizador = setInterval(actualizarCronometro, 1000);
  });
}

// ───────── HISTORIAL ─────────
function rangoPeriodo() {
  const ref = new Date(E.historial.referencia);
  if (E.historial.periodo === 'semana') {
    const desde = inicioDelDia(ref); desde.setDate(desde.getDate() - ((desde.getDay() + 6) % 7));
    const hasta = new Date(desde); hasta.setDate(hasta.getDate() + 7);
    return [desde, hasta, `semana del ${formatoFecha(desde, { day: 'numeric', month: 'short' })} al ${formatoFecha(new Date(hasta - 1), { day: 'numeric', month: 'short', year: 'numeric' })}`];
  }
  const desde = new Date(ref.getFullYear(), ref.getMonth(), 1), hasta = new Date(ref.getFullYear(), ref.getMonth() + 1, 1);
  return [desde, hasta, formatoFecha(desde, { month: 'long', year: 'numeric' })];
}

async function vistaHistorial() {
  if (!E.historial.usuarioId) E.historial.usuarioId = E.usuario.id;
  const [desde, hasta, etiqueta] = rangoPeriodo();
  mostrar(`
  <div class="tarjeta">
    ${esAdmin() ? `<label>Empleado<select id="selectorEmpleado"><option value="todos">Todos los empleados</option>${E.miembros.map((m) => `<option value="${m.id}" ${m.id === E.historial.usuarioId ? 'selected' : ''}>${escapar(m.nombre_completo || '(sin nombre)')}</option>`).join('')}</select></label>` : ''}
    <div class="fila">
      <button class="boton icono" id="anterior" aria-label="Anterior">‹</button>
      <div class="segmento"><button data-periodo="semana" class="${E.historial.periodo === 'semana' ? 'activo' : ''}">Semana</button><button data-periodo="mes" class="${E.historial.periodo === 'mes' ? 'activo' : ''}">Mes</button></div>
      <button class="boton icono" id="siguiente" aria-label="Siguiente">›</button>
    </div>
    <div class="etiqueta-periodo">${etiqueta}</div>
    <div class="cifras"><div><span id="cifraTotal">…</span><small>trabajadas</small></div><div><span id="cifraDias">…</span><small>días</small></div><div><span id="cifraSaldo">…</span><small>saldo</small></div></div>
    <div class="fila hueco">
      <button class="boton" id="exportarCsv">Exportar CSV</button>
      <button class="boton" id="exportarPdf">Exportar PDF</button>
      ${esAdmin() ? '<button class="boton" id="anadirJornada">+ Añadir jornada</button>' : ''}
    </div>
  </div>
  <div id="listaHistorial"><div class="tarjeta centro tenue">Cargando…</div></div>`, () => {
    if (E.historial.usuarioId === 'todos' && $('#selectorEmpleado')) $('#selectorEmpleado').value = 'todos';
    $('#selectorEmpleado')?.addEventListener('change', (e) => { E.historial.usuarioId = e.target.value; vistaHistorial(); });
    $$('[data-periodo]').forEach((b) => (b.onclick = () => { E.historial.periodo = b.dataset.periodo; vistaHistorial(); }));
    const desplazar = (n) => { const r = new Date(E.historial.referencia); if (E.historial.periodo === 'semana') r.setDate(r.getDate() + 7 * n); else r.setMonth(r.getMonth() + n); E.historial.referencia = r; vistaHistorial(); };
    $('#anterior').onclick = () => desplazar(-1); $('#siguiente').onclick = () => desplazar(1);
    $('#anadirJornada')?.addEventListener('click', () => editarJornada(null));
  });

  try {
    const usuarioId = E.historial.usuarioId === 'todos' ? null : E.historial.usuarioId;
    const { jornadas, pausas } = await api('/jornadas', { parametros: { desde: desde.toISOString(), hasta: hasta.toISOString(), usuario_id: usuarioId || 'todos' } });
    if (E.vista !== 'historial') return;
    const objetivo = (E.empresa?.horas_diarias ?? 8) * 3600000;
    // Agrupar por día y persona
    const grupos = new Map();
    jornadas.forEach((j) => { const k = `${claveDia(j.inicio)}|${j.usuario_id}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(j); });
    let total = 0;
    const tarjetas = [...grupos.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([k, lista]) => {
      const [dia, usuario] = k.split('|');
      const ms = lista.reduce((a, j) => a + msTrabajados(j, pausas), 0); total += ms;
      const diferencia = ms - objetivo;
      return `<div class="tarjeta"><div class="cabecera-dia"><span>${formatoFecha(dia + 'T12:00')}${!usuarioId ? ` · ${escapar(nombreMiembro(usuario))}` : ''}</span><span>${formatoHM(ms)} <small class="${diferencia < 0 ? 'negativo' : 'positivo'}">${formatoConSigno(diferencia)}</small></span></div>
        ${lista.map((j) => `<div class="elemento ${esAdmin() ? 'dia' : ''}" data-id="${j.id}"><span>${formatoHora(j.inicio)} – ${j.fin ? formatoHora(j.fin) : '<span class="etiqueta trabajando">en curso</span>'}
          <small class="tenue">· pausas ${formatoHM(msEnPausa(j, pausas))}</small> ${j.origen !== 'app' ? `<span class="etiqueta ${j.origen}">${TEXTO_ORIGEN[j.origen]}</span>` : ''}</span>
          ${j.nota ? `<small class="tenue">${escapar(j.nota)}</small>` : ''}${esAdmin() ? '<span>✏️</span>' : ''}</div>`).join('')}</div>`;
    });
    const nDias = new Set(jornadas.map((j) => claveDia(j.inicio) + j.usuario_id)).size;
    $('#cifraTotal').textContent = formatoHM(total); $('#cifraDias').textContent = nDias;
    $('#cifraSaldo').textContent = usuarioId ? formatoConSigno(total - nDias * objetivo) : '—';
    $('#listaHistorial').innerHTML = tarjetas.join('') || '<div class="tarjeta vacio">No hay registros en este periodo</div>';
    if (esAdmin()) $$('.dia[data-id]').forEach((el) => (el.onclick = () => editarJornada(jornadas.find((j) => j.id === el.dataset.id), pausas)));
    $('#exportarCsv').onclick = () => exportarCsv(jornadas, pausas, etiqueta);
    $('#exportarPdf').onclick = () => exportarPdf(jornadas, pausas, etiqueta, usuarioId);
  } catch (e) { $('#listaHistorial').innerHTML = `<div class="tarjeta vacio">${escapar(textoError(e))}</div>`; }
}

function editarJornada(jornada, pausas = []) {
  const minutosPausa = jornada ? Math.round(msEnPausa(jornada, pausas) / 60000) : 0;
  const empleadoPorDefecto = E.historial.usuarioId === 'todos' ? E.usuario.id : E.historial.usuarioId;
  abrirDialogo(`
    <h2>${jornada ? 'Corregir jornada' : 'Añadir jornada'}</h2>
    ${jornada ? `<p class="tenue peq">${escapar(nombreMiembro(jornada.usuario_id))}. Los cambios quedan registrados en la auditoría.</p>` :
      `<label>Empleado<select name="usuario_id">${E.miembros.map((m) => `<option value="${m.id}" ${m.id === empleadoPorDefecto ? 'selected' : ''}>${escapar(m.nombre_completo)}</option>`).join('')}</select></label>`}
    <label>Inicio<input type="datetime-local" name="inicio" required value="${jornada ? aCampoFechaHora(jornada.inicio) : aCampoFechaHora(new Date().setHours(9, 0, 0, 0))}"></label>
    <label>Fin<input type="datetime-local" name="fin" value="${jornada?.fin ? aCampoFechaHora(jornada.fin) : jornada ? '' : aCampoFechaHora(new Date().setHours(17, 0, 0, 0))}"></label>
    ${jornada ? `<p class="tenue peq">Pausas registradas: ${minutosPausa} min</p>` : '<label>Minutos de pausa<input type="number" name="minutos_pausa" min="0" value="0"></label>'}
    <label>Motivo de la corrección<input name="nota" maxlength="160" value="${escapar(jornada?.nota || '')}" ${jornada ? 'required' : ''}></label>
    ${botonesDialogo(jornada ? '<button class="boton peligro" value="borrar" formnovalidate>Borrar</button>' : '')}`,
  async (boton, f) => {
    if (boton === 'borrar') {
      if (!confirm('¿Borrar esta jornada? Quedará constancia en la auditoría.')) return true;
      await api('/jornadas/' + jornada.id, { metodo: 'DELETE' });
    } else {
      const inicio = new Date(f.get('inicio')), fin = f.get('fin') ? new Date(f.get('fin')) : null;
      if (fin && fin < inicio) throw new Error('El fin no puede ser anterior al inicio');
      if (jornada) {
        await api('/jornadas/' + jornada.id, { metodo: 'PATCH', cuerpo: { inicio: inicio.toISOString(), fin: fin?.toISOString() ?? null, nota: f.get('nota') } });
      } else {
        await api('/jornadas', { metodo: 'POST', cuerpo: { usuario_id: f.get('usuario_id'), inicio: inicio.toISOString(), fin: fin?.toISOString() ?? null,
          minutos_pausa: Number(f.get('minutos_pausa') || 0), nota: f.get('nota') || undefined } });
      }
    }
    avisar('Guardado'); vistaHistorial();
  });
}

function filasHistorial(jornadas, pausas) {
  return jornadas.map((j) => ({
    empleado: nombreMiembro(j.usuario_id), dni: E.miembros.find((m) => m.id === j.usuario_id)?.dni || '',
    fecha: new Date(j.inicio).toLocaleDateString('es-ES'), entrada: formatoHora(j.inicio), salida: j.fin ? formatoHora(j.fin) : '',
    pausas: formatoHM(msEnPausa(j, pausas)), total: formatoHM(msTrabajados(j, pausas)), horas: (msTrabajados(j, pausas) / 3600000).toFixed(2).replace('.', ','),
    origen: TEXTO_ORIGEN[j.origen] || 'app', nota: j.nota || '',
  }));
}

const nombreFichero = (etiqueta, extension) => `registro-jornada-${etiqueta.replace(/\s+/g, '-')}.${extension}`;

function exportarCsv(jornadas, pausas, etiqueta) {
  const cabecera = ['Empleado', 'DNI', 'Fecha', 'Entrada', 'Salida', 'Pausas', 'Total', 'Horas', 'Origen', 'Nota'];
  const comillas = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const filas = filasHistorial(jornadas, pausas).map((f) => Object.values(f));
  // BOM para que Excel abra bien las tildes
  const csv = '﻿' + [cabecera, ...filas].map((f) => f.map(comillas).join(';')).join('\r\n');
  guardarArchivo(nombreFichero(etiqueta, 'csv'), new Blob([csv], { type: 'text/csv;charset=utf-8' })).catch((e) => avisar(textoError(e)));
}

function exportarPdf(jornadas, pausas, etiqueta, usuarioId) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const usuarios = usuarioId ? [usuarioId] : [...new Set(jornadas.map((j) => j.usuario_id))];
  if (!usuarios.length) usuarios.push(E.usuario.id);
  usuarios.forEach((u, i) => {
    if (i) doc.addPage();
    const m = E.miembros.find((x) => x.id === u) || E.usuario;
    const suyas = jornadas.filter((j) => j.usuario_id === u);
    doc.setFontSize(15); doc.text('Registro diario de jornada', 40, 50);
    doc.setFontSize(10);
    doc.text(`Empresa: ${E.empresa.nombre}${E.empresa.cif ? ' · CIF ' + E.empresa.cif : ''}`, 40, 72);
    doc.text(`Trabajador/a: ${m.nombre_completo || ''}${m.dni ? ' · DNI ' + m.dni : ''}`, 40, 86);
    doc.text(`Periodo: ${etiqueta}`, 40, 100);
    const filas = filasHistorial(suyas, pausas).map((f) => [f.fecha, f.entrada, f.salida, f.pausas, f.total, f.nota]);
    const total = suyas.reduce((a, j) => a + msTrabajados(j, pausas), 0);
    doc.autoTable({ startY: 115, head: [['Fecha', 'Entrada', 'Salida', 'Pausas', 'Total', 'Observaciones']], body: filas,
      foot: [['', '', '', 'Total', formatoHM(total), '']], styles: { fontSize: 9 }, headStyles: { fillColor: [15, 118, 110] }, footStyles: { fillColor: [226, 232, 240], textColor: 20 } });
    const y = doc.lastAutoTable.finalY + 60;
    doc.text('Firma de la empresa', 60, y); doc.text('Firma del trabajador/a', 340, y);
    doc.line(60, y - 15, 230, y - 15); doc.line(340, y - 15, 510, y - 15);
    doc.setFontSize(8); doc.text(`Generado el ${new Date().toLocaleString('es-ES')} · Art. 34.9 ET: conservar 4 años`, 40, 810);
  });
  guardarArchivo(nombreFichero(etiqueta, 'pdf'), doc.output('blob')).catch((e) => avisar(textoError(e)));
}

// ───────── AUSENCIAS ─────────
async function vistaAusencias() {
  const anio = E.anioAusencias;
  mostrar(`
  <div class="tarjeta">
    <div class="fila"><button class="boton icono" id="anioAnterior" aria-label="Año anterior">‹</button><h2 class="sin-margen">${anio}</h2><button class="boton icono" id="anioSiguiente" aria-label="Año siguiente">›</button></div>
    <div class="cifras margen-arriba"><div><span>${E.empresa.dias_vacaciones}</span><small>días/año</small></div><div><span id="diasUsados">…</span><small>usados</small></div><div><span id="diasLibres">…</span><small>disponibles</small></div></div>
    <button class="boton principal completo" id="solicitarAusencia">+ Solicitar ausencia</button>
  </div>
  ${esAdmin() ? '<div class="tarjeta"><h2>Pendientes de aprobar</h2><div id="listaPendientes"></div></div>' : ''}
  <div class="tarjeta"><h2>${esAdmin() ? 'Todas las ausencias' : 'Mis ausencias'}</h2><div id="listaAusencias">Cargando…</div></div>`, () => {
    $('#anioAnterior').onclick = () => { E.anioAusencias--; vistaAusencias(); };
    $('#anioSiguiente').onclick = () => { E.anioAusencias++; vistaAusencias(); };
    $('#solicitarAusencia').onclick = () => editarAusencia(null);
  });
  let todas;
  try { todas = await api('/ausencias', { parametros: { anio } }); } catch (e) { return ($('#listaAusencias').textContent = textoError(e)); }
  if (E.vista !== 'ausencias') return;
  // El empleado ve sus ausencias y, aparte, las aprobadas de sus compañeros
  const lista = esAdmin() ? todas : todas.filter((a) => a.usuario_id === E.usuario.id);
  const equipo = esAdmin() ? [] : todas.filter((a) => a.usuario_id !== E.usuario.id);
  const diasDelAnio = (a) => diasLaborables(new Date(Math.max(new Date(a.fecha_desde), new Date(`${anio}-01-01`))), new Date(Math.min(new Date(a.fecha_hasta), new Date(`${anio}-12-31`))));
  const usados = todas.filter((a) => a.usuario_id === E.usuario.id && a.tipo === 'vacaciones' && a.estado === 'aprobada').reduce((s, a) => s + diasDelAnio(a), 0);
  $('#diasUsados').textContent = usados; $('#diasLibres').textContent = E.empresa.dias_vacaciones - usados;
  const fila = (a, acciones) => `<div class="elemento"><div class="crece"><div class="titulo">${TIPOS_AUSENCIA[a.tipo]}${esAdmin() ? ' · ' + escapar(nombreMiembro(a.usuario_id)) : ''}</div>
    <small class="tenue">${formatoFecha(a.fecha_desde, { day: 'numeric', month: 'short' })} – ${formatoFecha(a.fecha_hasta, { day: 'numeric', month: 'short', year: 'numeric' })} · ${diasLaborables(a.fecha_desde, a.fecha_hasta)} días lab.${a.nota ? ' · ' + escapar(a.nota) : ''}</small></div>
    ${acciones || `<span class="etiqueta ${a.estado}">${a.estado}</span>`}</div>`;
  if (esAdmin()) {
    const pendientes = lista.filter((a) => a.estado === 'pendiente');
    $('#listaPendientes').innerHTML = pendientes.length ? pendientes.map((a) => fila(a, `<div class="fila hueco"><button class="boton" data-aprobar="${a.id}" aria-label="Aprobar">✓</button><button class="boton" data-rechazar="${a.id}" aria-label="Rechazar">✕</button></div>`)).join('') : '<div class="vacio">Nada pendiente</div>';
    const revisar = async (id, estado) => {
      try { await api('/ausencias/' + id, { metodo: 'PATCH', cuerpo: { estado } }); } catch (e) { return avisar(textoError(e)); }
      avisar(estado === 'aprobada' ? 'Aprobada' : 'Rechazada'); vistaAusencias();
    };
    $$('[data-aprobar]').forEach((b) => (b.onclick = () => revisar(b.dataset.aprobar, 'aprobada')));
    $$('[data-rechazar]').forEach((b) => (b.onclick = () => revisar(b.dataset.rechazar, 'rechazada')));
  }
  $('#listaAusencias').innerHTML = lista.length ? lista.map((a) => `<div data-ausencia="${a.id}">${fila(a)}</div>`).join('') : '<div class="vacio">Sin ausencias este año</div>';
  $$('[data-ausencia]').forEach((el) => { const a = lista.find((x) => x.id === el.dataset.ausencia); if (esAdmin() || a.estado === 'pendiente') el.onclick = () => editarAusencia(a); });
  if (equipo.length) $('#listaAusencias').insertAdjacentHTML('afterend', `<h2 class="margen-arriba">Ausencias del equipo</h2>${equipo.map((a) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(nombreMiembro(a.usuario_id))} · ${TIPOS_AUSENCIA[a.tipo]}</div>
    <small class="tenue">${formatoFecha(a.fecha_desde, { day: 'numeric', month: 'short' })} – ${formatoFecha(a.fecha_hasta, { day: 'numeric', month: 'short' })}</small></div></div>`).join('')}`);
}

function editarAusencia(ausencia) {
  const hoy = claveDia(new Date());
  abrirDialogo(`
    <h2>${ausencia ? 'Ausencia' : 'Solicitar ausencia'}</h2>
    ${esAdmin() && !ausencia ? `<label>Empleado<select name="usuario_id">${E.miembros.map((m) => `<option value="${m.id}" ${m.id === E.usuario.id ? 'selected' : ''}>${escapar(m.nombre_completo)}</option>`).join('')}</select></label>` : ''}
    <label>Tipo<select name="tipo">${Object.entries(TIPOS_AUSENCIA).map(([k, v]) => `<option value="${k}" ${ausencia?.tipo === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="fila hueco"><label>Desde<input type="date" name="fecha_desde" required value="${ausencia?.fecha_desde || hoy}"></label><label>Hasta<input type="date" name="fecha_hasta" required value="${ausencia?.fecha_hasta || hoy}"></label></div>
    ${esAdmin() ? `<label>Estado<select name="estado">${['pendiente', 'aprobada', 'rechazada'].map((s) => `<option ${(ausencia?.estado || 'aprobada') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>` : ''}
    <label>Nota<input name="nota" maxlength="160" value="${escapar(ausencia?.nota || '')}"></label>
    ${botonesDialogo(ausencia ? '<button class="boton peligro" value="borrar" formnovalidate>Borrar</button>' : '')}`,
  async (boton, f) => {
    if (boton === 'borrar') { await api('/ausencias/' + ausencia.id, { metodo: 'DELETE' }); avisar('Borrada'); return vistaAusencias(); }
    if (f.get('fecha_hasta') < f.get('fecha_desde')) throw new Error('La fecha final es anterior a la inicial');
    const datos = { tipo: f.get('tipo'), fecha_desde: f.get('fecha_desde'), fecha_hasta: f.get('fecha_hasta'), nota: f.get('nota') || undefined };
    if (esAdmin()) datos.estado = f.get('estado');
    if (ausencia) await api('/ausencias/' + ausencia.id, { metodo: 'PATCH', cuerpo: datos });
    else await api('/ausencias', { metodo: 'POST', cuerpo: { ...datos, usuario_id: esAdmin() ? f.get('usuario_id') : undefined } });
    avisar(esAdmin() ? 'Guardada' : 'Solicitud enviada'); vistaAusencias();
  });
}

// ───────── NÓMINAS Y DOCUMENTOS ─────────
async function vistaArchivo() {
  const tipo = E.tipoArchivo;
  mostrar(`
  <div class="tarjeta">
    <div class="segmento ancho"><button data-tipo="nomina" class="${tipo === 'nomina' ? 'activo' : ''}">Nóminas</button><button data-tipo="documento" class="${tipo === 'documento' ? 'activo' : ''}">Documentos</button></div>
    <div id="resumenArchivo" class="cifras margen-arriba"></div>
    ${tipo === 'documento' || esAdmin() ? `<button class="boton principal completo" id="subir">+ Subir ${tipo === 'nomina' ? 'nómina' : 'documento'}</button>` : ''}
  </div>
  <div class="tarjeta"><div id="listaArchivos">Cargando…</div></div>`, () => {
    $$('[data-tipo]').forEach((b) => (b.onclick = () => { E.tipoArchivo = b.dataset.tipo; vistaArchivo(); }));
    $('#subir')?.addEventListener('click', () => (tipo === 'nomina' ? subirNomina() : subirDocumento()));
  });
  const prepararBorrado = (ruta, pregunta) => $$('[data-borrar]').forEach((b) => (b.onclick = async () => {
    if (!confirm(pregunta)) return;
    try { await api(ruta + b.dataset.borrar, { metodo: 'DELETE' }); vistaArchivo(); } catch (e) { avisar(textoError(e)); }
  }));
  if (tipo === 'nomina') {
    let nominas;
    try { nominas = await api('/nominas'); } catch (e) { return ($('#listaArchivos').textContent = textoError(e)); }
    if (E.vista !== 'archivo') return;
    const anio = new Date().getFullYear();
    const mias = nominas.filter((n) => n.usuario_id === E.usuario.id && new Date(n.periodo).getFullYear() === anio);
    $('#resumenArchivo').innerHTML = esAdmin()
      ? `<div><span>${nominas.length}</span><small>nóminas</small></div><div><span>${new Set(nominas.map((n) => n.usuario_id)).size}</span><small>empleados</small></div><div><span>${nominas.filter((n) => !n.visto_en).length}</span><small>sin abrir</small></div>`
      : `<div><span>${mias.length}</span><small>en ${anio}</small></div><div><span>${formatoEuros(mias.reduce((a, n) => a + Number(n.bruto || 0), 0))}</span><small>bruto</small></div><div><span>${formatoEuros(mias.reduce((a, n) => a + Number(n.neto || 0), 0))}</span><small>neto</small></div>`;
    $('#listaArchivos').innerHTML = nominas.length ? nominas.map((n) => `<div class="elemento"><div class="crece" data-abrir="${n.id}"><div class="titulo">📄 ${formatoFecha(n.periodo + 'T12:00', { month: 'long', year: 'numeric' })}${esAdmin() ? ' · ' + escapar(nombreMiembro(n.usuario_id)) : ''}</div>
      <small class="tenue">Bruto ${formatoEuros(n.bruto)} · Neto ${formatoEuros(n.neto)}${!n.visto_en ? ' · <b>sin abrir</b>' : ''}</small></div>${esAdmin() ? `<button class="boton" data-borrar="${n.id}" aria-label="Borrar">🗑</button>` : ''}</div>`).join('') : '<div class="vacio">No hay nóminas todavía</div>';
    $$('[data-abrir]').forEach((el) => (el.onclick = async () => {
      const n = nominas.find((x) => x.id === el.dataset.abrir);
      try { await abrirArchivoGuardado(`/nominas/${n.id}/archivo`, `nomina-${n.periodo.slice(0, 7)}.pdf`); } catch (e) { avisar(textoError(e)); }
    }));
    prepararBorrado('/nominas/', '¿Borrar esta nómina?');
  } else {
    let documentos;
    try { documentos = await api('/documentos'); } catch (e) { return ($('#listaArchivos').textContent = textoError(e)); }
    if (E.vista !== 'archivo') return;
    $('#resumenArchivo').innerHTML = `<div><span>${documentos.length}</span><small>documentos</small></div><div><span>${documentos.filter((d) => !d.usuario_id).length}</span><small>de empresa</small></div><div><span>${documentos.filter((d) => d.usuario_id).length}</span><small>personales</small></div>`;
    $('#listaArchivos').innerHTML = documentos.length ? documentos.map((d) => `<div class="elemento"><div class="crece" data-abrir="${d.id}"><div class="titulo">📎 ${escapar(d.titulo)}</div>
      <small class="tenue">${escapar(d.categoria)}${d.fecha_documento ? ' · ' + new Date(d.fecha_documento + 'T12:00').toLocaleDateString('es-ES') : ''} · ${d.usuario_id ? escapar(nombreMiembro(d.usuario_id)) : 'Toda la empresa'}</small></div>
      ${esAdmin() || d.subido_por === E.usuario.id ? `<button class="boton" data-borrar="${d.id}" aria-label="Borrar">🗑</button>` : ''}</div>`).join('') : '<div class="vacio">No hay documentos todavía</div>';
    $$('[data-abrir]').forEach((el) => (el.onclick = () => abrirArchivoGuardado(`/documentos/${el.dataset.abrir}/archivo`).catch((e) => avisar(textoError(e)))));
    prepararBorrado('/documentos/', '¿Borrar este documento?');
  }
}

function subirNomina() {
  const mesAnterior = new Date(); mesAnterior.setMonth(mesAnterior.getMonth() - 1);
  abrirDialogo(`
    <h2>Subir nómina</h2>
    <label>Empleado<select name="usuario_id" required>${E.miembros.filter((m) => m.activo).map((m) => `<option value="${m.id}">${escapar(m.nombre_completo)}</option>`).join('')}</select></label>
    <label>Mes<input type="month" name="mes" required value="${mesAnterior.getFullYear()}-${dosCifras(mesAnterior.getMonth() + 1)}"></label>
    <div class="fila hueco"><label>Bruto (€)<input type="number" name="bruto" step="0.01" min="0"></label><label>Neto (€)<input type="number" name="neto" step="0.01" min="0"></label></div>
    <label>Archivo PDF<input type="file" name="archivo" accept="application/pdf,image/*" required></label>
    ${botonesDialogo()}`,
  async (_b, f) => {
    comprobarSubida(f.get('archivo'));
    await api('/nominas', { metodo: 'POST', cuerpo: f });
    avisar('Nómina subida'); vistaArchivo();
  });
}

function subirDocumento() {
  abrirDialogo(`
    <h2>Subir documento</h2>
    ${esAdmin() ? `<label>Para<select name="usuario_id"><option value="">Toda la empresa</option>${E.miembros.map((m) => `<option value="${m.id}">${escapar(m.nombre_completo)}</option>`).join('')}</select></label>` : '<p class="tenue peq">Justificantes, certificados… Lo verá tu empresa.</p>'}
    <label>Título<input name="titulo" required maxlength="100"></label>
    <label>Categoría<select name="categoria">${CATEGORIAS_DOCUMENTO.map((c) => `<option>${c}</option>`).join('')}</select></label>
    <label>Fecha<input type="date" name="fecha_documento" value="${claveDia(new Date())}"></label>
    <label>Archivo (PDF o imagen)<input type="file" name="archivo" accept="application/pdf,image/*" required></label>
    ${botonesDialogo()}`,
  async (_b, f) => {
    comprobarSubida(f.get('archivo'));
    await api('/documentos', { metodo: 'POST', cuerpo: f });
    avisar('Documento subido'); vistaArchivo();
  });
}

// ───────── MÁS: perfil, empresa, equipo ─────────
async function vistaMas() {
  mostrar(`
  <form class="tarjeta" id="formPerfil">
    <h2>Mi perfil</h2>
    <p class="tenue peq">${escapar(E.usuario.email || '')} · ${esSuperadmin() ? 'Superadministrador' : esAdmin() ? 'Administrador' : 'Empleado'}</p>
    <label>Nombre y apellidos<input name="nombreCompleto" value="${escapar(E.usuario.nombre_completo)}" required></label>
    <label>DNI/NIE<input name="dni" value="${escapar(E.usuario.dni || '')}"></label>
    <details><summary class="enlace">Cambiar contraseña</summary>
      <label>Contraseña actual<input type="password" name="contrasenaActual" autocomplete="current-password"></label>
      <label>Nueva contraseña<input type="password" name="contrasenaNueva" minlength="12" maxlength="128" autocomplete="new-password"></label>
    </details>
    <button class="boton principal margen-arriba">Guardar</button>
  </form>
  ${esAdmin() ? `
  <form class="tarjeta" id="formEmpresa">
    <h2>Empresa</h2>
    <label>Nombre<input name="nombre" value="${escapar(E.empresa.nombre)}" required></label>
    <label>CIF<input name="cif" value="${escapar(E.empresa.cif || '')}"></label>
    <div class="fila hueco"><label>Jornada diaria (h)<input type="number" step="0.25" min="0" max="24" name="horas_diarias" value="${E.empresa.horas_diarias}"></label>
    <label>Vacaciones/año (días lab.)<input type="number" min="0" max="60" name="dias_vacaciones" value="${E.empresa.dias_vacaciones}"></label></div>
    <button class="boton principal">Guardar</button>
  </form>
  <div class="tarjeta">
    <div class="fila"><h2 class="sin-margen">Equipo</h2><button class="boton principal" id="invitar">+ Invitar</button></div>
    <div id="listaEquipo" class="margen-arriba">Cargando…</div>
  </div>
  <div class="tarjeta"><h2>Suscripción</h2><div id="cajaSuscripcion">Cargando…</div></div>
  <div class="tarjeta"><button class="boton completo" id="verAuditoria">Ver auditoría de cambios</button>
    <button class="boton completo margen-arriba" id="verActividad">Ver actividad de la empresa</button>
    <button class="boton completo margen-arriba" id="exportarDatos">Descargar todos los datos de la empresa</button></div>` : ''}
  ${esSuperadmin() ? '' : '<div class="tarjeta"><h2>Mis sugerencias</h2><div id="cajaSugerencias">Cargando…</div></div>'}
  <div class="tarjeta"><h2>Seguridad</h2><div id="cajaSeguridad">Cargando…</div></div>
  <div class="tarjeta"><button class="boton peligro completo" id="salir">Cerrar sesión</button></div>
  <p class="tenue peq centro">Jornix v1.3</p>`, () => {
    $('#formPerfil').onsubmit = async (ev) => {
      ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
      const cuerpo = { nombreCompleto: f.nombreCompleto, dni: f.dni || undefined };
      if (f.contrasenaNueva) Object.assign(cuerpo, { contrasenaActual: f.contrasenaActual, contrasenaNueva: f.contrasenaNueva });
      try {
        const r = await api('/yo', { metodo: 'PATCH', cuerpo });
        E.usuario = r.usuario;
        await cargarMiembros(); avisar(r.contrasenaCambiada ? 'Contraseña cambiada. Las demás sesiones se han cerrado.' : 'Perfil guardado'); vistaMas();
      } catch (e) { avisar(textoError(e)); }
    };
    $('#salir').onclick = () => cerrarSesion();
    pintarSeguridad();
    pintarMisSugerencias();
    if (!esAdmin()) return;
    $('#formEmpresa').onsubmit = async (ev) => {
      ev.preventDefault(); const f = new FormData(ev.target);
      try {
        E.empresa = await api('/empresa', { metodo: 'PATCH', cuerpo: { nombre: f.get('nombre'), cif: f.get('cif') || undefined, horas_diarias: Number(f.get('horas_diarias')), dias_vacaciones: Number(f.get('dias_vacaciones')) } });
        $('#nombreEmpresa').textContent = E.empresa.nombre; avisar('Empresa guardada');
      } catch (e) { avisar(textoError(e)); }
    };
    $('#invitar').onclick = invitar;
    $('#verAuditoria').onclick = mostrarAuditoria;
    $('#verActividad').onclick = () => ir('actividad');
    $('#exportarDatos').onclick = () => abrirArchivoGuardado('/empresa/exportar', 'jornix-datos.json').catch((e) => avisar(textoError(e)));
    pintarSuscripcion();
    pintarEquipo();
  });
}

async function mostrarAuditoria() {
  const filas = await api('/auditoria', { parametros: { limite: 100 } }).catch((e) => (avisar(textoError(e)), null));
  if (!filas) return;
  const persona = (r) => nombreMiembro((r.datos_despues || r.datos_antes)?.usuario_id);
  const describir = (r) => {
    const antes = r.datos_antes || {}, despues = r.datos_despues || {};
    const que = r.tabla === 'pausas' ? 'Pausa' : 'Jornada';
    if (r.accion === 'INSERT') return `${que} creada: ${formatoHora(despues.inicio)}${despues.fin ? '–' + formatoHora(despues.fin) : ''}`;
    if (r.accion === 'DELETE') return `${que} borrada: ${new Date(antes.inicio).toLocaleDateString('es-ES')} ${formatoHora(antes.inicio)}–${formatoHora(antes.fin)}`;
    return `${que} modificada: ${formatoHora(antes.inicio)}–${formatoHora(antes.fin)} → ${formatoHora(despues.inicio)}–${formatoHora(despues.fin)}`;
  };
  // Solo correcciones manuales y borrados; los fichajes normales no aportan
  const cambios = filas.filter((r) => r.accion === 'DELETE' || r.datos_despues?.origen === 'manual');
  abrirDialogo(`<h2>Auditoría de cambios</h2>
    <p class="tenue peq">Correcciones y borrados en el registro de jornada (últimos 100 movimientos).</p>
    <div style="max-height:60vh;overflow:auto">${cambios.length ? cambios.map((r) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(persona(r))}</div>
      <small class="tenue">${escapar(describir(r))}<br>por ${escapar(r.cambiado_por_nombre || 'sistema')} · ${new Date(r.cambiado_en).toLocaleString('es-ES')}${r.datos_despues?.nota ? ' · ' + escapar(r.datos_despues.nota) : ''}</small></div></div>`).join('') : '<div class="vacio">Sin correcciones</div>'}</div>
    <div class="fila hueco margen-arriba"><span class="relleno"></span><button class="boton principal" value="cancelar">Cerrar</button></div>`, async () => true);
}

async function pintarEquipo() {
  await cargarMiembros();
  const estados = await api('/equipo/estado').catch(() => []);
  const estadoDe = (id) => { const s = estados.find((x) => x.usuario_id === id)?.estado || 'fuera'; return [s, { fuera: 'fuera', pausa: 'pausa', trabajando: 'trabajando' }[s]]; };
  $('#listaEquipo').innerHTML = E.miembros.map((m) => { const [clase, texto] = estadoDe(m.id); return `<div class="elemento"><div class="crece"><div class="titulo">${escapar(m.nombre_completo || '(sin nombre)')}</div>
    <small class="tenue">${escapar(m.email || '')} · ${m.rol === 'admin' ? 'Administrador' : 'Empleado'}${m.activo ? '' : ' · desactivado'}</small></div>
    <span class="etiqueta ${clase}">${texto}</span>${m.id !== E.usuario.id ? `<button class="boton" data-miembro="${m.id}" aria-label="Opciones">⋯</button>` : ''}</div>`; }).join('');
  $$('[data-miembro]').forEach((b) => (b.onclick = () => {
    const m = E.miembros.find((x) => x.id === b.dataset.miembro);
    abrirDialogo(`<h2>${escapar(m.nombre_completo)}</h2>
      <label>Rol<select name="rol"><option value="empleado" ${m.rol === 'empleado' ? 'selected' : ''}>Empleado</option><option value="admin" ${m.rol === 'admin' ? 'selected' : ''}>Administrador</option></select></label>
      <label>Estado<select name="activo"><option value="true" ${m.activo ? 'selected' : ''}>Activo</option><option value="false" ${!m.activo ? 'selected' : ''}>Desactivado (baja)</option></select></label>
      <label>Nueva contraseña (opcional)<input type="password" name="contrasena" minlength="12" maxlength="128" autocomplete="new-password"></label>
      ${m.totp_activo ? '<label class="fila"><input type="checkbox" name="restablecer2fa" style="width:auto"> <span class="relleno">Quitar su autenticador (perdió el móvil)</span></label>' : ''}
      <p class="tenue peq">Cambiar la contraseña, el rol o quitar el autenticador cierra todas sus sesiones. Con contraseña nueva, deberá cambiarla al entrar.</p>
      ${m.rol === 'empleado' && m.activo ? '<label class="fila casilla"><input type="checkbox" name="conEscritura"><span>Al «Ver como», permitir cambios (queda registrado)</span></label>' : ''}
      ${botonesDialogo(m.rol === 'empleado' && m.activo ? '<button class="boton" value="verComo" formnovalidate>Ver como</button>' : '')}`, async (boton, f) => {
      if (boton === 'verComo') { setTimeout(() => entrarComo(`/usuarios/${m.id}/entrar-como`, { escritura: f.get('conEscritura') === 'on' }).catch((e) => avisar(textoError(e))), 0); return; }
      await api('/usuarios/' + m.id, { metodo: 'PATCH', cuerpo: { rol: f.get('rol'), activo: f.get('activo') === 'true', contrasena: f.get('contrasena') || undefined, restablecer_2fa: f.get('restablecer2fa') === 'on' || undefined } });
      avisar('Guardado'); pintarEquipo();
    });
  }));
}

async function invitar() {
  abrirDialogo(`<h2>Invitar al equipo</h2><label>Rol<select name="rol"><option value="empleado">Empleado</option><option value="admin">Administrador</option></select></label>
    <label>Email (opcional)<input type="email" name="email" autocomplete="off"></label>
    <p class="tenue peq">Se crea un enlace de un solo uso válido 72 horas; la persona elige su propia contraseña. Si escribes su email, se lo enviamos y solo ese email podrá usarlo.</p>${botonesDialogo()}`, async (_b, f) => {
    const inv = await api('/invitaciones', { metodo: 'POST', cuerpo: { rol: f.get('rol'), email: f.get('email') || undefined } });
    const enlace = `${configuracion.URL_WEB || location.origin + location.pathname}?codigo=${inv.codigo}`;
    setTimeout(() => abrirDialogo(`<h2>Invitación creada</h2>${inv.email ? `<p class="peq tenue">Enviada a ${escapar(inv.email)}.</p>` : ''}
      <p class="peq tenue">Envía este enlace (caduca en 72 horas y solo vale una vez):</p>
      <input readonly value="${escapar(enlace)}" onclick="this.select()">
      <div class="fila hueco margen-arriba"><span class="relleno"></span><button class="boton" value="compartir">Compartir</button><button class="boton principal" value="cancelar">Cerrar</button></div>`,
    async (boton) => {
      const texto = `Únete a ${E.empresa.nombre} en Jornix: ${enlace}`;
      if (boton === 'compartir') {
        if (esNativa) await pluginNativo('Share').share({ text: texto });
        else if (navigator.share) await navigator.share({ text: texto }).catch(() => {});
        else { await navigator.clipboard.writeText(texto); avisar('Copiado'); }
      }
      return true;
    }), 50);
  });
}

// ───────── Avisos (campana), sugerencias y banners ─────────
async function actualizarContadorAvisos() {
  if (!E.sesion || !E.usuario) return;
  try {
    const r = await api('/avisos/contador'); const c = $('#contadorAvisos');
    c.textContent = r.no_leidos > 99 ? '99+' : r.no_leidos; c.hidden = !r.no_leidos;
  } catch { /* sin conexión: se deja el último valor */ }
}

async function abrirAvisos() {
  const r = await api('/avisos').catch((e) => (avisar(textoError(e)), null));
  if (!r) return;
  abrirDialogo(`<h2>Avisos</h2><div style="max-height:60vh;overflow:auto">${r.avisos.length ? r.avisos.map((a) => `
    <div class="elemento ${a.leido_en ? '' : 'sin-leer'}"><div class="crece"><div class="titulo texto-libre">${escapar(a.titulo)}</div>
    <small class="tenue">${escapar(a.texto || '')}${a.texto ? '<br>' : ''}${new Date(a.creado_en).toLocaleString('es-ES')}</small></div></div>`).join('') : '<div class="vacio">Sin avisos</div>'}</div>
    <div class="fila hueco margen-arriba"><span class="relleno"></span><button class="boton principal" value="cancelar">Cerrar</button></div>`, async () => true);
  if (r.no_leidos) { await api('/avisos/leer', { metodo: 'POST', cuerpo: {} }).catch(() => {}); actualizarContadorAvisos(); }
}

function sugerirMejora() {
  abrirDialogo(`<h2>Sugerir una mejora</h2>
    <label>Tipo<select name="tipo"><option value="idea">Una idea nueva</option><option value="mejora">Mejorar algo que ya existe</option><option value="error">Algo no funciona</option></select></label>
    <label>Título<input name="titulo" required minlength="3" maxlength="120"></label>
    <label>Cuéntanos más<textarea name="descripcion" rows="4" required minlength="3" maxlength="4000"></textarea></label>
    <p class="tenue peq">Lo lee el equipo de Jornix y te avisamos aquí cuando lo valoremos.</p>${botonesDialogo()}`, async (_b, f) => {
    await api('/sugerencias', { metodo: 'POST', cuerpo: { tipo: f.get('tipo'), titulo: f.get('titulo').trim(), descripcion: f.get('descripcion').trim(), pantalla: E.vista } });
    avisar('¡Gracias! Hemos recibido tu sugerencia');
  });
}

const ESTADOS_SUGERENCIA = { nueva: 'Nueva', en_estudio: 'En estudio', planificada: 'Planificada', hecha: 'Hecha', descartada: 'Descartada' };
const TIPOS_SUGERENCIA = { idea: 'Idea', mejora: 'Mejora', error: 'Error' };

async function pintarMisSugerencias() {
  const caja = $('#cajaSugerencias'); if (!caja) return;
  const lista = await api('/sugerencias/mias').catch(() => null);
  if (!lista) { caja.innerHTML = '<p class="tenue peq">Sin conexión</p>'; return; }
  caja.innerHTML = lista.length ? lista.map((s) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(s.titulo)}</div>
    <small class="tenue">${TIPOS_SUGERENCIA[s.tipo] || s.tipo} · ${new Date(s.creado_en).toLocaleDateString('es-ES')}${s.respuesta ? '<br>Respuesta: ' + escapar(s.respuesta) : ''}</small></div>
    <span class="etiqueta ${s.estado}">${ESTADOS_SUGERENCIA[s.estado] || s.estado}</span></div>`).join('')
    : '<p class="tenue peq">Aún no has enviado ninguna. Usa el botón 💡 de arriba.</p>';
}

function pintarBanners() {
  const como = $('#bannerComo'), lectura = $('#bannerSoloLectura');
  como.hidden = !E.suplantador;
  if (E.suplantador) como.innerHTML = `<span>👁 Estás viendo la cuenta de <b>${escapar(E.usuario.nombre_completo || E.usuario.email)}</b> (${escapar(E.suplantador.nombre || 'soporte')})</span><button class="chapa" id="salirComo">Salir</button>`;
  if (E.suplantador) $('#salirComo').onclick = salirComo;
  const sl = !E.suplantador && E.empresa?.solo_lectura_efectiva && E.usuario?.rol !== 'superadmin';
  lectura.hidden = !sl;
  if (sl) lectura.textContent = E.empresa.estado === 'prueba' ? 'Tu prueba ha terminado: la cuenta está en solo lectura. Elige un plan para seguir fichando.' : 'Tu cuenta está en solo lectura: puedes consultar tus datos pero no modificarlos. Contacta con el administrador.';
}

/** Entra en la cuenta de otra persona (superadmin → cliente, o administrador → empleado). */
async function entrarComo(ruta, cuerpo) {
  const origen = esNativa ? localStorage.getItem(CLAVE_TOKEN) : null;
  const r = await api(ruta, { metodo: 'POST', cuerpo });
  if (esNativa) { if (origen) localStorage.setItem(CLAVE_TOKEN_ORIGEN, origen); guardarToken(r.token); }
  E.vista = 'fichar'; E.sesion = true;
  await enrutar();
}

async function salirComo() {
  try { await api('/acceso/salir-como', { metodo: 'POST' }); } catch (e) { return avisar(textoError(e)); }
  if (esNativa) { const o = localStorage.getItem(CLAVE_TOKEN_ORIGEN); if (o) localStorage.setItem(CLAVE_TOKEN, o); localStorage.removeItem(CLAVE_TOKEN_ORIGEN); }
  E.vista = 'fichar'; E.suplantador = null;
  await enrutar();
}

/** Pregunta de confirmación (devuelve una promesa con true/false). */
function preguntar(titulo, texto, boton = 'Aceptar') {
  return new Promise((resolver) => {
    let aceptado = false;
    abrirDialogo(`<h2>${titulo}</h2><p>${texto}</p><div class="fila hueco"><span class="relleno"></span>
      <button class="boton" value="cancelar">Cancelar</button><button class="boton peligro" value="ok">${boton}</button></div>`, async () => { aceptado = true; });
    $('#dialogo').addEventListener('close', () => resolver(aceptado), { once: true });
  });
}

// ───────── Tabla reutilizable: lista con búsqueda, orden, selección múltiple, acciones en bloque y exportar ─────────
/**
 * opciones: { id, filas, titulo(f), detalle(f), etiqueta(f), seleccion:Set, acciones:[{clave,texto,peligro}], alAccion(clave, ids),
 *             alAbrir(f), pagina, total, limite, alPagina(n) }
 */
function pintarTabla(caja, o) {
  const ids = o.filas.map((f) => f.id);
  const todas = ids.length && ids.every((i) => o.seleccion.has(i));
  caja.innerHTML = `
    ${o.acciones?.length ? `<div class="fila hueco barra-tabla"><label class="fila casilla sin-margen"><input type="checkbox" id="marcarTodas" ${todas ? 'checked' : ''}><span>${o.seleccion.size ? o.seleccion.size + ' seleccionados' : 'Seleccionar todo'}</span></label>
      <span class="relleno"></span>${o.seleccion.size ? o.acciones.map((a) => `<button class="boton ${a.peligro ? 'peligro' : ''}" data-accion="${a.clave}">${a.texto}</button>`).join('') : ''}</div>` : ''}
    ${o.filas.length ? o.filas.map((f) => `<div class="elemento fila-tabla">
      ${o.acciones?.length ? `<input type="checkbox" class="marca" data-id="${f.id}" ${o.seleccion.has(f.id) ? 'checked' : ''} aria-label="Seleccionar">` : ''}
      <div class="crece abrir" data-id="${f.id}"><div class="titulo">${escapar(o.titulo(f))}</div><small class="tenue">${o.detalle(f)}</small></div>${o.etiqueta ? o.etiqueta(f) : ''}</div>`).join('')
      : '<div class="vacio">Nada que mostrar</div>'}
    ${o.total > o.limite ? `<div class="fila margen-arriba"><button class="boton" id="pagAnterior" ${o.pagina <= 1 ? 'disabled' : ''}>←</button>
      <span class="tenue peq">Página ${o.pagina} de ${Math.ceil(o.total / o.limite)} · ${o.total} en total</span><button class="boton" id="pagSiguiente" ${o.pagina * o.limite >= o.total ? 'disabled' : ''}>→</button></div>` : (o.total != null ? `<p class="tenue peq centro">${o.total} en total</p>` : '')}`;
  $$('.marca', caja).forEach((c) => (c.onchange = () => { c.checked ? o.seleccion.add(c.dataset.id) : o.seleccion.delete(c.dataset.id); pintarTabla(caja, o); }));
  if ($('#marcarTodas', caja)) $('#marcarTodas', caja).onchange = (ev) => { ids.forEach((i) => (ev.target.checked ? o.seleccion.add(i) : o.seleccion.delete(i))); pintarTabla(caja, o); };
  $$('[data-accion]', caja).forEach((b) => (b.onclick = () => o.alAccion(b.dataset.accion, [...o.seleccion])));
  $$('.abrir', caja).forEach((d) => (d.onclick = () => o.alAbrir?.(o.filas.find((f) => f.id === d.dataset.id))));
  if ($('#pagAnterior', caja)) $('#pagAnterior', caja).onclick = () => o.alPagina(o.pagina - 1);
  if ($('#pagSiguiente', caja)) $('#pagSiguiente', caja).onclick = () => o.alPagina(o.pagina + 1);
}

const celdaCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
function exportarTablaCsv(nombre, cabecera, filas) {
  const csv = '\ufeff' + [cabecera, ...filas].map((f) => f.map(celdaCsv).join(';')).join('\r\n');
  return guardarArchivo(`${nombre}-${claveDia(new Date())}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
}
function exportarTablaPdf(nombre, titulo, cabecera, filas) {
  if (!window.jspdf) return avisar('El generador de PDF aún no ha cargado');
  const doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
  doc.setFontSize(14); doc.text(titulo, 14, 16);
  doc.autoTable({ head: [cabecera], body: filas, startY: 22, styles: { fontSize: 8 }, headStyles: { fillColor: [15, 118, 110] } });
  return guardarArchivo(`${nombre}-${claveDia(new Date())}.pdf`, doc.output('blob'));
}

// ───────── SUPERADMIN: resumen, clientes, sugerencias, actividad y salud ─────────
const ESTADOS_CLIENTE = { prueba: 'En prueba', activa: 'Activo', suspendida: 'Suspendido' };
const NOMBRES_PLAN = {};
const etiquetaCliente = (c) => {
  if (c.borrada_en) return '<span class="etiqueta rechazada">Papelera</span>';
  if (c.estado === 'suspendida') return '<span class="etiqueta rechazada">Suspendido</span>';
  if (c.solo_lectura_efectiva) return '<span class="etiqueta pendiente">Solo lectura</span>';
  return `<span class="etiqueta ${c.estado === 'activa' ? 'aprobada' : 'sin_conexion'}">${ESTADOS_CLIENTE[c.estado]}</span>`;
};
const fechaCorta = (d) => (d ? new Date(d).toLocaleDateString('es-ES') : '—');

async function vistaResumen() {
  mostrar('<div class="tarjeta centro tenue">Cargando…</div>');
  let r, s;
  try { [r, s] = await Promise.all([api('/plataforma/resumen'), api('/plataforma/salud')]); }
  catch (e) { return mostrar(`<div class="tarjeta">${escapar(textoError(e))}</div>`); }
  const c = r.clientes;
  mostrar(`
  <div class="tarjeta"><h2>Clientes</h2>
    <div class="cifras cuatro"><div><span>${c.activos}</span><small>Activos</small></div><div><span>${c.en_prueba}</span><small>En prueba</small></div>
      <div><span>${c.solo_lectura}</span><small>Solo lectura</small></div><div><span>${c.suspendidos}</span><small>Suspendidos</small></div></div>
    <p class="tenue peq centro">${r.usuarios} usuarios en total · ingresos del mes: ${r.ingresos_mes_centimos == null ? 'pendiente de conectar Stripe' : formatoEuros(r.ingresos_mes_centimos / 100)}</p></div>
  <div class="tarjeta"><div class="fila"><h2 class="sin-margen">Sugerencias nuevas</h2><button class="boton" data-ir="sugerencias">${r.sugerencias_nuevas} ›</button></div></div>
  <div class="tarjeta"><h2>Pruebas que caducan esta semana</h2>${r.pruebas_que_caducan.length ? r.pruebas_que_caducan.map((p) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(p.nombre)}</div>
    <small class="tenue">Caduca el ${fechaCorta(p.prueba_hasta)}</small></div></div>`).join('') : '<p class="tenue peq">Ninguna.</p>'}</div>
  <div class="tarjeta"><div class="fila"><h2 class="sin-margen">Salud del sistema</h2><span class="etiqueta ${s.semaforo === 'ok' ? 'aprobada' : 'pendiente'}">${s.semaforo === 'ok' ? 'Todo bien' : 'Revisar'}</span></div>
    ${s.avisos.map((a) => `<p class="peq">⚠️ ${escapar(a)}</p>`).join('')}<button class="enlace" data-ir="salud">Ver detalle</button></div>`,
  () => $$('[data-ir]').forEach((b) => (b.onclick = () => ir(b.dataset.ir))));
}

const FILTRO_CLIENTES = { q: '', vista: 'activos', estado: '', orden: 'creado_en', dir: 'desc', pagina: 1, sel: new Set() };

async function vistaClientes() {
  const f = FILTRO_CLIENTES;
  if (!Object.keys(NOMBRES_PLAN).length) (await api('/plataforma/planes').catch(() => [])).forEach((p) => (NOMBRES_PLAN[p.clave] = p.nombre));
  mostrar(`
  <div class="tarjeta">
    <div class="fila"><h2 class="sin-margen">Clientes</h2><button class="boton principal" id="nuevoCliente">+ Nuevo</button></div>
    <input type="search" id="buscarCliente" placeholder="Buscar por nombre o CIF" value="${escapar(f.q)}" class="margen-arriba">
    <div class="segmento ancho margen-arriba" id="vistasCliente">${[['activos', 'Activos'], ['archivados', 'Archivados'], ['papelera', 'Papelera']].map(([k, t]) => `<button data-vista-cliente="${k}" class="${f.vista === k ? 'activo' : ''}">${t}</button>`).join('')}</div>
    <div class="fila hueco margen-arriba">
      <label>Estado<select id="filtroEstado"><option value="">Todos</option>${[['prueba', 'En prueba'], ['activa', 'Activos'], ['suspendida', 'Suspendidos'], ['solo_lectura', 'Solo lectura']].map(([k, t]) => `<option value="${k}" ${f.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Ordenar por<select id="ordenCliente">${[['creado_en', 'Fecha de alta'], ['nombre', 'Nombre'], ['plan', 'Plan'], ['usuarios', 'Usuarios'], ['prueba_hasta', 'Fin de prueba']].map(([k, t]) => `<option value="${k}" ${f.orden === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <button class="boton icono" id="dirCliente" aria-label="Cambiar sentido">${f.dir === 'asc' ? '↑' : '↓'}</button></div>
    <div class="fila hueco"><button class="boton" id="csvClientes">CSV</button><button class="boton" id="pdfClientes">PDF</button></div>
  </div>
  <div class="tarjeta" id="listaClientes">Cargando…</div>`, () => {
    let debounce; let ultimas = [];
    const cargar = async () => {
      const caja = $('#listaClientes');
      try {
        const r = await api('/plataforma/clientes', { parametros: { q: f.q || undefined, vista: f.vista, estado: f.estado || undefined, orden: f.orden, dir: f.dir, pagina: f.pagina, limite: 25 } });
        ultimas = r.filas;
        const acciones = f.vista === 'activos' ? [{ clave: 'archivar', texto: 'Archivar' }, { clave: 'suspender', texto: 'Suspender' }, { clave: 'reactivar', texto: 'Reactivar' }, { clave: 'papelera', texto: 'Papelera', peligro: true }]
          : f.vista === 'archivados' ? [{ clave: 'desarchivar', texto: 'Desarchivar' }, { clave: 'papelera', texto: 'Papelera', peligro: true }] : [{ clave: 'restaurar', texto: 'Restaurar' }];
        pintarTabla(caja, {
          filas: r.filas, seleccion: f.sel, acciones, total: r.total, pagina: r.pagina, limite: r.limite,
          titulo: (c) => c.nombre,
          detalle: (c) => `${NOMBRES_PLAN[c.plan] || c.plan} · ${c.usuarios} usuarios${c.estado === 'prueba' ? ' · prueba hasta ' + fechaCorta(c.prueba_hasta) : ''}`,
          etiqueta: etiquetaCliente,
          alAbrir: (c) => fichaCliente(c.id, cargar),
          alPagina: (n) => { f.pagina = n; cargar(); },
          alAccion: async (accion, idsSel) => {
            if (['papelera', 'suspender'].includes(accion) && !(await preguntar(accion === 'papelera' ? 'Mandar a la papelera' : 'Suspender clientes',
              `${idsSel.length} cliente(s). ${accion === 'suspender' ? 'Sus usuarios no podrán entrar hasta reactivarlos.' : 'Podrás restaurarlos mientras estén en la papelera.'}`, 'Continuar'))) return;
            try { const x = await api('/plataforma/clientes/acciones', { metodo: 'POST', cuerpo: { ids: idsSel, accion } }); f.sel.clear(); avisar(`${x.afectados} cliente(s) actualizados`); cargar(); }
            catch (e) { avisar(textoError(e)); }
          },
        });
      } catch (e) { caja.innerHTML = `<p class="error">${escapar(textoError(e))}</p>`; }
    };
    const filasExport = () => ultimas.map((c) => [c.nombre, c.cif || '', NOMBRES_PLAN[c.plan] || c.plan, ESTADOS_CLIENTE[c.estado], c.solo_lectura_efectiva ? 'sí' : 'no', c.usuarios, fechaCorta(c.prueba_hasta), fechaCorta(c.creado_en)]);
    const cabecera = ['Nombre', 'CIF', 'Plan', 'Estado', 'Solo lectura', 'Usuarios', 'Fin de prueba', 'Alta'];
    $('#buscarCliente').oninput = (ev) => { clearTimeout(debounce); debounce = setTimeout(() => { f.q = ev.target.value; f.pagina = 1; cargar(); }, 300); };
    $$('[data-vista-cliente]').forEach((b) => (b.onclick = () => { f.vista = b.dataset.vistaCliente; f.pagina = 1; f.sel.clear(); vistaClientes(); }));
    $('#filtroEstado').onchange = (ev) => { f.estado = ev.target.value; f.pagina = 1; cargar(); };
    $('#ordenCliente').onchange = (ev) => { f.orden = ev.target.value; cargar(); };
    $('#dirCliente').onclick = (ev) => { f.dir = f.dir === 'asc' ? 'desc' : 'asc'; ev.target.textContent = f.dir === 'asc' ? '↑' : '↓'; cargar(); };
    $('#csvClientes').onclick = () => exportarTablaCsv('clientes', cabecera, filasExport());
    $('#pdfClientes').onclick = () => exportarTablaPdf('clientes', 'Clientes de Jornix', cabecera, filasExport());
    $('#nuevoCliente').onclick = () => nuevoCliente(cargar);
    cargar();
  });
}

function nuevoCliente(alTerminar) {
  const planes = Object.entries(NOMBRES_PLAN);
  abrirDialogo(`<h2>Nuevo cliente</h2>
    <label>Nombre de la empresa<input name="nombre" required maxlength="120"></label>
    <label>CIF<input name="cif" maxlength="20"></label>
    <label>Plan<select name="plan">${planes.map(([k, n]) => `<option value="${k}">${escapar(n)}</option>`).join('')}</select></label>
    <label>Email del administrador<input type="email" name="emailAdmin" required autocomplete="off"></label>
    <label>Nombre del administrador<input name="nombreAdmin" maxlength="120"></label>
    <p class="tenue peq">Le enviamos un enlace de 72 horas para elegir su contraseña. Empieza con 14 días de prueba gratuita.</p>${botonesDialogo()}`, async (_b, f) => {
    const r = await api('/plataforma/clientes', { metodo: 'POST', cuerpo: { nombre: f.get('nombre').trim(), cif: f.get('cif').trim() || undefined, plan: f.get('plan'), emailAdmin: f.get('emailAdmin').trim(), nombreAdmin: f.get('nombreAdmin').trim() || undefined } });
    avisar('Cliente creado e invitación enviada'); alTerminar();
    setTimeout(() => abrirDialogo(`<h2>Invitación enviada</h2><p class="peq tenue">Si el correo no llega, comparte este enlace (vale 72 horas y una sola vez):</p>
      <input readonly value="${escapar(r.enlace)}" onclick="this.select()"><div class="fila hueco margen-arriba"><span class="relleno"></span><button class="boton principal" value="cancelar">Cerrar</button></div>`, async () => true), 50);
  });
}

async function fichaCliente(id, alTerminar) {
  const r = await api('/plataforma/clientes/' + id).catch((e) => (avisar(textoError(e)), null));
  if (!r) return;
  const e = r.empresa;
  abrirDialogo(`<h2>${escapar(e.nombre)}</h2>
    <p class="tenue peq">${r.uso.usuarios} de ${r.uso.limite_usuarios} usuarios · ${(r.uso.almacenamiento_bytes / 1048576).toFixed(1)} MB · alta ${fechaCorta(e.creado_en)}${e.condiciones_aceptadas_en ? ` · condiciones ${escapar(e.condiciones_version)} aceptadas el ${fechaCorta(e.condiciones_aceptadas_en)}` : ''}</p>
    <div class="fila hueco"><label>Plan<select name="plan">${Object.entries(NOMBRES_PLAN).map(([k, n]) => `<option value="${k}" ${e.plan === k ? 'selected' : ''}>${escapar(n)}</option>`).join('')}</select></label>
      <label>Estado<select name="estado">${Object.entries(ESTADOS_CLIENTE).map(([k, n]) => `<option value="${k}" ${e.estado === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <label>Fin de la prueba<input type="date" name="prueba_hasta" value="${e.prueba_hasta ? String(e.prueba_hasta).slice(0, 10) : ''}"></label>
    <label class="fila casilla"><input type="checkbox" name="solo_lectura" ${e.solo_lectura ? 'checked' : ''}><span>Forzar solo lectura (impago u otro motivo)</span></label>
    <label>Notas internas (el cliente no las ve)<textarea name="notas_internas" rows="3" maxlength="2000">${escapar(e.notas_internas || '')}</textarea></label>
    <h3>Usuarios</h3>
    ${r.usuarios.map((u) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(u.nombre_completo || u.email)}</div>
      <small class="tenue">${escapar(u.email)} · ${u.rol === 'admin' ? 'Administrador' : 'Empleado'}${u.activo ? '' : ' · baja'}</small></div>
      ${u.activo ? `<button type="button" class="boton" data-como="${u.id}">Entrar como</button>` : ''}</div>`).join('')}
    <label class="fila casilla margen-arriba"><input type="checkbox" id="comoEscritura"><span>Entrar con permiso de escritura (queda registrado)</span></label>
    <h3>Actividad reciente</h3>
    <div style="max-height:160px;overflow:auto">${r.actividad.length ? r.actividad.map((a) => `<div class="peq"><span class="tenue">${new Date(a.creado_en).toLocaleString('es-ES')}</span> ${escapar(nombreActividad(a.tipo))}${a.usuario ? ' · ' + escapar(a.usuario) : ''}${a.suplantador ? ' (vía ' + escapar(a.suplantador) + ')' : ''}</div>`).join('') : '<p class="tenue peq">Sin actividad.</p>'}</div>
    ${botonesDialogo(e.borrada_en ? '<button class="boton peligro" value="borrar" formnovalidate>Borrar definitivamente</button>' : '')}`, async (boton, f) => {
    if (boton === 'borrar') {
      // La confirmación usa el mismo diálogo, así que se cierra este y se pregunta después
      $('#dialogo').close();
      setTimeout(async () => {
        if (!(await preguntar('Borrado definitivo', `Se borrarán ${escapar(e.nombre)} y todos sus datos (usuarios, fichajes, archivos). No se puede deshacer.`, 'Borrar para siempre'))) return;
        try { await api('/plataforma/clientes/' + id, { metodo: 'DELETE' }); avisar('Cliente borrado'); alTerminar(); } catch (err) { avisar(textoError(err)); }
      }, 50);
      return true;
    }
    await api('/plataforma/clientes/' + id, { metodo: 'PATCH', cuerpo: {
      plan: f.get('plan'), estado: f.get('estado'), prueba_hasta: f.get('prueba_hasta') || undefined,
      solo_lectura: f.get('solo_lectura') === 'on', notas_internas: f.get('notas_internas') } });
    avisar('Cliente guardado'); alTerminar();
  });
  $$('[data-como]').forEach((b) => (b.onclick = async () => {
    try { const escritura = $('#comoEscritura').checked; $('#dialogo').close(); await entrarComo(`/plataforma/clientes/${id}/entrar-como`, { usuario_id: b.dataset.como, escritura }); }
    catch (err) { avisar(textoError(err)); }
  }));
}

async function vistaSugerencias() {
  const filtro = vistaSugerencias.filtro || 'nueva';
  mostrar(`<div class="tarjeta"><h2>Sugerencias</h2><div class="segmento ancho" id="filtroSugerencias">${[['nueva', 'Nuevas'], ['', 'Todas'], ['planificada', 'Planificadas'], ['hecha', 'Hechas']].map(([k, t]) => `<button data-estado="${k}" class="${filtro === k ? 'activo' : ''}">${t}</button>`).join('')}</div></div>
    <div class="tarjeta" id="listaSugerencias">Cargando…</div>`, async () => {
    $$('#filtroSugerencias button').forEach((b) => (b.onclick = () => { vistaSugerencias.filtro = b.dataset.estado; vistaSugerencias(); }));
    const filas = await api('/plataforma/sugerencias', { parametros: { estado: filtro || undefined } }).catch((e) => (avisar(textoError(e)), []));
    $('#listaSugerencias').innerHTML = filas.length ? filas.map((s) => `<div class="elemento"><div class="crece abrir" data-id="${s.id}"><div class="titulo">${escapar(s.titulo)}</div>
      <small class="tenue">${TIPOS_SUGERENCIA[s.tipo]} · ${escapar(s.empresa)} · ${escapar(s.usuario)} · ${fechaCorta(s.creado_en)}${s.pantalla ? ' · desde ' + escapar(s.pantalla) : ''}</small></div>
      <span class="etiqueta ${s.estado}">${ESTADOS_SUGERENCIA[s.estado]}</span></div>`).join('') : '<div class="vacio">Sin sugerencias</div>';
    $$('#listaSugerencias .abrir').forEach((d) => (d.onclick = () => {
      const s = filas.find((x) => x.id === d.dataset.id);
      abrirDialogo(`<h2>${escapar(s.titulo)}</h2><p class="tenue peq">${TIPOS_SUGERENCIA[s.tipo]} · ${escapar(s.empresa)} · ${escapar(s.usuario)}</p><p style="white-space:pre-wrap">${escapar(s.descripcion)}</p>
        <label>Estado<select name="estado">${Object.entries(ESTADOS_SUGERENCIA).map(([k, n]) => `<option value="${k}" ${s.estado === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Respuesta para la persona (le llega como aviso)<textarea name="respuesta" rows="3" maxlength="2000">${escapar(s.respuesta || '')}</textarea></label>${botonesDialogo()}`, async (_b, f) => {
        await api('/plataforma/sugerencias/' + s.id, { metodo: 'PATCH', cuerpo: { estado: f.get('estado'), respuesta: f.get('respuesta').trim() || undefined } });
        avisar('Guardado'); vistaSugerencias();
      });
    }));
  });
}

const ETIQUETAS_ACTIVIDAD = { cliente_creado: 'Cliente creado', cliente_modificado: 'Cliente modificado', entrar_como: 'Entró como otra persona', accion_como: 'Acción viendo otra cuenta',
  inicio_sesion: 'Inicio de sesión', alta_usuario: 'Alta de usuario', cliente_archivar: 'Cliente archivado', cliente_papelera: 'Cliente a la papelera', cliente_suspender: 'Cliente suspendido', usuario_modificado: 'Usuario modificado', invitacion_creada: 'Invitación creada', exportacion_datos: 'Exportación de datos', sugerencia_respondida: 'Sugerencia respondida' };
const nombreActividad = (t) => ETIQUETAS_ACTIVIDAD[t] || t.replace(/_/g, ' ');

/** Actividad: la plataforma ve todo; el administrador del cliente, solo lo de su empresa. */
async function vistaActividad() {
  const plataforma = E.usuario.rol === 'superadmin';
  const f = vistaActividad.filtro || (vistaActividad.filtro = { tipo: '', desde: '', hasta: '', pagina: 1 });
  mostrar(`<div class="tarjeta"><h2>Actividad</h2>
    <div class="fila hueco"><label>Tipo<input id="filtroTipo" value="${escapar(f.tipo)}" placeholder="entrar_como…"></label><label>Desde<input type="date" id="filtroDesde" value="${f.desde}"></label><label>Hasta<input type="date" id="filtroHasta" value="${f.hasta}"></label></div>
    <div class="fila hueco"><button class="boton" id="csvActividad">CSV</button></div></div><div class="tarjeta" id="listaActividad">Cargando…</div>`, async () => {
    let filas = [];
    const cargar = async () => {
      try {
        const r = await api(plataforma ? '/plataforma/actividad' : '/actividad', { parametros: { tipo: f.tipo || undefined, desde: f.desde || undefined, hasta: f.hasta ? f.hasta + 'T23:59:59' : undefined, pagina: f.pagina, limite: 50 } });
        filas = r.filas;
        $('#listaActividad').innerHTML = (filas.length ? filas.map((a) => `<div class="elemento"><div class="crece"><div class="titulo texto-libre">${escapar(nombreActividad(a.tipo))}</div>
          <small class="tenue">${new Date(a.creado_en).toLocaleString('es-ES')}${a.empresa ? ' · ' + escapar(a.empresa) : ''}${a.usuario ? ' · ' + escapar(a.usuario) : ''}${a.suplantador ? ' · vía ' + escapar(a.suplantador) : ''}${a.ip ? ' · ' + escapar(a.ip) : ''}</small></div></div>`).join('') : '<div class="vacio">Sin actividad</div>')
          + `<div class="fila margen-arriba"><button class="boton" id="actAnterior" ${f.pagina <= 1 ? 'disabled' : ''}>←</button><span class="tenue peq">Página ${f.pagina}</span><button class="boton" id="actSiguiente" ${filas.length < r.limite ? 'disabled' : ''}>→</button></div>`;
        $('#actAnterior').onclick = () => { f.pagina--; cargar(); }; $('#actSiguiente').onclick = () => { f.pagina++; cargar(); };
      } catch (e) { $('#listaActividad').innerHTML = `<p class="error">${escapar(textoError(e))}</p>`; }
    };
    const refrescar = () => { f.tipo = $('#filtroTipo').value.trim(); f.desde = $('#filtroDesde').value; f.hasta = $('#filtroHasta').value; f.pagina = 1; cargar(); };
    ['#filtroTipo', '#filtroDesde', '#filtroHasta'].forEach((s) => ($(s).onchange = refrescar));
    $('#csvActividad').onclick = () => exportarTablaCsv('actividad', ['Fecha', 'Tipo', 'Empresa', 'Usuario', 'Vía', 'IP'], filas.map((a) => [new Date(a.creado_en).toLocaleString('es-ES'), a.tipo, a.empresa || '', a.usuario || '', a.suplantador || '', a.ip || '']));
    cargar();
  });
}

async function vistaSalud() {
  mostrar('<div class="tarjeta centro tenue">Cargando…</div>');
  const s = await api('/plataforma/salud').catch((e) => (mostrar(`<div class="tarjeta">${escapar(textoError(e))}</div>`), null));
  if (!s) return;
  const fila = (t, v, bien) => `<div class="elemento"><div class="crece">${t}</div><span class="etiqueta ${bien === false ? 'pendiente' : bien ? 'aprobada' : ''}">${escapar(v)}</span></div>`;
  mostrar(`<div class="tarjeta"><div class="fila"><h2 class="sin-margen">Salud del sistema</h2><span class="etiqueta ${s.semaforo === 'ok' ? 'aprobada' : 'pendiente'}">${s.semaforo === 'ok' ? 'Todo bien' : 'Revisar'}</span></div>
    ${s.avisos.map((a) => `<p class="peq">⚠️ ${escapar(a)}</p>`).join('')}</div>
  <div class="tarjeta">${fila('Base de datos', `${s.base_datos.ms} ms`, s.base_datos.ok && s.base_datos.ms < 1000)}
    ${fila('Accesos fallidos (24 h)', String(s.accesos.fallidos_24h))}${fila('Cuentas bloqueadas ahora', String(s.accesos.bloqueos_activos), s.accesos.bloqueos_activos <= 5)}
    ${fila('Sesiones activas', String(s.sesiones_activas))}${fila('Archivos guardados', (s.almacenamiento.archivos_bytes / 1048576).toFixed(1) + ' MB')}
    ${s.almacenamiento.disco ? fila('Disco libre', `${s.almacenamiento.disco.libre_gb} de ${s.almacenamiento.disco.total_gb} GB`, s.almacenamiento.disco.libre_gb >= 2) : ''}
    ${fila('Copia de seguridad', s.copias === 'sin configurar' ? 'sin configurar' : s.copias ? (s.copias.ok ? 'correcta · ' + new Date(s.copias.ultima).toLocaleString('es-ES') : 'falló') : 'sin datos', s.copias === 'sin configurar' ? undefined : !!s.copias?.ok)}
    ${fila('Correo (SMTP)', s.correo, s.correo === 'configurado')}${fila('Stripe', s.stripe)}
    ${fila('Versión de Node', s.versiones.node)}${fila('Migraciones', `${s.versiones.migraciones} · ${s.versiones.ultima_migracion}`)}</div>`);
}

// ───────── ADMINISTRADOR: suscripción, actividad y exportar datos (dentro de «Más») ─────────
async function pintarSuscripcion() {
  const caja = $('#cajaSuscripcion'); if (!caja) return;
  const s = await api('/suscripcion').catch(() => null);
  if (!s) { caja.innerHTML = '<p class="tenue peq">Sin conexión</p>'; return; }
  const pct = Math.min(100, Math.round((s.uso.usuarios / s.uso.limite_usuarios) * 100));
  const estado = s.solo_lectura ? 'Solo lectura' : s.estado === 'prueba' ? `Prueba gratuita hasta el ${fechaCorta(s.prueba_hasta)}` : 'Activa';
  caja.innerHTML = `<div class="fila"><div><div class="titulo">Plan ${escapar(s.plan.nombre)}</div><small class="tenue">${estado}</small></div><span class="etiqueta ${s.solo_lectura ? 'pendiente' : 'aprobada'}">${s.solo_lectura ? 'Solo lectura' : 'Al día'}</span></div>
    <p class="peq margen-arriba sin-margen">Usuarios: ${s.uso.usuarios} de ${s.uso.limite_usuarios}</p><div class="progreso"><div style="width:${pct}%"></div></div>
    <p class="peq tenue">Archivos: ${(s.uso.almacenamiento_bytes / 1048576).toFixed(1)} MB de ${(s.uso.limite_almacenamiento_bytes / 1048576).toFixed(0)} MB · ${formatoEuros(s.plan.precio_centimos / 100)}/${s.plan.periodicidad === 'mes' ? 'mes' : 'año'} IVA incluido</p>
    <p class="tenue peq">Para cambiar de plan o pagar, escríbenos: pronto podrás hacerlo desde aquí.</p>`;
}

// ───────── Arranque de la parte de plataforma ─────────
setInterval(actualizarContadorAvisos, 60000);
$('#botonAvisos').onclick = abrirAvisos;
$('#botonSugerir').onclick = sugerirMejora;
$('#botonPerfil').onclick = () => ir('mas');

// ───────── PWA: instalación y service worker ─────────
let avisoInstalacion = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); avisoInstalacion = e; $('#botonInstalar').hidden = false; });
$('#botonInstalar').addEventListener('click', async () => {
  if (!avisoInstalacion) return;
  avisoInstalacion.prompt(); await avisoInstalacion.userChoice; avisoInstalacion = null; $('#botonInstalar').hidden = true;
});
if ('serviceWorker' in navigator && !esNativa && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

arrancar().catch((e) => mostrar(`<div class="tarjeta">${escapar(textoError(e))}</div>`));
