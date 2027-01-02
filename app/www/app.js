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

const leerCookie = (nombre) => document.cookie.split('; ').map((cookie) => cookie.split('=')).find(([clave]) => clave === nombre)?.[1];

class ErrorApi extends Error { constructor(mensaje, estado) { super(mensaje); this.estado = estado; } }

/** Llama a la API. cuerpo puede ser un objeto (JSON) o un FormData. */
async function api(ruta, { metodo = 'GET', cuerpo, parametros, crudo } = {}) {
  const url = new URL(URL_API + ruta, location.href);
  if (parametros) Object.entries(parametros).forEach(([clave, valor]) => valor != null && url.searchParams.set(clave, valor));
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
  if (res.status === 401 && ESTADO.sesion && !ruta.startsWith('/acceso/')) { cerrarSesion(true); throw new ErrorApi('Tu sesión ha caducado', 401); }
  if (!res.ok) {
    let mensaje = res.statusText;
    try { const cuerpoError = await res.json(); mensaje = Array.isArray(cuerpoError.message) ? cuerpoError.message[0] : cuerpoError.message || mensaje; } catch {}
    // El servidor exige un paso de seguridad pendiente (código del autenticador, activarlo o cambiar la contraseña)
    if (res.status === 403 && /^(Falta el código|Debes activar|Debes cambiar)/.test(mensaje) && ESTADO.sesion) { ESTADO.sesion = false; enrutar(); }
    throw new ErrorApi(mensaje, res.status);
  }
  if (crudo) return res;
  return res.status === 204 ? null : res.json();
}

// ───────── Utilidades ─────────
const seleccionar = (texto, elemento = document) => elemento.querySelector(texto);
const seleccionarTodos = (texto, elemento = document) => [...elemento.querySelectorAll(texto)];
const escapar = (texto) => String(texto ?? '').replace(/[&<>"']/g, (caracter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[caracter]));
const dosCifras = (numero) => String(numero).padStart(2, '0');
const esNativa = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const DIA_MS = 86400000;
// Plugins nativos de Capacitor (solo en la app Android)
const pluginNativo = (nombre) => window.Capacitor?.Plugins?.[nombre] || window.Capacitor.registerPlugin(nombre);
const TIPOS_AUSENCIA = { vacaciones: 'Vacaciones', asuntos: 'Asuntos propios', baja: 'Baja médica', permiso: 'Permiso retribuido', festivo: 'Festivo' };
const CATEGORIAS_DOCUMENTO = ['Contrato', 'Certificado', 'Justificante', 'Formación', 'Política interna', 'Otros'];
const TEXTO_ORIGEN = { app: '', sin_conexion: 'sin conexión', manual: 'manual' };

const formatoHM = (milisegundos) => { const minutos = Math.round(Math.max(0, milisegundos) / 60000); return `${Math.floor(minutos / 60)}h ${dosCifras(minutos % 60)}m`; };
const formatoHMS = (milisegundos) => { const segundos = Math.floor(Math.max(0, milisegundos) / 1000); return `${dosCifras(Math.floor(segundos / 3600))}:${dosCifras(Math.floor(segundos / 60) % 60)}:${dosCifras(segundos % 60)}`; };
const formatoConSigno = (milisegundos) => (milisegundos < 0 ? '−' : '+') + formatoHM(Math.abs(milisegundos));
const formatoHora = (fecha) => (fecha ? new Date(fecha).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '—');
const formatoFecha = (fecha, opciones = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(fecha).toLocaleDateString('es-ES', opciones);
const formatoEuros = (numero) => (numero == null ? '—' : Number(numero).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }));
const claveDia = (fecha) => { fecha = new Date(fecha); return `${fecha.getFullYear()}-${dosCifras(fecha.getMonth() + 1)}-${dosCifras(fecha.getDate())}`; };
const inicioDelDia = (fecha) => { fecha = new Date(fecha); fecha.setHours(0, 0, 0, 0); return fecha; };
const aCampoFechaHora = (fecha) => { fecha = new Date(fecha); return `${claveDia(fecha)}T${dosCifras(fecha.getHours())}:${dosCifras(fecha.getMinutes())}`; };

function avisar(mensaje, milisegundos = 2600) {
  const elementoAviso = seleccionar('#avisoFlotante'); elementoAviso.textContent = mensaje; elementoAviso.hidden = false;
  clearTimeout(avisar._t); avisar._t = setTimeout(() => (elementoAviso.hidden = true), milisegundos);
}
const textoError = (error) => error?.message || String(error);
const esErrorDeRed = (error) => error?.estado === 0;

// Días laborables (L-V) entre dos fechas, ambas incluidas
function diasLaborables(desde, hasta) {
  let dias = 0;
  for (let fecha = inicioDelDia(desde); fecha <= inicioDelDia(hasta); fecha = new Date(fecha.getTime() + DIA_MS)) {
    const diaSemana = fecha.getDay(); if (diaSemana !== 0 && diaSemana !== 6) dias++;
  }
  return dias;
}

// Trabajo efectivo de una jornada (ms), opcionalmente recortado a un intervalo
function msTrabajados(jornada, pausas, recorteDesde = null, recorteHasta = null) {
  const ahora = Date.now();
  const recortar = (inicio, fin) => {
    let inicioMs = new Date(inicio).getTime(), finMs = fin ? new Date(fin).getTime() : ahora;
    if (recorteDesde) inicioMs = Math.max(inicioMs, recorteDesde); if (recorteHasta) finMs = Math.min(finMs, recorteHasta);
    return Math.max(0, finMs - inicioMs);
  };
  const total = recortar(jornada.inicio, jornada.fin);
  const enPausa = pausas.filter((pausa) => pausa.jornada_id === jornada.id).reduce((acumulado, pausa) => acumulado + recortar(pausa.inicio, pausa.fin), 0);
  return Math.max(0, total - enPausa);
}
const msEnPausa = (jornada, pausas) => pausas.filter((pausa) => pausa.jornada_id === jornada.id)
  .reduce((acumulado, pausa) => acumulado + ((pausa.fin ? new Date(pausa.fin) : Date.now()) - new Date(pausa.inicio)), 0);

// ───────── Estado ─────────
const ESTADO = {
  sesion: false, usuario: null, empresa: null, suplantador: null, miembros: [],
  vista: 'fichar', jornadaAbierta: null, pausas: [], jornadasHoy: [],
  historial: { periodo: 'semana', referencia: new Date(), usuarioId: null },
  anioAusencias: new Date().getFullYear(), tipoArchivo: 'nomina',
};
const esAdmin = () => ESTADO.usuario?.rol === 'admin';
const nombreMiembro = (id) => ESTADO.miembros.find((miembro) => miembro.id === id)?.nombre_completo || (id === ESTADO.usuario?.id ? ESTADO.usuario.nombre_completo : '—');

// ───────── Diálogo genérico ─────────
function abrirDialogo(html, alEnviar) {
  const dialogo = seleccionar('#dialogo'), form = seleccionar('#formDialogo');
  form.innerHTML = html;
  form.onsubmit = async (evento) => {
    const boton = evento.submitter?.value;
    if (boton === 'cancelar') return;
    evento.preventDefault();
    const error = seleccionar('.error', form);
    try {
      seleccionarTodos('button', form).forEach((boton) => (boton.disabled = true));
      const mantener = await alEnviar(boton, new FormData(form), form);
      if (mantener !== true) dialogo.close();
    } catch (fallo) { if (error) error.textContent = textoError(fallo); else avisar(textoError(fallo)); }
    finally { seleccionarTodos('button', form).forEach((boton) => (boton.disabled = false)); }
  };
  dialogo.showModal();
}
const botonesDialogo = (extra = '') => `<p class="error"></p><div class="fila hueco">${extra}<span class="relleno"></span>
  <button class="boton" value="cancelar" formnovalidate>Cancelar</button><button class="boton principal" value="guardar">Guardar</button></div>`;

// ───────── Archivos: descargar / compartir ─────────
async function guardarArchivo(nombre, blob) {
  if (esNativa) {
    const Filesystem = pluginNativo('Filesystem'), Share = pluginNativo('Share');
    const datos = await new Promise((resolver) => { const lector = new FileReader(); lector.onload = () => resolver(String(lector.result).split(',')[1]); lector.readAsDataURL(blob); });
    const res = await Filesystem.writeFile({ path: nombre, data: datos, directory: 'CACHE' });
    await Share.share({ title: nombre, url: res.uri, dialogTitle: 'Guardar o enviar' });
    return;
  }
  const url = URL.createObjectURL(blob);
  const enlace = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(enlace); enlace.click(); enlace.remove();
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
const guardarCola = (colaNueva) => localStorage.setItem(CLAVE_COLA, JSON.stringify(colaNueva));
async function vaciarCola() {
  const colaPendiente = cola(); if (!colaPendiente.length || !navigator.onLine || !ESTADO.sesion) return;
  while (colaPendiente.length) {
    const fichaje = colaPendiente[0];
    try { await api('/fichaje', { metodo: 'POST', cuerpo: { accion: fichaje.accion, momento: fichaje.momento } }); }
    catch (error) { if (esErrorDeRed(error)) return; avisar(`Fichaje sin conexión descartado: ${textoError(error)}`, 5000); }
    colaPendiente.shift(); guardarCola(colaPendiente);
  }
  avisar('Fichajes sin conexión sincronizados');
  await cargarFichaje(); if (ESTADO.vista === 'fichar') pintarFichar();
}
function actualizarConexion() { seleccionar('#avisoSinConexion').hidden = navigator.onLine; if (navigator.onLine) vaciarCola(); }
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
function guardarToken(token) { if (esNativa && token) localStorage.setItem(CLAVE_TOKEN, token); }

function cerrarSesion(caducada = false) {
  if (!caducada) api('/acceso/salir', { metodo: 'POST' }).catch(() => {});
  [CLAVE_TOKEN, CLAVE_TOKEN_ORIGEN, CLAVE_PERFIL, CLAVE_FICHAJE].forEach((clave) => localStorage.removeItem(clave));
  Object.assign(ESTADO, { sesion: false, usuario: null, empresa: null, suplantador: null, miembros: [], jornadasHoy: [], pausas: [], jornadaAbierta: null, vista: 'fichar' });
  clearInterval(temporizador);
  pintarAcceso();
  if (caducada) avisar('Tu sesión ha caducado. Vuelve a entrar.');
}

async function enrutar() {
  if (esNativa && !localStorage.getItem(CLAVE_TOKEN)) return pintarAcceso();
  let perfilPropio;
  try { perfilPropio = await api('/yo'); }
  catch (error) {
    if (error.estado === 401) return pintarAcceso();
    if (!esErrorDeRed(error)) return mostrar(`<div class="tarjeta">${escapar(textoError(error))}</div>`);
    const guardado = JSON.parse(localStorage.getItem(CLAVE_PERFIL) || 'null');
    if (guardado) { ESTADO.sesion = true; Object.assign(ESTADO, guardado); return iniciarApp(); }
    return mostrar(`<div class="tarjeta centro">Sin conexión. Vuelve a intentarlo cuando tengas red.</div>`);
  }
  ESTADO.sesion = true; ESTADO.usuario = null;
  // Pasos de seguridad pendientes antes de dejar entrar
  if (perfilPropio.fase === 'pendiente_2fa') return pintarVerificar2fa();
  if (perfilPropio.fase === 'configurar_2fa') return pintarConfigurar2fa();
  if (perfilPropio.debeCambiarContrasena) return pintarCambioObligatorio();
  ESTADO.usuario = perfilPropio.usuario; ESTADO.empresa = perfilPropio.empresa; ESTADO.suplantador = perfilPropio.suplantador || null;
  await cargarMiembros();
  // Al ver la cuenta de otra persona no se guarda nada en el dispositivo
  if (!ESTADO.suplantador) localStorage.setItem(CLAVE_PERFIL, JSON.stringify({ usuario: ESTADO.usuario, empresa: ESTADO.empresa, miembros: ESTADO.miembros }));
  iniciarApp();
}

async function cargarMiembros() {
  ESTADO.miembros = await api('/usuarios').catch(() => ESTADO.miembros);
}

const PESTANAS = {
  equipo: [['fichar', '⏱', 'Fichar'], ['historial', '📊', 'Historial'], ['ausencias', '🏖', 'Ausencias'], ['archivo', '📁', 'Nóminas'], ['mas', '☰', 'Más']],
  plataforma: [['resumen', '🏠', 'Resumen'], ['clientes', '🏢', 'Clientes'], ['sugerencias', '💡', 'Ideas'], ['actividad', '🧾', 'Actividad'], ['salud', '🩺', 'Salud']],
};
const VISTAS_PLATAFORMA = ['resumen', 'clientes', 'sugerencias', 'actividad', 'salud', 'mas'];
const esSuperadmin = () => ESTADO.usuario?.rol === 'superadmin';

function iniciarApp() {
  const plataforma = esSuperadmin();
  seleccionar('#nombreEmpresa').textContent = plataforma ? 'Plataforma' : ESTADO.empresa?.nombre || '';
  // La barra inferior depende del rol: la plataforma ve otras pantallas que el equipo de un cliente
  seleccionar('#barraPestanas').innerHTML = PESTANAS[plataforma ? 'plataforma' : 'equipo'].map(([vista, icono, texto]) => `<button data-vista="${vista}"><span>${icono}</span>${texto}</button>`).join('');
  seleccionarTodos('#barraPestanas button').forEach((boton) => (boton.onclick = () => irAVista(boton.dataset.vista)));
  if (plataforma && !VISTAS_PLATAFORMA.includes(ESTADO.vista)) ESTADO.vista = 'resumen';
  if (!plataforma && (!PESTANAS.equipo.some(([vista]) => vista === ESTADO.vista) && !['actividad'].includes(ESTADO.vista))) ESTADO.vista = 'fichar';
  if (!plataforma) vaciarCola();
  actualizarContadorAvisos();
  irAVista(ESTADO.vista);
}

function mostrar(html, despues) {
  const dentro = !!ESTADO.usuario;
  seleccionar('#barraPestanas').hidden = !dentro;
  seleccionar('#botonAvisos').hidden = !dentro;
  seleccionar('#botonSugerir').hidden = !dentro || esSuperadmin();
  seleccionar('#botonPerfil').hidden = !dentro || !esSuperadmin();
  pintarBanners();
  seleccionar('#principal').innerHTML = html;
  if (despues) despues();
}

// ───────── Pantalla de acceso ─────────
function pintarAcceso(modo = 'entrar') {
  seleccionar('#nombreEmpresa').textContent = '';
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
    seleccionarTodos('[data-modo]').forEach((boton) => (boton.onclick = () => pintarAcceso(boton.dataset.modo)));
    if (seleccionar('#olvido')) seleccionar('#olvido').onclick = pintarOlvido;
    let pestana = invitacion ? 'unirse' : 'crear';
    const sincronizar = () => {
      seleccionarTodos('#segmentoAlta button').forEach((boton) => boton.classList.toggle('activo', boton.dataset.pestana === pestana));
      seleccionarTodos('[data-solo]').forEach((elemento) => (elemento.hidden = elemento.dataset.solo !== pestana));
      if (seleccionar('#ayudaAlta')) seleccionar('#ayudaAlta').textContent = pestana === 'unirse' ? 'Usa el código que te ha enviado tu empresa.' : 'Da de alta tu empresa; serás su administrador e invitarás a tu equipo.';
    };
    seleccionarTodos('#segmentoAlta button').forEach((boton) => (boton.onclick = () => { pestana = boton.dataset.pestana; sincronizar(); }));
    sincronizar();
    seleccionar('#formAcceso').onsubmit = async (evento) => {
      evento.preventDefault();
      const campos = Object.fromEntries(new FormData(evento.target));
      const error = seleccionar('.error'), boton = seleccionar('button.principal', evento.target); boton.disabled = true; error.textContent = '';
      try {
        let resultado;
        if (modo === 'entrar') resultado = await api('/acceso/entrar', { metodo: 'POST', cuerpo: { email: campos.email, contrasena: campos.contrasena, dispositivo: (esNativa && localStorage.getItem(CLAVE_DISPOSITIVO)) || undefined } });
        else {
          if (pestana === 'unirse' && !campos.codigo) throw new Error('Escribe el código de invitación');
          if (pestana === 'crear' && !campos.nombreEmpresa) throw new Error('Escribe el nombre de la empresa');
          resultado = await api('/acceso/registro', { metodo: 'POST', cuerpo: {
            modo: pestana, email: campos.email, contrasena: campos.contrasena, nombreCompleto: campos.nombreCompleto, dni: campos.dni || undefined, aceptaCondiciones: campos.aceptaCondiciones === 'on',
            ...(pestana === 'unirse' ? { codigo: campos.codigo } : { nombreEmpresa: campos.nombreEmpresa, cif: campos.cif || undefined }) } });
          localStorage.removeItem(CLAVE_INVITACION);
        }
        guardarToken(resultado.token);
        await enrutar();
      } catch (fallo) { error.textContent = textoError(fallo); } finally { boton.disabled = false; }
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
    seleccionar('#usarRecuperacion').onclick = () => {
      recuperacion = !recuperacion;
      seleccionar('#etiquetaCodigo').firstChild.textContent = recuperacion ? 'Código de recuperación' : 'Código';
      seleccionar('#usarRecuperacion').textContent = recuperacion ? 'Usar el código del autenticador' : 'Usar un código de recuperación';
    };
    seleccionar('#cancelar2fa').onclick = () => cerrarSesion();
    seleccionar('#formCodigo').onsubmit = async (evento) => {
      evento.preventDefault();
      const formulario = new FormData(evento.target), error = seleccionar('.error'), boton = seleccionar('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        const resultado = await api('/2fa/verificar', { metodo: 'POST', cuerpo: { [recuperacion ? 'codigoRecuperacion' : 'codigo']: formulario.get('codigo').trim(), confiar: formulario.get('confiar') === 'on' } });
        if (esNativa && resultado.dispositivo) localStorage.setItem(CLAVE_DISPOSITIVO, resultado.dispositivo);
        if (recuperacion && resultado.codigosRestantes <= 3) avisar(`Te quedan ${resultado.codigosRestantes} códigos de recuperación`, 5000);
        await enrutar();
      } catch (fallo) { error.textContent = textoError(fallo); } finally { boton.disabled = false; }
    };
  });
}

async function pintarConfigurar2fa() {
  let datos;
  try { datos = await api('/2fa/preparar', { metodo: 'POST' }); }
  catch (fallo) { return mostrar(`<div class="tarjeta">${escapar(textoError(fallo))}</div>`); }
  mostrar(tarjetaSeguridad('Activa el autenticador', `
    <p class="tenue peq">${ESTADO.usuario ? '' : 'Los administradores deben proteger su cuenta con un segundo paso. '}1) Instala Google Authenticator o Microsoft Authenticator. 2) Escanea este código QR. 3) Escribe el código que te muestra.</p>
    <div class="centro"><img src="${datos.qr}" alt="Código QR del autenticador" width="220" height="220" style="max-width:100%"></div>
    <p class="tenue peq centro">¿No puedes escanearlo? Clave manual:<br><code class="clave-manual">${escapar(datos.secreto)}</code></p>
    <form id="formActivar"><label>Código de 6 cifras<input name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></label>
      <p class="error"></p><button class="boton principal completo">Activar</button></form>
    <div class="centro margen-arriba"><button class="enlace" id="cancelar2fa">Cancelar</button></div>`), () => {
    seleccionar('#cancelar2fa').onclick = () => (ESTADO.usuario ? vistaMas() : cerrarSesion());
    seleccionar('#formActivar').onsubmit = async (evento) => {
      evento.preventDefault();
      const error = seleccionar('.error'), boton = seleccionar('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        const resultado = await api('/2fa/activar', { metodo: 'POST', cuerpo: { codigo: new FormData(evento.target).get('codigo').trim() } });
        mostrarCodigosRecuperacion(resultado.codigosRecuperacion);
      } catch (fallo) { error.textContent = textoError(fallo); } finally { boton.disabled = false; }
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
    seleccionar('#copiarCodigos').onclick = async () => { await navigator.clipboard.writeText(texto).catch(() => {}); avisar('Copiados'); };
    seleccionar('#descargarCodigos').onclick = () => guardarArchivo('jornix-codigos-recuperacion.txt', new Blob([texto], { type: 'text/plain' })).catch((error) => avisar(textoError(error)));
    seleccionar('#guardados').onchange = (evento) => (seleccionar('#continuar').disabled = !evento.target.checked);
    seleccionar('#continuar').onclick = () => (ESTADO.usuario ? vistaMas() : enrutar());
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
    seleccionar('#cancelarCambio').onclick = () => cerrarSesion();
    seleccionar('#formCambio').onsubmit = async (evento) => {
      evento.preventDefault();
      const formulario = new FormData(evento.target), error = seleccionar('.error'), boton = seleccionar('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        if (formulario.get('nueva') !== formulario.get('repetir')) throw new Error('Las contraseñas nuevas no coinciden');
        await api('/yo', { metodo: 'PATCH', cuerpo: { contrasenaActual: formulario.get('actual'), contrasenaNueva: formulario.get('nueva') } });
        avisar('Contraseña cambiada'); await enrutar();
      } catch (fallo) { error.textContent = textoError(fallo); } finally { boton.disabled = false; }
    };
  });
}

function pintarOlvido() {
  mostrar(tarjetaSeguridad('Recuperar contraseña', `
    <form id="formOlvido"><p class="tenue peq">Escribe tu email y te enviaremos un enlace (válido 1 hora) para elegir una contraseña nueva.</p>
      <label>Email<input type="email" name="email" required autocomplete="email"></label>
      <p class="error"></p><button class="boton principal completo">Enviar enlace</button></form>
    <div class="centro margen-arriba"><button class="enlace" id="volver">Volver</button></div>`), () => {
    seleccionar('#volver').onclick = () => pintarAcceso();
    seleccionar('#formOlvido').onsubmit = async (evento) => {
      evento.preventDefault();
      const error = seleccionar('.error'), boton = seleccionar('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        const resultado = await api('/acceso/olvido', { metodo: 'POST', cuerpo: { email: new FormData(evento.target).get('email') } });
        seleccionar('#formOlvido').innerHTML = `<p>${escapar(resultado.mensaje)}</p>`;
      } catch (fallo) { error.textContent = textoError(fallo); boton.disabled = false; }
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
    seleccionar('#formRestablecer').onsubmit = async (evento) => {
      evento.preventDefault();
      const formulario = new FormData(evento.target), error = seleccionar('.error'), boton = seleccionar('button.principal'); boton.disabled = true; error.textContent = '';
      try {
        if (formulario.get('nueva') !== formulario.get('repetir')) throw new Error('Las contraseñas no coinciden');
        await api('/acceso/restablecer', { metodo: 'POST', cuerpo: { token, contrasenaNueva: formulario.get('nueva') } });
        await enrutar(); avisar('Contraseña cambiada. Ya puedes entrar.', 4000);
      } catch (fallo) { error.textContent = textoError(fallo); boton.disabled = false; }
    };
  });
}

/** Tarjeta «Seguridad» de la vista Más: autenticador y sesiones abiertas. */
async function pintarSeguridad() {
  const caja = seleccionar('#cajaSeguridad'); if (!caja) return;
  const [dosFa, sesiones] = await Promise.all([api('/2fa').catch(() => null), api('/sesiones').catch(() => [])]);
  if (!dosFa) { caja.innerHTML = '<p class="tenue peq">Sin conexión</p>'; return; }
  caja.innerHTML = `
    <div class="elemento"><div class="crece"><div class="titulo">Autenticador (2 pasos)</div>
      <small class="tenue">${dosFa.activo ? `Activado · ${dosFa.codigosRestantes} códigos de recuperación sin usar` : 'Desactivado'}${dosFa.obligatorio ? ' · obligatorio para administradores' : ''}</small></div>
      ${dosFa.activo ? '<button class="boton" id="codigosNuevos">Códigos nuevos</button>' : '<button class="boton principal" id="activar2fa">Activar</button>'}</div>
    ${dosFa.activo && !dosFa.obligatorio ? '<button class="enlace" id="quitar2fa">Desactivar el autenticador</button>' : ''}
    <h3 class="margen-arriba">Sesiones abiertas</h3>
    ${sesiones.map((sesion) => `<div class="elemento"><div class="crece"><div class="titulo">${sesion.actual ? 'Este dispositivo' : escapar(nombreDispositivo(sesion.agente))}</div>
      <small class="tenue">Último uso ${new Date(sesion.ultimo_uso).toLocaleString('es-ES')} · ${escapar(sesion.ip || '')}</small></div>
      ${sesion.actual ? '' : `<button class="boton" data-cerrar="${sesion.id}">Cerrar</button>`}</div>`).join('')}
    ${sesiones.length > 1 ? '<button class="boton completo" id="cerrarOtras">Cerrar todas las demás</button>' : ''}`;
  const confirmar = (titulo, aceptar) => abrirDialogo(`<h2>${titulo}</h2>
    <label>Contraseña<input type="password" name="contrasena" required autocomplete="current-password"></label>
    <label>Código del autenticador<input name="codigo" inputmode="numeric" autocomplete="one-time-code" required></label>${botonesDialogo()}`,
    async (_boton, formulario) => { await aceptar({ contrasena: formulario.get('contrasena'), codigo: formulario.get('codigo').trim() }); });
  if (seleccionar('#activar2fa')) seleccionar('#activar2fa').onclick = pintarConfigurar2fa;
  if (seleccionar('#codigosNuevos')) seleccionar('#codigosNuevos').onclick = () => confirmar('Generar códigos de recuperación nuevos', async (formulario) => {
    const resultado = await api('/2fa/codigos', { metodo: 'POST', cuerpo: formulario }); setTimeout(() => mostrarCodigosRecuperacion(resultado.codigosRecuperacion), 50);
  });
  if (seleccionar('#quitar2fa')) seleccionar('#quitar2fa').onclick = () => confirmar('Desactivar el autenticador', async (formulario) => { await api('/2fa/desactivar', { metodo: 'POST', cuerpo: formulario }); avisar('Autenticador desactivado'); pintarSeguridad(); });
  seleccionarTodos('[data-cerrar]').forEach((boton) => (boton.onclick = async () => { await api('/sesiones/' + boton.dataset.cerrar, { metodo: 'DELETE' }).catch((error) => avisar(textoError(error))); pintarSeguridad(); }));
  if (seleccionar('#cerrarOtras')) seleccionar('#cerrarOtras').onclick = async () => { await api('/sesiones', { metodo: 'DELETE' }); avisar('Sesiones cerradas'); pintarSeguridad(); };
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
function irAVista(vista) {
  ESTADO.vista = vista; clearInterval(temporizador);
  seleccionarTodos('#barraPestanas button').forEach((boton) => boton.classList.toggle('activo', boton.dataset.vista === vista));
  ({ fichar: vistaFichar, historial: vistaHistorial, ausencias: vistaAusencias, archivo: vistaArchivo, mas: vistaMas,
    resumen: vistaResumen, clientes: vistaClientes, sugerencias: vistaSugerencias, actividad: vistaActividad, salud: vistaSalud })[vista]();
  window.scrollTo(0, 0);
}

// ───────── FICHAR ─────────
async function cargarFichaje() {
  let resultado;
  try { resultado = await api('/fichaje/hoy'); } catch (error) { if (esErrorDeRed(error)) return; throw error; }
  ponerFichaje(resultado);
}
function ponerFichaje({ jornadas, pausas }) {
  ESTADO.jornadasHoy = jornadas || []; ESTADO.pausas = pausas || [];
  ESTADO.jornadaAbierta = ESTADO.jornadasHoy.find((jornada) => !jornada.fin) || null;
  localStorage.setItem(CLAVE_FICHAJE, JSON.stringify({ jornadasHoy: ESTADO.jornadasHoy, pausas: ESTADO.pausas }));
}

function estadoFichaje() {
  if (!ESTADO.jornadaAbierta) return 'fuera';
  return ESTADO.pausas.some((pausa) => pausa.jornada_id === ESTADO.jornadaAbierta.id && !pausa.fin) ? 'pausa' : 'trabajando';
}

// Aplica un fichaje en local (modo sin conexión)
function aplicarEnLocal(accion, momento) {
  if (accion === 'inicio') { ESTADO.jornadaAbierta = { id: 'local-' + momento, inicio: momento, fin: null, origen: 'sin_conexion' }; ESTADO.jornadasHoy.push(ESTADO.jornadaAbierta); }
  else if (accion === 'pausa') ESTADO.pausas.push({ id: 'lp' + momento, jornada_id: ESTADO.jornadaAbierta.id, inicio: momento, fin: null });
  else if (accion === 'reanudar') { const pausaAbierta = ESTADO.pausas.find((pausa) => pausa.jornada_id === ESTADO.jornadaAbierta.id && !pausa.fin); if (pausaAbierta) pausaAbierta.fin = momento; }
  else if (accion === 'fin') { ESTADO.pausas.filter((pausa) => pausa.jornada_id === ESTADO.jornadaAbierta.id && !pausa.fin).forEach((pausa) => (pausa.fin = momento)); ESTADO.jornadaAbierta.fin = momento; ESTADO.jornadaAbierta = null; }
}

async function fichar(accion) {
  const textos = { inicio: 'Jornada iniciada', pausa: 'Pausa iniciada', reanudar: 'Jornada reanudada', fin: 'Jornada finalizada' };
  if (accion === 'fin' && !confirm('¿Finalizar la jornada de hoy?')) return;
  const momento = new Date().toISOString();
  const enCola = (sufijo) => { guardarCola([...cola(), { accion, momento }]); aplicarEnLocal(accion, momento); avisar(`${textos[accion]} (${sufijo})`); pintarFichar(); };
  if (!navigator.onLine) return enCola('se sincronizará al tener conexión');
  try { ponerFichaje(await api('/fichaje', { metodo: 'POST', cuerpo: { accion } })); }
  catch (error) {
    if (esErrorDeRed(error)) return enCola('sin conexión');
    avisar(textoError(error)); await cargarFichaje(); return pintarFichar();
  }
  if (navigator.vibrate) navigator.vibrate(40);
  avisar(textos[accion]); pintarFichar();
}

async function vistaFichar() {
  const guardado = JSON.parse(localStorage.getItem(CLAVE_FICHAJE) || 'null');
  if (guardado && !ESTADO.jornadasHoy.length) { Object.assign(ESTADO, guardado); ESTADO.jornadaAbierta = ESTADO.jornadasHoy.find((jornada) => !jornada.fin) || null; }
  pintarFichar();
  await cargarFichaje().catch((error) => avisar(textoError(error)));
  if (ESTADO.vista === 'fichar') pintarFichar();
}

function pintarFichar() {
  const estado = estadoFichaje();
  const hoy = inicioDelDia(new Date()).getTime();
  const objetivoMs = (ESTADO.empresa?.horas_diarias ?? 8) * 3600000;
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
    seleccionarTodos('[data-accion]').forEach((boton) => (boton.onclick = () => fichar(boton.dataset.accion)));
    const eventos = [];
    ESTADO.jornadasHoy.forEach((jornada) => {
      eventos.push({ momento: jornada.inicio, texto: '▶ Inicio de jornada', sinConexion: jornada.origen === 'sin_conexion' });
      if (jornada.fin) eventos.push({ momento: jornada.fin, texto: '⏹ Fin de jornada' });
    });
    ESTADO.pausas.forEach((pausa) => { eventos.push({ momento: pausa.inicio, texto: '⏸ Pausa' }); if (pausa.fin) eventos.push({ momento: pausa.fin, texto: '▶ Reanudación' }); });
    const deHoy = eventos.filter((registro) => new Date(registro.momento).getTime() >= hoy).sort((primero, segundo) => new Date(primero.momento) - new Date(segundo.momento));
    seleccionar('#registrosHoy').innerHTML = deHoy.length
      ? deHoy.map((registro) => `<div class="elemento"><span>${registro.texto} ${registro.sinConexion ? '<span class="etiqueta sin_conexion">sin conexión</span>' : ''}</span><b>${formatoHora(registro.momento)}</b></div>`).join('')
      : '<div class="vacio">Aún no has fichado hoy</div>';
    const actualizarCronometro = () => {
      const milisegundos = ESTADO.jornadasHoy.reduce((acumulado, jornada) => acumulado + msTrabajados(jornada, ESTADO.pausas, hoy, hoy + DIA_MS), 0);
      const cronometro = seleccionar('#cronometro'); if (!cronometro) return;
      cronometro.textContent = formatoHMS(milisegundos);
      seleccionar('#barraProgreso').style.width = Math.min(100, (milisegundos / objetivoMs) * 100) + '%';
    };
    actualizarCronometro(); clearInterval(temporizador); temporizador = setInterval(actualizarCronometro, 1000);
  });
}

// ───────── HISTORIAL ─────────
function rangoPeriodo() {
  const ref = new Date(ESTADO.historial.referencia);
  if (ESTADO.historial.periodo === 'semana') {
    const desde = inicioDelDia(ref); desde.setDate(desde.getDate() - ((desde.getDay() + 6) % 7));
    const hasta = new Date(desde); hasta.setDate(hasta.getDate() + 7);
    return [desde, hasta, `semana del ${formatoFecha(desde, { day: 'numeric', month: 'short' })} al ${formatoFecha(new Date(hasta - 1), { day: 'numeric', month: 'short', year: 'numeric' })}`];
  }
  const desde = new Date(ref.getFullYear(), ref.getMonth(), 1), hasta = new Date(ref.getFullYear(), ref.getMonth() + 1, 1);
  return [desde, hasta, formatoFecha(desde, { month: 'long', year: 'numeric' })];
}

async function vistaHistorial() {
  if (!ESTADO.historial.usuarioId) ESTADO.historial.usuarioId = ESTADO.usuario.id;
  const [desde, hasta, etiqueta] = rangoPeriodo();
  mostrar(`
  <div class="tarjeta">
    ${esAdmin() ? `<label>Empleado<select id="selectorEmpleado"><option value="todos">Todos los empleados</option>${ESTADO.miembros.map((miembro) => `<option value="${miembro.id}" ${miembro.id === ESTADO.historial.usuarioId ? 'selected' : ''}>${escapar(miembro.nombre_completo || '(sin nombre)')}</option>`).join('')}</select></label>` : ''}
    <div class="fila">
      <button class="boton icono" id="anterior" aria-label="Anterior">‹</button>
      <div class="segmento"><button data-periodo="semana" class="${ESTADO.historial.periodo === 'semana' ? 'activo' : ''}">Semana</button><button data-periodo="mes" class="${ESTADO.historial.periodo === 'mes' ? 'activo' : ''}">Mes</button></div>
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
    if (ESTADO.historial.usuarioId === 'todos' && seleccionar('#selectorEmpleado')) seleccionar('#selectorEmpleado').value = 'todos';
    seleccionar('#selectorEmpleado')?.addEventListener('change', (evento) => { ESTADO.historial.usuarioId = evento.target.value; vistaHistorial(); });
    seleccionarTodos('[data-periodo]').forEach((boton) => (boton.onclick = () => { ESTADO.historial.periodo = boton.dataset.periodo; vistaHistorial(); }));
    const desplazar = (cantidad) => { const fechaNueva = new Date(ESTADO.historial.referencia); if (ESTADO.historial.periodo === 'semana') fechaNueva.setDate(fechaNueva.getDate() + 7 * cantidad); else fechaNueva.setMonth(fechaNueva.getMonth() + cantidad); ESTADO.historial.referencia = fechaNueva; vistaHistorial(); };
    seleccionar('#anterior').onclick = () => desplazar(-1); seleccionar('#siguiente').onclick = () => desplazar(1);
    seleccionar('#anadirJornada')?.addEventListener('click', () => editarJornada(null));
  });

  try {
    const usuarioId = ESTADO.historial.usuarioId === 'todos' ? null : ESTADO.historial.usuarioId;
    const { jornadas, pausas } = await api('/jornadas', { parametros: { desde: desde.toISOString(), hasta: hasta.toISOString(), usuario_id: usuarioId || 'todos' } });
    if (ESTADO.vista !== 'historial') return;
    const objetivo = (ESTADO.empresa?.horas_diarias ?? 8) * 3600000;
    // Agrupar por día y persona
    const grupos = new Map();
    jornadas.forEach((jornada) => { const clave = `${claveDia(jornada.inicio)}|${jornada.usuario_id}`; if (!grupos.has(clave)) grupos.set(clave, []); grupos.get(clave).push(jornada); });
    let total = 0;
    const tarjetas = [...grupos.entries()].sort((primero, segundo) => segundo[0].localeCompare(primero[0])).map(([clave, lista]) => {
      const [dia, usuario] = clave.split('|');
      const milisegundos = lista.reduce((acumulado, jornada) => acumulado + msTrabajados(jornada, pausas), 0); total += milisegundos;
      const diferencia = milisegundos - objetivo;
      return `<div class="tarjeta"><div class="cabecera-dia"><span>${formatoFecha(dia + 'T12:00')}${!usuarioId ? ` · ${escapar(nombreMiembro(usuario))}` : ''}</span><span>${formatoHM(milisegundos)} <small class="${diferencia < 0 ? 'negativo' : 'positivo'}">${formatoConSigno(diferencia)}</small></span></div>
        ${lista.map((jornada) => `<div class="elemento ${esAdmin() ? 'dia' : ''}" data-id="${jornada.id}"><span>${formatoHora(jornada.inicio)} – ${jornada.fin ? formatoHora(jornada.fin) : '<span class="etiqueta trabajando">en curso</span>'}
          <small class="tenue">· pausas ${formatoHM(msEnPausa(jornada, pausas))}</small> ${jornada.origen !== 'app' ? `<span class="etiqueta ${jornada.origen}">${TEXTO_ORIGEN[jornada.origen]}</span>` : ''}</span>
          ${jornada.nota ? `<small class="tenue">${escapar(jornada.nota)}</small>` : ''}${esAdmin() ? '<span>✏️</span>' : ''}</div>`).join('')}</div>`;
    });
    const nDias = new Set(jornadas.map((jornada) => claveDia(jornada.inicio) + jornada.usuario_id)).size;
    seleccionar('#cifraTotal').textContent = formatoHM(total); seleccionar('#cifraDias').textContent = nDias;
    seleccionar('#cifraSaldo').textContent = usuarioId ? formatoConSigno(total - nDias * objetivo) : '—';
    seleccionar('#listaHistorial').innerHTML = tarjetas.join('') || '<div class="tarjeta vacio">No hay registros en este periodo</div>';
    if (esAdmin()) seleccionarTodos('.dia[data-id]').forEach((elemento) => (elemento.onclick = () => editarJornada(jornadas.find((jornada) => jornada.id === elemento.dataset.id), pausas)));
    seleccionar('#exportarCsv').onclick = () => exportarCsv(jornadas, pausas, etiqueta);
    seleccionar('#exportarPdf').onclick = () => exportarPdf(jornadas, pausas, etiqueta, usuarioId);
  } catch (error) { seleccionar('#listaHistorial').innerHTML = `<div class="tarjeta vacio">${escapar(textoError(error))}</div>`; }
}

function editarJornada(jornada, pausas = []) {
  const minutosPausa = jornada ? Math.round(msEnPausa(jornada, pausas) / 60000) : 0;
  const empleadoPorDefecto = ESTADO.historial.usuarioId === 'todos' ? ESTADO.usuario.id : ESTADO.historial.usuarioId;
  abrirDialogo(`
    <h2>${jornada ? 'Corregir jornada' : 'Añadir jornada'}</h2>
    ${jornada ? `<p class="tenue peq">${escapar(nombreMiembro(jornada.usuario_id))}. Los cambios quedan registrados en la auditoría.</p>` :
      `<label>Empleado<select name="usuario_id">${ESTADO.miembros.map((miembro) => `<option value="${miembro.id}" ${miembro.id === empleadoPorDefecto ? 'selected' : ''}>${escapar(miembro.nombre_completo)}</option>`).join('')}</select></label>`}
    <label>Inicio<input type="datetime-local" name="inicio" required value="${jornada ? aCampoFechaHora(jornada.inicio) : aCampoFechaHora(new Date().setHours(9, 0, 0, 0))}"></label>
    <label>Fin<input type="datetime-local" name="fin" value="${jornada?.fin ? aCampoFechaHora(jornada.fin) : jornada ? '' : aCampoFechaHora(new Date().setHours(17, 0, 0, 0))}"></label>
    ${jornada ? `<p class="tenue peq">Pausas registradas: ${minutosPausa} min</p>` : '<label>Minutos de pausa<input type="number" name="minutos_pausa" min="0" value="0"></label>'}
    <label>Motivo de la corrección<input name="nota" maxlength="160" value="${escapar(jornada?.nota || '')}" ${jornada ? 'required' : ''}></label>
    ${botonesDialogo(jornada ? '<button class="boton peligro" value="borrar" formnovalidate>Borrar</button>' : '')}`,
  async (boton, formulario) => {
    if (boton === 'borrar') {
      if (!confirm('¿Borrar esta jornada? Quedará constancia en la auditoría.')) return true;
      await api('/jornadas/' + jornada.id, { metodo: 'DELETE' });
    } else {
      const inicio = new Date(formulario.get('inicio')), fin = formulario.get('fin') ? new Date(formulario.get('fin')) : null;
      if (fin && fin < inicio) throw new Error('El fin no puede ser anterior al inicio');
      if (jornada) {
        await api('/jornadas/' + jornada.id, { metodo: 'PATCH', cuerpo: { inicio: inicio.toISOString(), fin: fin?.toISOString() ?? null, nota: formulario.get('nota') } });
      } else {
        await api('/jornadas', { metodo: 'POST', cuerpo: { usuario_id: formulario.get('usuario_id'), inicio: inicio.toISOString(), fin: fin?.toISOString() ?? null,
          minutos_pausa: Number(formulario.get('minutos_pausa') || 0), nota: formulario.get('nota') || undefined } });
      }
    }
    avisar('Guardado'); vistaHistorial();
  });
}

function filasHistorial(jornadas, pausas) {
  return jornadas.map((jornada) => ({
    empleado: nombreMiembro(jornada.usuario_id), dni: ESTADO.miembros.find((miembro) => miembro.id === jornada.usuario_id)?.dni || '',
    fecha: new Date(jornada.inicio).toLocaleDateString('es-ES'), entrada: formatoHora(jornada.inicio), salida: jornada.fin ? formatoHora(jornada.fin) : '',
    pausas: formatoHM(msEnPausa(jornada, pausas)), total: formatoHM(msTrabajados(jornada, pausas)), horas: (msTrabajados(jornada, pausas) / 3600000).toFixed(2).replace('.', ','),
    origen: TEXTO_ORIGEN[jornada.origen] || 'app', nota: jornada.nota || '',
  }));
}

const nombreFichero = (etiqueta, extension) => `registro-jornada-${etiqueta.replace(/\s+/g, '-')}.${extension}`;

function exportarCsv(jornadas, pausas, etiqueta) {
  const cabecera = ['Empleado', 'DNI', 'Fecha', 'Entrada', 'Salida', 'Pausas', 'Total', 'Horas', 'Origen', 'Nota'];
  const comillas = (valor) => `"${String(valor).replace(/"/g, '""')}"`;
  const filas = filasHistorial(jornadas, pausas).map((fila) => Object.values(fila));
  // BOM para que Excel abra bien las tildes
  const csv = '﻿' + [cabecera, ...filas].map((fila) => fila.map(comillas).join(';')).join('\r\n');
  guardarArchivo(nombreFichero(etiqueta, 'csv'), new Blob([csv], { type: 'text/csv;charset=utf-8' })).catch((error) => avisar(textoError(error)));
}

function exportarPdf(jornadas, pausas, etiqueta, usuarioId) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const usuarios = usuarioId ? [usuarioId] : [...new Set(jornadas.map((jornada) => jornada.usuario_id))];
  if (!usuarios.length) usuarios.push(ESTADO.usuario.id);
  usuarios.forEach((usuario, indice) => {
    if (indice) doc.addPage();
    const miembro = ESTADO.miembros.find((candidato) => candidato.id === usuario) || ESTADO.usuario;
    const suyas = jornadas.filter((jornada) => jornada.usuario_id === usuario);
    doc.setFontSize(15); doc.text('Registro diario de jornada', 40, 50);
    doc.setFontSize(10);
    doc.text(`Empresa: ${ESTADO.empresa.nombre}${ESTADO.empresa.cif ? ' · CIF ' + ESTADO.empresa.cif : ''}`, 40, 72);
    doc.text(`Trabajador/a: ${miembro.nombre_completo || ''}${miembro.dni ? ' · DNI ' + miembro.dni : ''}`, 40, 86);
    doc.text(`Periodo: ${etiqueta}`, 40, 100);
    const filas = filasHistorial(suyas, pausas).map((fila) => [fila.fecha, fila.entrada, fila.salida, fila.pausas, fila.total, fila.nota]);
    const total = suyas.reduce((acumulado, jornada) => acumulado + msTrabajados(jornada, pausas), 0);
    doc.autoTable({ startY: 115, head: [['Fecha', 'Entrada', 'Salida', 'Pausas', 'Total', 'Observaciones']], body: filas,
      foot: [['', '', '', 'Total', formatoHM(total), '']], styles: { fontSize: 9 }, headStyles: { fillColor: [15, 118, 110] }, footStyles: { fillColor: [226, 232, 240], textColor: 20 } });
    const posicionY = doc.lastAutoTable.finalY + 60;
    doc.text('Firma de la empresa', 60, posicionY); doc.text('Firma del trabajador/a', 340, posicionY);
    doc.line(60, posicionY - 15, 230, posicionY - 15); doc.line(340, posicionY - 15, 510, posicionY - 15);
    doc.setFontSize(8); doc.text(`Generado el ${new Date().toLocaleString('es-ES')} · Art. 34.9 ET: conservar 4 años`, 40, 810);
  });
  guardarArchivo(nombreFichero(etiqueta, 'pdf'), doc.output('blob')).catch((error) => avisar(textoError(error)));
}

// ───────── AUSENCIAS ─────────
async function vistaAusencias() {
  const anio = ESTADO.anioAusencias;
  mostrar(`
  <div class="tarjeta">
    <div class="fila"><button class="boton icono" id="anioAnterior" aria-label="Año anterior">‹</button><h2 class="sin-margen">${anio}</h2><button class="boton icono" id="anioSiguiente" aria-label="Año siguiente">›</button></div>
    <div class="cifras margen-arriba"><div><span>${ESTADO.empresa.dias_vacaciones}</span><small>días/año</small></div><div><span id="diasUsados">…</span><small>usados</small></div><div><span id="diasLibres">…</span><small>disponibles</small></div></div>
    <button class="boton principal completo" id="solicitarAusencia">+ Solicitar ausencia</button>
  </div>
  ${esAdmin() ? '<div class="tarjeta"><h2>Pendientes de aprobar</h2><div id="listaPendientes"></div></div>' : ''}
  <div class="tarjeta"><h2>${esAdmin() ? 'Todas las ausencias' : 'Mis ausencias'}</h2><div id="listaAusencias">Cargando…</div></div>`, () => {
    seleccionar('#anioAnterior').onclick = () => { ESTADO.anioAusencias--; vistaAusencias(); };
    seleccionar('#anioSiguiente').onclick = () => { ESTADO.anioAusencias++; vistaAusencias(); };
    seleccionar('#solicitarAusencia').onclick = () => editarAusencia(null);
  });
  let todas;
  try { todas = await api('/ausencias', { parametros: { anio } }); } catch (error) { return (seleccionar('#listaAusencias').textContent = textoError(error)); }
  if (ESTADO.vista !== 'ausencias') return;
  // El empleado ve sus ausencias y, aparte, las aprobadas de sus compañeros
  const lista = esAdmin() ? todas : todas.filter((ausencia) => ausencia.usuario_id === ESTADO.usuario.id);
  const equipo = esAdmin() ? [] : todas.filter((ausencia) => ausencia.usuario_id !== ESTADO.usuario.id);
  const diasDelAnio = (ausencia) => diasLaborables(new Date(Math.max(new Date(ausencia.fecha_desde), new Date(`${anio}-01-01`))), new Date(Math.min(new Date(ausencia.fecha_hasta), new Date(`${anio}-12-31`))));
  const usados = todas.filter((ausencia) => ausencia.usuario_id === ESTADO.usuario.id && ausencia.tipo === 'vacaciones' && ausencia.estado === 'aprobada').reduce((acumulado, ausencia) => acumulado + diasDelAnio(ausencia), 0);
  seleccionar('#diasUsados').textContent = usados; seleccionar('#diasLibres').textContent = ESTADO.empresa.dias_vacaciones - usados;
  const fila = (ausencia, acciones) => `<div class="elemento"><div class="crece"><div class="titulo">${TIPOS_AUSENCIA[ausencia.tipo]}${esAdmin() ? ' · ' + escapar(nombreMiembro(ausencia.usuario_id)) : ''}</div>
    <small class="tenue">${formatoFecha(ausencia.fecha_desde, { day: 'numeric', month: 'short' })} – ${formatoFecha(ausencia.fecha_hasta, { day: 'numeric', month: 'short', year: 'numeric' })} · ${diasLaborables(ausencia.fecha_desde, ausencia.fecha_hasta)} días lab.${ausencia.nota ? ' · ' + escapar(ausencia.nota) : ''}</small></div>
    ${acciones || `<span class="etiqueta ${ausencia.estado}">${ausencia.estado}</span>`}</div>`;
  if (esAdmin()) {
    const pendientes = lista.filter((ausencia) => ausencia.estado === 'pendiente');
    seleccionar('#listaPendientes').innerHTML = pendientes.length ? pendientes.map((ausencia) => fila(ausencia, `<div class="fila hueco"><button class="boton" data-aprobar="${ausencia.id}" aria-label="Aprobar">✓</button><button class="boton" data-rechazar="${ausencia.id}" aria-label="Rechazar">✕</button></div>`)).join('') : '<div class="vacio">Nada pendiente</div>';
    const revisar = async (id, estado) => {
      try { await api('/ausencias/' + id, { metodo: 'PATCH', cuerpo: { estado } }); } catch (error) { return avisar(textoError(error)); }
      avisar(estado === 'aprobada' ? 'Aprobada' : 'Rechazada'); vistaAusencias();
    };
    seleccionarTodos('[data-aprobar]').forEach((boton) => (boton.onclick = () => revisar(boton.dataset.aprobar, 'aprobada')));
    seleccionarTodos('[data-rechazar]').forEach((boton) => (boton.onclick = () => revisar(boton.dataset.rechazar, 'rechazada')));
  }
  seleccionar('#listaAusencias').innerHTML = lista.length ? lista.map((ausencia) => `<div data-ausencia="${ausencia.id}">${fila(ausencia)}</div>`).join('') : '<div class="vacio">Sin ausencias este año</div>';
  seleccionarTodos('[data-ausencia]').forEach((elemento) => { const ausencia = lista.find((candidata) => candidata.id === elemento.dataset.ausencia); if (esAdmin() || ausencia.estado === 'pendiente') elemento.onclick = () => editarAusencia(ausencia); });
  if (equipo.length) seleccionar('#listaAusencias').insertAdjacentHTML('afterend', `<h2 class="margen-arriba">Ausencias del equipo</h2>${equipo.map((ausencia) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(nombreMiembro(ausencia.usuario_id))} · ${TIPOS_AUSENCIA[ausencia.tipo]}</div>
    <small class="tenue">${formatoFecha(ausencia.fecha_desde, { day: 'numeric', month: 'short' })} – ${formatoFecha(ausencia.fecha_hasta, { day: 'numeric', month: 'short' })}</small></div></div>`).join('')}`);
}

function editarAusencia(ausencia) {
  const hoy = claveDia(new Date());
  abrirDialogo(`
    <h2>${ausencia ? 'Ausencia' : 'Solicitar ausencia'}</h2>
    ${esAdmin() && !ausencia ? `<label>Empleado<select name="usuario_id">${ESTADO.miembros.map((miembro) => `<option value="${miembro.id}" ${miembro.id === ESTADO.usuario.id ? 'selected' : ''}>${escapar(miembro.nombre_completo)}</option>`).join('')}</select></label>` : ''}
    <label>Tipo<select name="tipo">${Object.entries(TIPOS_AUSENCIA).map(([clave, valor]) => `<option value="${clave}" ${ausencia?.tipo === clave ? 'selected' : ''}>${valor}</option>`).join('')}</select></label>
    <div class="fila hueco"><label>Desde<input type="date" name="fecha_desde" required value="${ausencia?.fecha_desde || hoy}"></label><label>Hasta<input type="date" name="fecha_hasta" required value="${ausencia?.fecha_hasta || hoy}"></label></div>
    ${esAdmin() ? `<label>Estado<select name="estado">${['pendiente', 'aprobada', 'rechazada'].map((estado) => `<option ${(ausencia?.estado || 'aprobada') === estado ? 'selected' : ''}>${estado}</option>`).join('')}</select></label>` : ''}
    <label>Nota<input name="nota" maxlength="160" value="${escapar(ausencia?.nota || '')}"></label>
    ${botonesDialogo(ausencia ? '<button class="boton peligro" value="borrar" formnovalidate>Borrar</button>' : '')}`,
  async (boton, formulario) => {
    if (boton === 'borrar') { await api('/ausencias/' + ausencia.id, { metodo: 'DELETE' }); avisar('Borrada'); return vistaAusencias(); }
    if (formulario.get('fecha_hasta') < formulario.get('fecha_desde')) throw new Error('La fecha final es anterior a la inicial');
    const datos = { tipo: formulario.get('tipo'), fecha_desde: formulario.get('fecha_desde'), fecha_hasta: formulario.get('fecha_hasta'), nota: formulario.get('nota') || undefined };
    if (esAdmin()) datos.estado = formulario.get('estado');
    if (ausencia) await api('/ausencias/' + ausencia.id, { metodo: 'PATCH', cuerpo: datos });
    else await api('/ausencias', { metodo: 'POST', cuerpo: { ...datos, usuario_id: esAdmin() ? formulario.get('usuario_id') : undefined } });
    avisar(esAdmin() ? 'Guardada' : 'Solicitud enviada'); vistaAusencias();
  });
}

// ───────── NÓMINAS Y DOCUMENTOS ─────────
async function vistaArchivo() {
  const tipo = ESTADO.tipoArchivo;
  mostrar(`
  <div class="tarjeta">
    <div class="segmento ancho"><button data-tipo="nomina" class="${tipo === 'nomina' ? 'activo' : ''}">Nóminas</button><button data-tipo="documento" class="${tipo === 'documento' ? 'activo' : ''}">Documentos</button></div>
    <div id="resumenArchivo" class="cifras margen-arriba"></div>
    ${tipo === 'documento' || esAdmin() ? `<button class="boton principal completo" id="subir">+ Subir ${tipo === 'nomina' ? 'nómina' : 'documento'}</button>` : ''}
  </div>
  <div class="tarjeta"><div id="listaArchivos">Cargando…</div></div>`, () => {
    seleccionarTodos('[data-tipo]').forEach((boton) => (boton.onclick = () => { ESTADO.tipoArchivo = boton.dataset.tipo; vistaArchivo(); }));
    seleccionar('#subir')?.addEventListener('click', () => (tipo === 'nomina' ? subirNomina() : subirDocumento()));
  });
  const prepararBorrado = (ruta, pregunta) => seleccionarTodos('[data-borrar]').forEach((boton) => (boton.onclick = async () => {
    if (!confirm(pregunta)) return;
    try { await api(ruta + boton.dataset.borrar, { metodo: 'DELETE' }); vistaArchivo(); } catch (error) { avisar(textoError(error)); }
  }));
  if (tipo === 'nomina') {
    let nominas;
    try { nominas = await api('/nominas'); } catch (fallo) { return (seleccionar('#listaArchivos').textContent = textoError(fallo)); }
    if (ESTADO.vista !== 'archivo') return;
    const anio = new Date().getFullYear();
    const mias = nominas.filter((nomina) => nomina.usuario_id === ESTADO.usuario.id && new Date(nomina.periodo).getFullYear() === anio);
    seleccionar('#resumenArchivo').innerHTML = esAdmin()
      ? `<div><span>${nominas.length}</span><small>nóminas</small></div><div><span>${new Set(nominas.map((nomina) => nomina.usuario_id)).size}</span><small>empleados</small></div><div><span>${nominas.filter((nomina) => !nomina.visto_en).length}</span><small>sin abrir</small></div>`
      : `<div><span>${mias.length}</span><small>en ${anio}</small></div><div><span>${formatoEuros(mias.reduce((acumulado, nomina) => acumulado + Number(nomina.bruto || 0), 0))}</span><small>bruto</small></div><div><span>${formatoEuros(mias.reduce((acumulado, nomina) => acumulado + Number(nomina.neto || 0), 0))}</span><small>neto</small></div>`;
    seleccionar('#listaArchivos').innerHTML = nominas.length ? nominas.map((nomina) => `<div class="elemento"><div class="crece" data-abrir="${nomina.id}"><div class="titulo">📄 ${formatoFecha(nomina.periodo + 'T12:00', { month: 'long', year: 'numeric' })}${esAdmin() ? ' · ' + escapar(nombreMiembro(nomina.usuario_id)) : ''}</div>
      <small class="tenue">Bruto ${formatoEuros(nomina.bruto)} · Neto ${formatoEuros(nomina.neto)}${!nomina.visto_en ? ' · <b>sin abrir</b>' : ''}</small></div>${esAdmin() ? `<button class="boton" data-borrar="${nomina.id}" aria-label="Borrar">🗑</button>` : ''}</div>`).join('') : '<div class="vacio">No hay nóminas todavía</div>';
    seleccionarTodos('[data-abrir]').forEach((elemento) => (elemento.onclick = async () => {
      const nomina = nominas.find((candidata) => candidata.id === elemento.dataset.abrir);
      try { await abrirArchivoGuardado(`/nominas/${nomina.id}/archivo`, `nomina-${nomina.periodo.slice(0, 7)}.pdf`); } catch (error) { avisar(textoError(error)); }
    }));
    prepararBorrado('/nominas/', '¿Borrar esta nómina?');
  } else {
    let documentos;
    try { documentos = await api('/documentos'); } catch (falloDocumentos) { return (seleccionar('#listaArchivos').textContent = textoError(falloDocumentos)); }
    if (ESTADO.vista !== 'archivo') return;
    seleccionar('#resumenArchivo').innerHTML = `<div><span>${documentos.length}</span><small>documentos</small></div><div><span>${documentos.filter((documento) => !documento.usuario_id).length}</span><small>de empresa</small></div><div><span>${documentos.filter((documento) => documento.usuario_id).length}</span><small>personales</small></div>`;
    seleccionar('#listaArchivos').innerHTML = documentos.length ? documentos.map((documento) => `<div class="elemento"><div class="crece" data-abrir="${documento.id}"><div class="titulo">📎 ${escapar(documento.titulo)}</div>
      <small class="tenue">${escapar(documento.categoria)}${documento.fecha_documento ? ' · ' + new Date(documento.fecha_documento + 'T12:00').toLocaleDateString('es-ES') : ''} · ${documento.usuario_id ? escapar(nombreMiembro(documento.usuario_id)) : 'Toda la empresa'}</small></div>
      ${esAdmin() || documento.subido_por === ESTADO.usuario.id ? `<button class="boton" data-borrar="${documento.id}" aria-label="Borrar">🗑</button>` : ''}</div>`).join('') : '<div class="vacio">No hay documentos todavía</div>';
    seleccionarTodos('[data-abrir]').forEach((elemento) => (elemento.onclick = () => abrirArchivoGuardado(`/documentos/${elemento.dataset.abrir}/archivo`).catch((error) => avisar(textoError(error)))));
    prepararBorrado('/documentos/', '¿Borrar este documento?');
  }
}

function subirNomina() {
  const mesAnterior = new Date(); mesAnterior.setMonth(mesAnterior.getMonth() - 1);
  abrirDialogo(`
    <h2>Subir nómina</h2>
    <label>Empleado<select name="usuario_id" required>${ESTADO.miembros.filter((miembro) => miembro.activo).map((minutos) => `<option value="${minutos.id}">${escapar(minutos.nombre_completo)}</option>`).join('')}</select></label>
    <label>Mes<input type="month" name="mes" required value="${mesAnterior.getFullYear()}-${dosCifras(mesAnterior.getMonth() + 1)}"></label>
    <div class="fila hueco"><label>Bruto (€)<input type="number" name="bruto" step="0.01" min="0"></label><label>Neto (€)<input type="number" name="neto" step="0.01" min="0"></label></div>
    <label>Archivo PDF<input type="file" name="archivo" accept="application/pdf,image/*" required></label>
    ${botonesDialogo()}`,
  async (_boton, formulario) => {
    comprobarSubida(formulario.get('archivo'));
    await api('/nominas', { metodo: 'POST', cuerpo: formulario });
    avisar('Nómina subida'); vistaArchivo();
  });
}

function subirDocumento() {
  abrirDialogo(`
    <h2>Subir documento</h2>
    ${esAdmin() ? `<label>Para<select name="usuario_id"><option value="">Toda la empresa</option>${ESTADO.miembros.map((miembro) => `<option value="${miembro.id}">${escapar(miembro.nombre_completo)}</option>`).join('')}</select></label>` : '<p class="tenue peq">Justificantes, certificados… Lo verá tu empresa.</p>'}
    <label>Título<input name="titulo" required maxlength="100"></label>
    <label>Categoría<select name="categoria">${CATEGORIAS_DOCUMENTO.map((categoria) => `<option>${categoria}</option>`).join('')}</select></label>
    <label>Fecha<input type="date" name="fecha_documento" value="${claveDia(new Date())}"></label>
    <label>Archivo (PDF o imagen)<input type="file" name="archivo" accept="application/pdf,image/*" required></label>
    ${botonesDialogo()}`,
  async (_boton, formulario) => {
    comprobarSubida(formulario.get('archivo'));
    await api('/documentos', { metodo: 'POST', cuerpo: formulario });
    avisar('Documento subido'); vistaArchivo();
  });
}

// ───────── MÁS: perfil, empresa, equipo ─────────
async function vistaMas() {
  mostrar(`
  <form class="tarjeta" id="formPerfil">
    <h2>Mi perfil</h2>
    <p class="tenue peq">${escapar(ESTADO.usuario.email || '')} · ${esSuperadmin() ? 'Superadministrador' : esAdmin() ? 'Administrador' : 'Empleado'}</p>
    <label>Nombre y apellidos<input name="nombreCompleto" value="${escapar(ESTADO.usuario.nombre_completo)}" required></label>
    <label>DNI/NIE<input name="dni" value="${escapar(ESTADO.usuario.dni || '')}"></label>
    <details><summary class="enlace">Cambiar contraseña</summary>
      <label>Contraseña actual<input type="password" name="contrasenaActual" autocomplete="current-password"></label>
      <label>Nueva contraseña<input type="password" name="contrasenaNueva" minlength="12" maxlength="128" autocomplete="new-password"></label>
    </details>
    <button class="boton principal margen-arriba">Guardar</button>
  </form>
  ${esAdmin() ? `
  <form class="tarjeta" id="formEmpresa">
    <h2>Empresa</h2>
    <label>Nombre<input name="nombre" value="${escapar(ESTADO.empresa.nombre)}" required></label>
    <label>CIF<input name="cif" value="${escapar(ESTADO.empresa.cif || '')}"></label>
    <div class="fila hueco"><label>Jornada diaria (h)<input type="number" step="0.25" min="0" max="24" name="horas_diarias" value="${ESTADO.empresa.horas_diarias}"></label>
    <label>Vacaciones/año (días lab.)<input type="number" min="0" max="60" name="dias_vacaciones" value="${ESTADO.empresa.dias_vacaciones}"></label></div>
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
    seleccionar('#formPerfil').onsubmit = async (evento) => {
      evento.preventDefault(); const campos = Object.fromEntries(new FormData(evento.target));
      const cuerpo = { nombreCompleto: campos.nombreCompleto, dni: campos.dni || undefined };
      if (campos.contrasenaNueva) Object.assign(cuerpo, { contrasenaActual: campos.contrasenaActual, contrasenaNueva: campos.contrasenaNueva });
      try {
        const resultado = await api('/yo', { metodo: 'PATCH', cuerpo });
        ESTADO.usuario = resultado.usuario;
        await cargarMiembros(); avisar(resultado.contrasenaCambiada ? 'Contraseña cambiada. Las demás sesiones se han cerrado.' : 'Perfil guardado'); vistaMas();
      } catch (error) { avisar(textoError(error)); }
    };
    seleccionar('#salir').onclick = () => cerrarSesion();
    pintarSeguridad();
    pintarMisSugerencias();
    if (!esAdmin()) return;
    seleccionar('#formEmpresa').onsubmit = async (evento) => {
      evento.preventDefault(); const formulario = new FormData(evento.target);
      try {
        ESTADO.empresa = await api('/empresa', { metodo: 'PATCH', cuerpo: { nombre: formulario.get('nombre'), cif: formulario.get('cif') || undefined, horas_diarias: Number(formulario.get('horas_diarias')), dias_vacaciones: Number(formulario.get('dias_vacaciones')) } });
        seleccionar('#nombreEmpresa').textContent = ESTADO.empresa.nombre; avisar('Empresa guardada');
      } catch (error) { avisar(textoError(error)); }
    };
    seleccionar('#invitar').onclick = invitar;
    seleccionar('#verAuditoria').onclick = mostrarAuditoria;
    seleccionar('#verActividad').onclick = () => irAVista('actividad');
    seleccionar('#exportarDatos').onclick = () => abrirArchivoGuardado('/empresa/exportar', 'jornix-datos.json').catch((error) => avisar(textoError(error)));
    pintarSuscripcion();
    pintarEquipo();
  });
}

async function mostrarAuditoria() {
  const filas = await api('/auditoria', { parametros: { limite: 100 } }).catch((error) => (avisar(textoError(error)), null));
  if (!filas) return;
  const persona = (registro) => nombreMiembro((registro.datos_despues || registro.datos_antes)?.usuario_id);
  const describir = (registro) => {
    const antes = registro.datos_antes || {}, despues = registro.datos_despues || {};
    const que = registro.tabla === 'pausas' ? 'Pausa' : 'Jornada';
    if (registro.accion === 'INSERT') return `${que} creada: ${formatoHora(despues.inicio)}${despues.fin ? '–' + formatoHora(despues.fin) : ''}`;
    if (registro.accion === 'DELETE') return `${que} borrada: ${new Date(antes.inicio).toLocaleDateString('es-ES')} ${formatoHora(antes.inicio)}–${formatoHora(antes.fin)}`;
    return `${que} modificada: ${formatoHora(antes.inicio)}–${formatoHora(antes.fin)} → ${formatoHora(despues.inicio)}–${formatoHora(despues.fin)}`;
  };
  // Solo correcciones manuales y borrados; los fichajes normales no aportan
  const cambios = filas.filter((registro) => registro.accion === 'DELETE' || registro.datos_despues?.origen === 'manual');
  abrirDialogo(`<h2>Auditoría de cambios</h2>
    <p class="tenue peq">Correcciones y borrados en el registro de jornada (últimos 100 movimientos).</p>
    <div style="max-height:60vh;overflow:auto">${cambios.length ? cambios.map((registro) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(persona(registro))}</div>
      <small class="tenue">${escapar(describir(registro))}<br>por ${escapar(registro.cambiado_por_nombre || 'sistema')} · ${new Date(registro.cambiado_en).toLocaleString('es-ES')}${registro.datos_despues?.nota ? ' · ' + escapar(registro.datos_despues.nota) : ''}</small></div></div>`).join('') : '<div class="vacio">Sin correcciones</div>'}</div>
    <div class="fila hueco margen-arriba"><span class="relleno"></span><button class="boton principal" value="cancelar">Cerrar</button></div>`, async () => true);
}

async function pintarEquipo() {
  await cargarMiembros();
  const estados = await api('/equipo/estado').catch(() => []);
  const estadoDe = (id) => { const estadoActual = estados.find((registro) => registro.usuario_id === id)?.estado || 'fuera'; return [estadoActual, { fuera: 'fuera', pausa: 'pausa', trabajando: 'trabajando' }[estadoActual]]; };
  seleccionar('#listaEquipo').innerHTML = ESTADO.miembros.map((miembro) => { const [clase, texto] = estadoDe(miembro.id); return `<div class="elemento"><div class="crece"><div class="titulo">${escapar(miembro.nombre_completo || '(sin nombre)')}</div>
    <small class="tenue">${escapar(miembro.email || '')} · ${miembro.rol === 'admin' ? 'Administrador' : 'Empleado'}${miembro.activo ? '' : ' · desactivado'}</small></div>
    <span class="etiqueta ${clase}">${texto}</span>${miembro.id !== ESTADO.usuario.id ? `<button class="boton" data-miembro="${miembro.id}" aria-label="Opciones">⋯</button>` : ''}</div>`; }).join('');
  seleccionarTodos('[data-miembro]').forEach((botonMiembro) => (botonMiembro.onclick = () => {
    const miembro = ESTADO.miembros.find((candidato) => candidato.id === botonMiembro.dataset.miembro);
    abrirDialogo(`<h2>${escapar(miembro.nombre_completo)}</h2>
      <label>Rol<select name="rol"><option value="empleado" ${miembro.rol === 'empleado' ? 'selected' : ''}>Empleado</option><option value="admin" ${miembro.rol === 'admin' ? 'selected' : ''}>Administrador</option></select></label>
      <label>Estado<select name="activo"><option value="true" ${miembro.activo ? 'selected' : ''}>Activo</option><option value="false" ${!miembro.activo ? 'selected' : ''}>Desactivado (baja)</option></select></label>
      <label>Nueva contraseña (opcional)<input type="password" name="contrasena" minlength="12" maxlength="128" autocomplete="new-password"></label>
      ${miembro.totp_activo ? '<label class="fila"><input type="checkbox" name="restablecer2fa" style="width:auto"> <span class="relleno">Quitar su autenticador (perdió el móvil)</span></label>' : ''}
      <p class="tenue peq">Cambiar la contraseña, el rol o quitar el autenticador cierra todas sus sesiones. Con contraseña nueva, deberá cambiarla al entrar.</p>
      ${miembro.rol === 'empleado' && miembro.activo ? '<label class="fila casilla"><input type="checkbox" name="conEscritura"><span>Al «Ver como», permitir cambios (queda registrado)</span></label>' : ''}
      ${botonesDialogo(miembro.rol === 'empleado' && miembro.activo ? '<button class="boton" value="verComo" formnovalidate>Ver como</button>' : '')}`, async (boton, formulario) => {
      if (boton === 'verComo') { setTimeout(() => entrarComo(`/usuarios/${miembro.id}/entrar-como`, { escritura: formulario.get('conEscritura') === 'on' }).catch((error) => avisar(textoError(error))), 0); return; }
      await api('/usuarios/' + miembro.id, { metodo: 'PATCH', cuerpo: { rol: formulario.get('rol'), activo: formulario.get('activo') === 'true', contrasena: formulario.get('contrasena') || undefined, restablecer_2fa: formulario.get('restablecer2fa') === 'on' || undefined } });
      avisar('Guardado'); pintarEquipo();
    });
  }));
}

async function invitar() {
  abrirDialogo(`<h2>Invitar al equipo</h2><label>Rol<select name="rol"><option value="empleado">Empleado</option><option value="admin">Administrador</option></select></label>
    <label>Email (opcional)<input type="email" name="email" autocomplete="off"></label>
    <p class="tenue peq">Se crea un enlace de un solo uso válido 72 horas; la persona elige su propia contraseña. Si escribes su email, se lo enviamos y solo ese email podrá usarlo.</p>${botonesDialogo()}`, async (_boton, formulario) => {
    const inv = await api('/invitaciones', { metodo: 'POST', cuerpo: { rol: formulario.get('rol'), email: formulario.get('email') || undefined } });
    const enlace = `${configuracion.URL_WEB || location.origin + location.pathname}?codigo=${inv.codigo}`;
    setTimeout(() => abrirDialogo(`<h2>Invitación creada</h2>${inv.email ? `<p class="peq tenue">Enviada a ${escapar(inv.email)}.</p>` : ''}
      <p class="peq tenue">Envía este enlace (caduca en 72 horas y solo vale una vez):</p>
      <input readonly value="${escapar(enlace)}" onclick="this.select()">
      <div class="fila hueco margen-arriba"><span class="relleno"></span><button class="boton" value="compartir">Compartir</button><button class="boton principal" value="cancelar">Cerrar</button></div>`,
    async (boton) => {
      const texto = `Únete a ${ESTADO.empresa.nombre} en Jornix: ${enlace}`;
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
  if (!ESTADO.sesion || !ESTADO.usuario) return;
  try {
    const resultado = await api('/avisos/contador'); const contador = seleccionar('#contadorAvisos');
    contador.textContent = resultado.no_leidos > 99 ? '99+' : resultado.no_leidos; contador.hidden = !resultado.no_leidos;
  } catch { /* sin conexión: se deja el último valor */ }
}

async function abrirAvisos() {
  const resultado = await api('/avisos').catch((error) => (avisar(textoError(error)), null));
  if (!resultado) return;
  abrirDialogo(`<h2>Avisos</h2><div style="max-height:60vh;overflow:auto">${resultado.avisos.length ? resultado.avisos.map((aviso) => `
    <div class="elemento ${aviso.leido_en ? '' : 'sin-leer'}"><div class="crece"><div class="titulo texto-libre">${escapar(aviso.titulo)}</div>
    <small class="tenue">${escapar(aviso.texto || '')}${aviso.texto ? '<br>' : ''}${new Date(aviso.creado_en).toLocaleString('es-ES')}</small></div></div>`).join('') : '<div class="vacio">Sin avisos</div>'}</div>
    <div class="fila hueco margen-arriba"><span class="relleno"></span><button class="boton principal" value="cancelar">Cerrar</button></div>`, async () => true);
  if (resultado.no_leidos) { await api('/avisos/leer', { metodo: 'POST', cuerpo: {} }).catch(() => {}); actualizarContadorAvisos(); }
}

function sugerirMejora() {
  abrirDialogo(`<h2>Sugerir una mejora</h2>
    <label>Tipo<select name="tipo"><option value="idea">Una idea nueva</option><option value="mejora">Mejorar algo que ya existe</option><option value="error">Algo no funciona</option></select></label>
    <label>Título<input name="titulo" required minlength="3" maxlength="120"></label>
    <label>Cuéntanos más<textarea name="descripcion" rows="4" required minlength="3" maxlength="4000"></textarea></label>
    <p class="tenue peq">Lo lee el equipo de Jornix y te avisamos aquí cuando lo valoremos.</p>${botonesDialogo()}`, async (_boton, formulario) => {
    await api('/sugerencias', { metodo: 'POST', cuerpo: { tipo: formulario.get('tipo'), titulo: formulario.get('titulo').trim(), descripcion: formulario.get('descripcion').trim(), pantalla: ESTADO.vista } });
    avisar('¡Gracias! Hemos recibido tu sugerencia');
  });
}

const ESTADOS_SUGERENCIA = { nueva: 'Nueva', en_estudio: 'En estudio', planificada: 'Planificada', hecha: 'Hecha', descartada: 'Descartada' };
const TIPOS_SUGERENCIA = { idea: 'Idea', mejora: 'Mejora', error: 'Error' };

async function pintarMisSugerencias() {
  const caja = seleccionar('#cajaSugerencias'); if (!caja) return;
  const lista = await api('/sugerencias/mias').catch(() => null);
  if (!lista) { caja.innerHTML = '<p class="tenue peq">Sin conexión</p>'; return; }
  caja.innerHTML = lista.length ? lista.map((sugerencia) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(sugerencia.titulo)}</div>
    <small class="tenue">${TIPOS_SUGERENCIA[sugerencia.tipo] || sugerencia.tipo} · ${new Date(sugerencia.creado_en).toLocaleDateString('es-ES')}${sugerencia.respuesta ? '<br>Respuesta: ' + escapar(sugerencia.respuesta) : ''}</small></div>
    <span class="etiqueta ${sugerencia.estado}">${ESTADOS_SUGERENCIA[sugerencia.estado] || sugerencia.estado}</span></div>`).join('')
    : '<p class="tenue peq">Aún no has enviado ninguna. Usa el botón 💡 de arriba.</p>';
}

function pintarBanners() {
  const como = seleccionar('#bannerComo'), lectura = seleccionar('#bannerSoloLectura');
  como.hidden = !ESTADO.suplantador;
  if (ESTADO.suplantador) como.innerHTML = `<span>👁 Estás viendo la cuenta de <b>${escapar(ESTADO.usuario.nombre_completo || ESTADO.usuario.email)}</b> (${escapar(ESTADO.suplantador.nombre || 'soporte')})</span><button class="chapa" id="salirComo">Salir</button>`;
  if (ESTADO.suplantador) seleccionar('#salirComo').onclick = salirComo;
  const soloLectura = !ESTADO.suplantador && ESTADO.empresa?.solo_lectura_efectiva && ESTADO.usuario?.rol !== 'superadmin';
  lectura.hidden = !soloLectura;
  if (soloLectura) lectura.textContent = ESTADO.empresa.estado === 'prueba' ? 'Tu prueba ha terminado: la cuenta está en solo lectura. Elige un plan para seguir fichando.' : 'Tu cuenta está en solo lectura: puedes consultar tus datos pero no modificarlos. Contacta con el administrador.';
}

/** Entra en la cuenta de otra persona (superadmin → cliente, o administrador → empleado). */
async function entrarComo(ruta, cuerpo) {
  const origen = esNativa ? localStorage.getItem(CLAVE_TOKEN) : null;
  const resultado = await api(ruta, { metodo: 'POST', cuerpo });
  if (esNativa) { if (origen) localStorage.setItem(CLAVE_TOKEN_ORIGEN, origen); guardarToken(resultado.token); }
  ESTADO.vista = 'fichar'; ESTADO.sesion = true;
  await enrutar();
}

async function salirComo() {
  try { await api('/acceso/salir-como', { metodo: 'POST' }); } catch (error) { return avisar(textoError(error)); }
  if (esNativa) { const tokenOrigen = localStorage.getItem(CLAVE_TOKEN_ORIGEN); if (tokenOrigen) localStorage.setItem(CLAVE_TOKEN, tokenOrigen); localStorage.removeItem(CLAVE_TOKEN_ORIGEN); }
  ESTADO.vista = 'fichar'; ESTADO.suplantador = null;
  await enrutar();
}

/** Pregunta de confirmación (devuelve una promesa con true/false). */
function preguntar(titulo, texto, boton = 'Aceptar') {
  return new Promise((resolver) => {
    let aceptado = false;
    abrirDialogo(`<h2>${titulo}</h2><p>${texto}</p><div class="fila hueco"><span class="relleno"></span>
      <button class="boton" value="cancelar">Cancelar</button><button class="boton peligro" value="ok">${boton}</button></div>`, async () => { aceptado = true; });
    seleccionar('#dialogo').addEventListener('close', () => resolver(aceptado), { once: true });
  });
}

// ───────── Tabla reutilizable: lista con búsqueda, orden, selección múltiple, acciones en bloque y exportar ─────────
/**
 * opciones: { id, filas, titulo(f), detalle(f), etiqueta(f), seleccion:Set, acciones:[{clave,texto,peligro}], alAccion(clave, ids),
 *             alAbrir(f), pagina, total, limite, alPagina(n) }
 */
function pintarTabla(caja, opciones) {
  const ids = opciones.filas.map((fila) => fila.id);
  const todas = ids.length && ids.every((identificador) => opciones.seleccion.has(identificador));
  caja.innerHTML = `
    ${opciones.acciones?.length ? `<div class="fila hueco barra-tabla"><label class="fila casilla sin-margen"><input type="checkbox" id="marcarTodas" ${todas ? 'checked' : ''}><span>${opciones.seleccion.size ? opciones.seleccion.size + ' seleccionados' : 'Seleccionar todo'}</span></label>
      <span class="relleno"></span>${opciones.seleccion.size ? opciones.acciones.map((accion) => `<button class="boton ${accion.peligro ? 'peligro' : ''}" data-accion="${accion.clave}">${accion.texto}</button>`).join('') : ''}</div>` : ''}
    ${opciones.filas.length ? opciones.filas.map((fila) => `<div class="elemento fila-tabla">
      ${opciones.acciones?.length ? `<input type="checkbox" class="marca" data-id="${fila.id}" ${opciones.seleccion.has(fila.id) ? 'checked' : ''} aria-label="Seleccionar">` : ''}
      <div class="crece abrir" data-id="${fila.id}"><div class="titulo">${escapar(opciones.titulo(fila))}</div><small class="tenue">${opciones.detalle(fila)}</small></div>${opciones.etiqueta ? opciones.etiqueta(fila) : ''}</div>`).join('')
      : '<div class="vacio">Nada que mostrar</div>'}
    ${opciones.total > opciones.limite ? `<div class="fila margen-arriba"><button class="boton" id="pagAnterior" ${opciones.pagina <= 1 ? 'disabled' : ''}>←</button>
      <span class="tenue peq">Página ${opciones.pagina} de ${Math.ceil(opciones.total / opciones.limite)} · ${opciones.total} en total</span><button class="boton" id="pagSiguiente" ${opciones.pagina * opciones.limite >= opciones.total ? 'disabled' : ''}>→</button></div>` : (opciones.total != null ? `<p class="tenue peq centro">${opciones.total} en total</p>` : '')}`;
  seleccionarTodos('.marca', caja).forEach((casilla) => (casilla.onchange = () => { casilla.checked ? opciones.seleccion.add(casilla.dataset.id) : opciones.seleccion.delete(casilla.dataset.id); pintarTabla(caja, opciones); }));
  if (seleccionar('#marcarTodas', caja)) seleccionar('#marcarTodas', caja).onchange = (evento) => { ids.forEach((identificador) => (evento.target.checked ? opciones.seleccion.add(identificador) : opciones.seleccion.delete(identificador))); pintarTabla(caja, opciones); };
  seleccionarTodos('[data-accion]', caja).forEach((boton) => (boton.onclick = () => opciones.alAccion(boton.dataset.accion, [...opciones.seleccion])));
  seleccionarTodos('.abrir', caja).forEach((elemento) => (elemento.onclick = () => opciones.alAbrir?.(opciones.filas.find((fila) => fila.id === elemento.dataset.id))));
  if (seleccionar('#pagAnterior', caja)) seleccionar('#pagAnterior', caja).onclick = () => opciones.alPagina(opciones.pagina - 1);
  if (seleccionar('#pagSiguiente', caja)) seleccionar('#pagSiguiente', caja).onclick = () => opciones.alPagina(opciones.pagina + 1);
}

const celdaCsv = (valor) => `"${String(valor ?? '').replace(/"/g, '""')}"`;
function exportarTablaCsv(nombre, cabecera, filas) {
  const csv = '\ufeff' + [cabecera, ...filas].map((fila) => fila.map(celdaCsv).join(';')).join('\r\n');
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
const etiquetaCliente = (cliente) => {
  if (cliente.borrada_en) return '<span class="etiqueta rechazada">Papelera</span>';
  if (cliente.estado === 'suspendida') return '<span class="etiqueta rechazada">Suspendido</span>';
  if (cliente.solo_lectura_efectiva) return '<span class="etiqueta pendiente">Solo lectura</span>';
  return `<span class="etiqueta ${cliente.estado === 'activa' ? 'aprobada' : 'sin_conexion'}">${ESTADOS_CLIENTE[cliente.estado]}</span>`;
};
const fechaCorta = (fecha) => (fecha ? new Date(fecha).toLocaleDateString('es-ES') : '—');

async function vistaResumen() {
  mostrar('<div class="tarjeta centro tenue">Cargando…</div>');
  let resumen, salud;
  try { [resumen, salud] = await Promise.all([api('/plataforma/resumen'), api('/plataforma/salud')]); }
  catch (error) { return mostrar(`<div class="tarjeta">${escapar(textoError(error))}</div>`); }
  const clientes = resumen.clientes;
  mostrar(`
  <div class="tarjeta"><h2>Clientes</h2>
    <div class="cifras cuatro"><div><span>${clientes.activos}</span><small>Activos</small></div><div><span>${clientes.en_prueba}</span><small>En prueba</small></div>
      <div><span>${clientes.solo_lectura}</span><small>Solo lectura</small></div><div><span>${clientes.suspendidos}</span><small>Suspendidos</small></div></div>
    <p class="tenue peq centro">${resumen.usuarios} usuarios en total · ingresos del mes: ${resumen.ingresos_mes_centimos == null ? 'pendiente de conectar Stripe' : formatoEuros(resumen.ingresos_mes_centimos / 100)}</p></div>
  <div class="tarjeta"><div class="fila"><h2 class="sin-margen">Sugerencias nuevas</h2><button class="boton" data-ir="sugerencias">${resumen.sugerencias_nuevas} ›</button></div></div>
  <div class="tarjeta"><h2>Pruebas que caducan esta semana</h2>${resumen.pruebas_que_caducan.length ? resumen.pruebas_que_caducan.map((prueba) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(prueba.nombre)}</div>
    <small class="tenue">Caduca el ${fechaCorta(prueba.prueba_hasta)}</small></div></div>`).join('') : '<p class="tenue peq">Ninguna.</p>'}</div>
  <div class="tarjeta"><div class="fila"><h2 class="sin-margen">Salud del sistema</h2><span class="etiqueta ${salud.semaforo === 'ok' ? 'aprobada' : 'pendiente'}">${salud.semaforo === 'ok' ? 'Todo bien' : 'Revisar'}</span></div>
    ${salud.avisos.map((aviso) => `<p class="peq">⚠️ ${escapar(aviso)}</p>`).join('')}<button class="enlace" data-ir="salud">Ver detalle</button></div>`,
  () => seleccionarTodos('[data-ir]').forEach((boton) => (boton.onclick = () => irAVista(boton.dataset.ir))));
}

const FILTRO_CLIENTES = { q: '', vista: 'activos', estado: '', orden: 'creado_en', dir: 'desc', pagina: 1, sel: new Set() };

async function vistaClientes() {
  const filtro = FILTRO_CLIENTES;
  if (!Object.keys(NOMBRES_PLAN).length) (await api('/plataforma/planes').catch(() => [])).forEach((plan) => (NOMBRES_PLAN[plan.clave] = plan.nombre));
  mostrar(`
  <div class="tarjeta">
    <div class="fila"><h2 class="sin-margen">Clientes</h2><button class="boton principal" id="nuevoCliente">+ Nuevo</button></div>
    <input type="search" id="buscarCliente" placeholder="Buscar por nombre o CIF" value="${escapar(filtro.q)}" class="margen-arriba">
    <div class="segmento ancho margen-arriba" id="vistasCliente">${[['activos', 'Activos'], ['archivados', 'Archivados'], ['papelera', 'Papelera']].map(([clave, etiqueta]) => `<button data-vista-cliente="${clave}" class="${filtro.vista === clave ? 'activo' : ''}">${etiqueta}</button>`).join('')}</div>
    <div class="fila hueco margen-arriba">
      <label>Estado<select id="filtroEstado"><option value="">Todos</option>${[['prueba', 'En prueba'], ['activa', 'Activos'], ['suspendida', 'Suspendidos'], ['solo_lectura', 'Solo lectura']].map(([clave, etiqueta]) => `<option value="${clave}" ${filtro.estado === clave ? 'selected' : ''}>${etiqueta}</option>`).join('')}</select></label>
      <label>Ordenar por<select id="ordenCliente">${[['creado_en', 'Fecha de alta'], ['nombre', 'Nombre'], ['plan', 'Plan'], ['usuarios', 'Usuarios'], ['prueba_hasta', 'Fin de prueba']].map(([clave, etiqueta]) => `<option value="${clave}" ${filtro.orden === clave ? 'selected' : ''}>${etiqueta}</option>`).join('')}</select></label>
      <button class="boton icono" id="dirCliente" aria-label="Cambiar sentido">${filtro.dir === 'asc' ? '↑' : '↓'}</button></div>
    <div class="fila hueco"><button class="boton" id="csvClientes">CSV</button><button class="boton" id="pdfClientes">PDF</button></div>
  </div>
  <div class="tarjeta" id="listaClientes">Cargando…</div>`, () => {
    let debounce; let ultimas = [];
    const cargar = async () => {
      const caja = seleccionar('#listaClientes');
      try {
        const resultado = await api('/plataforma/clientes', { parametros: { q: filtro.q || undefined, vista: filtro.vista, estado: filtro.estado || undefined, orden: filtro.orden, dir: filtro.dir, pagina: filtro.pagina, limite: 25 } });
        ultimas = resultado.filas;
        const acciones = filtro.vista === 'activos' ? [{ clave: 'archivar', texto: 'Archivar' }, { clave: 'suspender', texto: 'Suspender' }, { clave: 'reactivar', texto: 'Reactivar' }, { clave: 'papelera', texto: 'Papelera', peligro: true }]
          : filtro.vista === 'archivados' ? [{ clave: 'desarchivar', texto: 'Desarchivar' }, { clave: 'papelera', texto: 'Papelera', peligro: true }] : [{ clave: 'restaurar', texto: 'Restaurar' }];
        pintarTabla(caja, {
          filas: resultado.filas, seleccion: filtro.sel, acciones, total: resultado.total, pagina: resultado.pagina, limite: resultado.limite,
          titulo: (cliente) => cliente.nombre,
          detalle: (cliente) => `${NOMBRES_PLAN[cliente.plan] || cliente.plan} · ${cliente.usuarios} usuarios${cliente.estado === 'prueba' ? ' · prueba hasta ' + fechaCorta(cliente.prueba_hasta) : ''}`,
          etiqueta: etiquetaCliente,
          alAbrir: (cliente) => fichaCliente(cliente.id, cargar),
          alPagina: (pagina) => { filtro.pagina = pagina; cargar(); },
          alAccion: async (accion, idsSel) => {
            if (['papelera', 'suspender'].includes(accion) && !(await preguntar(accion === 'papelera' ? 'Mandar a la papelera' : 'Suspender clientes',
              `${idsSel.length} cliente(s). ${accion === 'suspender' ? 'Sus usuarios no podrán entrar hasta reactivarlos.' : 'Podrás restaurarlos mientras estén en la papelera.'}`, 'Continuar'))) return;
            try { const resultado = await api('/plataforma/clientes/acciones', { metodo: 'POST', cuerpo: { ids: idsSel, accion } }); filtro.sel.clear(); avisar(`${resultado.afectados} cliente(s) actualizados`); cargar(); }
            catch (error) { avisar(textoError(error)); }
          },
        });
      } catch (fallo) { caja.innerHTML = `<p class="error">${escapar(textoError(fallo))}</p>`; }
    };
    const filasExport = () => ultimas.map((cliente) => [cliente.nombre, cliente.cif || '', NOMBRES_PLAN[cliente.plan] || cliente.plan, ESTADOS_CLIENTE[cliente.estado], cliente.solo_lectura_efectiva ? 'sí' : 'no', cliente.usuarios, fechaCorta(cliente.prueba_hasta), fechaCorta(cliente.creado_en)]);
    const cabecera = ['Nombre', 'CIF', 'Plan', 'Estado', 'Solo lectura', 'Usuarios', 'Fin de prueba', 'Alta'];
    seleccionar('#buscarCliente').oninput = (evento) => { clearTimeout(debounce); debounce = setTimeout(() => { filtro.q = evento.target.value; filtro.pagina = 1; cargar(); }, 300); };
    seleccionarTodos('[data-vista-cliente]').forEach((boton) => (boton.onclick = () => { filtro.vista = boton.dataset.vistaCliente; filtro.pagina = 1; filtro.sel.clear(); vistaClientes(); }));
    seleccionar('#filtroEstado').onchange = (evento) => { filtro.estado = evento.target.value; filtro.pagina = 1; cargar(); };
    seleccionar('#ordenCliente').onchange = (evento) => { filtro.orden = evento.target.value; cargar(); };
    seleccionar('#dirCliente').onclick = (evento) => { filtro.dir = filtro.dir === 'asc' ? 'desc' : 'asc'; evento.target.textContent = filtro.dir === 'asc' ? '↑' : '↓'; cargar(); };
    seleccionar('#csvClientes').onclick = () => exportarTablaCsv('clientes', cabecera, filasExport());
    seleccionar('#pdfClientes').onclick = () => exportarTablaPdf('clientes', 'Clientes de Jornix', cabecera, filasExport());
    seleccionar('#nuevoCliente').onclick = () => nuevoCliente(cargar);
    cargar();
  });
}

function nuevoCliente(alTerminar) {
  const planes = Object.entries(NOMBRES_PLAN);
  abrirDialogo(`<h2>Nuevo cliente</h2>
    <label>Nombre de la empresa<input name="nombre" required maxlength="120"></label>
    <label>CIF<input name="cif" maxlength="20"></label>
    <label>Plan<select name="plan">${planes.map(([clave, nombre]) => `<option value="${clave}">${escapar(nombre)}</option>`).join('')}</select></label>
    <label>Email del administrador<input type="email" name="emailAdmin" required autocomplete="off"></label>
    <label>Nombre del administrador<input name="nombreAdmin" maxlength="120"></label>
    <p class="tenue peq">Le enviamos un enlace de 72 horas para elegir su contraseña. Empieza con 14 días de prueba gratuita.</p>${botonesDialogo()}`, async (_boton, formulario) => {
    const resultado = await api('/plataforma/clientes', { metodo: 'POST', cuerpo: { nombre: formulario.get('nombre').trim(), cif: formulario.get('cif').trim() || undefined, plan: formulario.get('plan'), emailAdmin: formulario.get('emailAdmin').trim(), nombreAdmin: formulario.get('nombreAdmin').trim() || undefined } });
    avisar('Cliente creado e invitación enviada'); alTerminar();
    setTimeout(() => abrirDialogo(`<h2>Invitación enviada</h2><p class="peq tenue">Si el correo no llega, comparte este enlace (vale 72 horas y una sola vez):</p>
      <input readonly value="${escapar(resultado.enlace)}" onclick="this.select()"><div class="fila hueco margen-arriba"><span class="relleno"></span><button class="boton principal" value="cancelar">Cerrar</button></div>`, async () => true), 50);
  });
}

async function fichaCliente(id, alTerminar) {
  const resultado = await api('/plataforma/clientes/' + id).catch((error) => (avisar(textoError(error)), null));
  if (!resultado) return;
  const empresa = resultado.empresa;
  abrirDialogo(`<h2>${escapar(empresa.nombre)}</h2>
    <p class="tenue peq">${resultado.uso.usuarios} de ${resultado.uso.limite_usuarios} usuarios · ${(resultado.uso.almacenamiento_bytes / 1048576).toFixed(1)} MB · alta ${fechaCorta(empresa.creado_en)}${empresa.condiciones_aceptadas_en ? ` · condiciones ${escapar(empresa.condiciones_version)} aceptadas el ${fechaCorta(empresa.condiciones_aceptadas_en)}` : ''}</p>
    <div class="fila hueco"><label>Plan<select name="plan">${Object.entries(NOMBRES_PLAN).map(([clave, nombre]) => `<option value="${clave}" ${empresa.plan === clave ? 'selected' : ''}>${escapar(nombre)}</option>`).join('')}</select></label>
      <label>Estado<select name="estado">${Object.entries(ESTADOS_CLIENTE).map(([clave, nombre]) => `<option value="${clave}" ${empresa.estado === clave ? 'selected' : ''}>${nombre}</option>`).join('')}</select></label></div>
    <label>Fin de la prueba<input type="date" name="prueba_hasta" value="${empresa.prueba_hasta ? String(empresa.prueba_hasta).slice(0, 10) : ''}"></label>
    <label class="fila casilla"><input type="checkbox" name="solo_lectura" ${empresa.solo_lectura ? 'checked' : ''}><span>Forzar solo lectura (impago u otro motivo)</span></label>
    <label>Notas internas (el cliente no las ve)<textarea name="notas_internas" rows="3" maxlength="2000">${escapar(empresa.notas_internas || '')}</textarea></label>
    <h3>Usuarios</h3>
    ${resultado.usuarios.map((usuario) => `<div class="elemento"><div class="crece"><div class="titulo">${escapar(usuario.nombre_completo || usuario.email)}</div>
      <small class="tenue">${escapar(usuario.email)} · ${usuario.rol === 'admin' ? 'Administrador' : 'Empleado'}${usuario.activo ? '' : ' · baja'}</small></div>
      ${usuario.activo ? `<button type="button" class="boton" data-como="${usuario.id}">Entrar como</button>` : ''}</div>`).join('')}
    <label class="fila casilla margen-arriba"><input type="checkbox" id="comoEscritura"><span>Entrar con permiso de escritura (queda registrado)</span></label>
    <h3>Actividad reciente</h3>
    <div style="max-height:160px;overflow:auto">${resultado.actividad.length ? resultado.actividad.map((registro) => `<div class="peq"><span class="tenue">${new Date(registro.creado_en).toLocaleString('es-ES')}</span> ${escapar(nombreActividad(registro.tipo))}${registro.usuario ? ' · ' + escapar(registro.usuario) : ''}${registro.suplantador ? ' (vía ' + escapar(registro.suplantador) + ')' : ''}</div>`).join('') : '<p class="tenue peq">Sin actividad.</p>'}</div>
    ${botonesDialogo(empresa.borrada_en ? '<button class="boton peligro" value="borrar" formnovalidate>Borrar definitivamente</button>' : '')}`, async (boton, formulario) => {
    if (boton === 'borrar') {
      // La confirmación usa el mismo diálogo, así que se cierra este y se pregunta después
      seleccionar('#dialogo').close();
      setTimeout(async () => {
        if (!(await preguntar('Borrado definitivo', `Se borrarán ${escapar(empresa.nombre)} y todos sus datos (usuarios, fichajes, archivos). No se puede deshacer.`, 'Borrar para siempre'))) return;
        try { await api('/plataforma/clientes/' + id, { metodo: 'DELETE' }); avisar('Cliente borrado'); alTerminar(); } catch (err) { avisar(textoError(err)); }
      }, 50);
      return true;
    }
    await api('/plataforma/clientes/' + id, { metodo: 'PATCH', cuerpo: {
      plan: formulario.get('plan'), estado: formulario.get('estado'), prueba_hasta: formulario.get('prueba_hasta') || undefined,
      solo_lectura: formulario.get('solo_lectura') === 'on', notas_internas: formulario.get('notas_internas') } });
    avisar('Cliente guardado'); alTerminar();
  });
  seleccionarTodos('[data-como]').forEach((boton) => (boton.onclick = async () => {
    try { const escritura = seleccionar('#comoEscritura').checked; seleccionar('#dialogo').close(); await entrarComo(`/plataforma/clientes/${id}/entrar-como`, { usuario_id: boton.dataset.como, escritura }); }
    catch (err) { avisar(textoError(err)); }
  }));
}

async function vistaSugerencias() {
  const filtro = vistaSugerencias.filtro || 'nueva';
  mostrar(`<div class="tarjeta"><h2>Sugerencias</h2><div class="segmento ancho" id="filtroSugerencias">${[['nueva', 'Nuevas'], ['', 'Todas'], ['planificada', 'Planificadas'], ['hecha', 'Hechas']].map(([clave, etiqueta]) => `<button data-estado="${clave}" class="${filtro === clave ? 'activo' : ''}">${etiqueta}</button>`).join('')}</div></div>
    <div class="tarjeta" id="listaSugerencias">Cargando…</div>`, async () => {
    seleccionarTodos('#filtroSugerencias button').forEach((boton) => (boton.onclick = () => { vistaSugerencias.filtro = boton.dataset.estado; vistaSugerencias(); }));
    const filas = await api('/plataforma/sugerencias', { parametros: { estado: filtro || undefined } }).catch((error) => (avisar(textoError(error)), []));
    seleccionar('#listaSugerencias').innerHTML = filas.length ? filas.map((sugerencia) => `<div class="elemento"><div class="crece abrir" data-id="${sugerencia.id}"><div class="titulo">${escapar(sugerencia.titulo)}</div>
      <small class="tenue">${TIPOS_SUGERENCIA[sugerencia.tipo]} · ${escapar(sugerencia.empresa)} · ${escapar(sugerencia.usuario)} · ${fechaCorta(sugerencia.creado_en)}${sugerencia.pantalla ? ' · desde ' + escapar(sugerencia.pantalla) : ''}</small></div>
      <span class="etiqueta ${sugerencia.estado}">${ESTADOS_SUGERENCIA[sugerencia.estado]}</span></div>`).join('') : '<div class="vacio">Sin sugerencias</div>';
    seleccionarTodos('#listaSugerencias .abrir').forEach((elemento) => (elemento.onclick = () => {
      const sugerencia = filas.find((candidata) => candidata.id === elemento.dataset.id);
      abrirDialogo(`<h2>${escapar(sugerencia.titulo)}</h2><p class="tenue peq">${TIPOS_SUGERENCIA[sugerencia.tipo]} · ${escapar(sugerencia.empresa)} · ${escapar(sugerencia.usuario)}</p><p style="white-space:pre-wrap">${escapar(sugerencia.descripcion)}</p>
        <label>Estado<select name="estado">${Object.entries(ESTADOS_SUGERENCIA).map(([clave, nombre]) => `<option value="${clave}" ${sugerencia.estado === clave ? 'selected' : ''}>${nombre}</option>`).join('')}</select></label>
        <label>Respuesta para la persona (le llega como aviso)<textarea name="respuesta" rows="3" maxlength="2000">${escapar(sugerencia.respuesta || '')}</textarea></label>${botonesDialogo()}`, async (_boton, formulario) => {
        await api('/plataforma/sugerencias/' + sugerencia.id, { metodo: 'PATCH', cuerpo: { estado: formulario.get('estado'), respuesta: formulario.get('respuesta').trim() || undefined } });
        avisar('Guardado'); vistaSugerencias();
      });
    }));
  });
}

const ETIQUETAS_ACTIVIDAD = { cliente_creado: 'Cliente creado', cliente_modificado: 'Cliente modificado', entrar_como: 'Entró como otra persona', accion_como: 'Acción viendo otra cuenta',
  inicio_sesion: 'Inicio de sesión', alta_usuario: 'Alta de usuario', cliente_archivar: 'Cliente archivado', cliente_papelera: 'Cliente a la papelera', cliente_suspender: 'Cliente suspendido', usuario_modificado: 'Usuario modificado', invitacion_creada: 'Invitación creada', exportacion_datos: 'Exportación de datos', sugerencia_respondida: 'Sugerencia respondida' };
const nombreActividad = (tipo) => ETIQUETAS_ACTIVIDAD[tipo] || tipo.replace(/_/g, ' ');

/** Actividad: la plataforma ve todo; el administrador del cliente, solo lo de su empresa. */
async function vistaActividad() {
  const plataforma = ESTADO.usuario.rol === 'superadmin';
  const filtro = vistaActividad.filtro || (vistaActividad.filtro = { tipo: '', desde: '', hasta: '', pagina: 1 });
  mostrar(`<div class="tarjeta"><h2>Actividad</h2>
    <div class="fila hueco"><label>Tipo<input id="filtroTipo" value="${escapar(filtro.tipo)}" placeholder="entrar_como…"></label><label>Desde<input type="date" id="filtroDesde" value="${filtro.desde}"></label><label>Hasta<input type="date" id="filtroHasta" value="${filtro.hasta}"></label></div>
    <div class="fila hueco"><button class="boton" id="csvActividad">CSV</button></div></div><div class="tarjeta" id="listaActividad">Cargando…</div>`, async () => {
    let filas = [];
    const cargar = async () => {
      try {
        const resultado = await api(plataforma ? '/plataforma/actividad' : '/actividad', { parametros: { tipo: filtro.tipo || undefined, desde: filtro.desde || undefined, hasta: filtro.hasta ? filtro.hasta + 'T23:59:59' : undefined, pagina: filtro.pagina, limite: 50 } });
        filas = resultado.filas;
        seleccionar('#listaActividad').innerHTML = (filas.length ? filas.map((fila) => `<div class="elemento"><div class="crece"><div class="titulo texto-libre">${escapar(nombreActividad(fila.tipo))}</div>
          <small class="tenue">${new Date(fila.creado_en).toLocaleString('es-ES')}${fila.empresa ? ' · ' + escapar(fila.empresa) : ''}${fila.usuario ? ' · ' + escapar(fila.usuario) : ''}${fila.suplantador ? ' · vía ' + escapar(fila.suplantador) : ''}${fila.ip ? ' · ' + escapar(fila.ip) : ''}</small></div></div>`).join('') : '<div class="vacio">Sin actividad</div>')
          + `<div class="fila margen-arriba"><button class="boton" id="actAnterior" ${filtro.pagina <= 1 ? 'disabled' : ''}>←</button><span class="tenue peq">Página ${filtro.pagina}</span><button class="boton" id="actSiguiente" ${filas.length < resultado.limite ? 'disabled' : ''}>→</button></div>`;
        seleccionar('#actAnterior').onclick = () => { filtro.pagina--; cargar(); }; seleccionar('#actSiguiente').onclick = () => { filtro.pagina++; cargar(); };
      } catch (error) { seleccionar('#listaActividad').innerHTML = `<p class="error">${escapar(textoError(error))}</p>`; }
    };
    const refrescar = () => { filtro.tipo = seleccionar('#filtroTipo').value.trim(); filtro.desde = seleccionar('#filtroDesde').value; filtro.hasta = seleccionar('#filtroHasta').value; filtro.pagina = 1; cargar(); };
    ['#filtroTipo', '#filtroDesde', '#filtroHasta'].forEach((selector) => (seleccionar(selector).onchange = refrescar));
    seleccionar('#csvActividad').onclick = () => exportarTablaCsv('actividad', ['Fecha', 'Tipo', 'Empresa', 'Usuario', 'Vía', 'IP'], filas.map((fila) => [new Date(fila.creado_en).toLocaleString('es-ES'), fila.tipo, fila.empresa || '', fila.usuario || '', fila.suplantador || '', fila.ip || '']));
    cargar();
  });
}

async function vistaSalud() {
  mostrar('<div class="tarjeta centro tenue">Cargando…</div>');
  const salud = await api('/plataforma/salud').catch((error) => (mostrar(`<div class="tarjeta">${escapar(textoError(error))}</div>`), null));
  if (!salud) return;
  const fila = (titulo, valor, bien) => `<div class="elemento"><div class="crece">${titulo}</div><span class="etiqueta ${bien === false ? 'pendiente' : bien ? 'aprobada' : ''}">${escapar(valor)}</span></div>`;
  mostrar(`<div class="tarjeta"><div class="fila"><h2 class="sin-margen">Salud del sistema</h2><span class="etiqueta ${salud.semaforo === 'ok' ? 'aprobada' : 'pendiente'}">${salud.semaforo === 'ok' ? 'Todo bien' : 'Revisar'}</span></div>
    ${salud.avisos.map((aviso) => `<p class="peq">⚠️ ${escapar(aviso)}</p>`).join('')}</div>
  <div class="tarjeta">${fila('Base de datos', `${salud.base_datos.ms} ms`, salud.base_datos.ok && salud.base_datos.ms < 1000)}
    ${fila('Accesos fallidos (24 h)', String(salud.accesos.fallidos_24h))}${fila('Cuentas bloqueadas ahora', String(salud.accesos.bloqueos_activos), salud.accesos.bloqueos_activos <= 5)}
    ${fila('Sesiones activas', String(salud.sesiones_activas))}${fila('Archivos guardados', (salud.almacenamiento.archivos_bytes / 1048576).toFixed(1) + ' MB')}
    ${salud.almacenamiento.disco ? fila('Disco libre', `${salud.almacenamiento.disco.libre_gb} de ${salud.almacenamiento.disco.total_gb} GB`, salud.almacenamiento.disco.libre_gb >= 2) : ''}
    ${fila('Copia de seguridad', salud.copias === 'sin configurar' ? 'sin configurar' : salud.copias ? (salud.copias.ok ? 'correcta · ' + new Date(salud.copias.ultima).toLocaleString('es-ES') : 'falló') : 'sin datos', salud.copias === 'sin configurar' ? undefined : !!salud.copias?.ok)}
    ${fila('Correo (SMTP)', salud.correo, salud.correo === 'configurado')}${fila('Stripe', salud.stripe)}
    ${fila('Versión de Node', salud.versiones.node)}${fila('Migraciones', `${salud.versiones.migraciones} · ${salud.versiones.ultima_migracion}`)}</div>`);
}

// ───────── ADMINISTRADOR: suscripción, actividad y exportar datos (dentro de «Más») ─────────
async function pintarSuscripcion() {
  const caja = seleccionar('#cajaSuscripcion'); if (!caja) return;
  const suscripcion = await api('/suscripcion').catch(() => null);
  if (!suscripcion) { caja.innerHTML = '<p class="tenue peq">Sin conexión</p>'; return; }
  const pct = Math.min(100, Math.round((suscripcion.uso.usuarios / suscripcion.uso.limite_usuarios) * 100));
  const estado = suscripcion.solo_lectura ? 'Solo lectura' : suscripcion.estado === 'prueba' ? `Prueba gratuita hasta el ${fechaCorta(suscripcion.prueba_hasta)}` : 'Activa';
  caja.innerHTML = `<div class="fila"><div><div class="titulo">Plan ${escapar(suscripcion.plan.nombre)}</div><small class="tenue">${estado}</small></div><span class="etiqueta ${suscripcion.solo_lectura ? 'pendiente' : 'aprobada'}">${suscripcion.solo_lectura ? 'Solo lectura' : 'Al día'}</span></div>
    <p class="peq margen-arriba sin-margen">Usuarios: ${suscripcion.uso.usuarios} de ${suscripcion.uso.limite_usuarios}</p><div class="progreso"><div style="width:${pct}%"></div></div>
    <p class="peq tenue">Archivos: ${(suscripcion.uso.almacenamiento_bytes / 1048576).toFixed(1)} MB de ${(suscripcion.uso.limite_almacenamiento_bytes / 1048576).toFixed(0)} MB · ${formatoEuros(suscripcion.plan.precio_centimos / 100)}/${suscripcion.plan.periodicidad === 'mes' ? 'mes' : 'año'} IVA incluido</p>
    <p class="tenue peq">Para cambiar de plan o pagar, escríbenos: pronto podrás hacerlo desde aquí.</p>`;
}

// ───────── Arranque de la parte de plataforma ─────────
setInterval(actualizarContadorAvisos, 60000);
seleccionar('#botonAvisos').onclick = abrirAvisos;
seleccionar('#botonSugerir').onclick = sugerirMejora;
seleccionar('#botonPerfil').onclick = () => irAVista('mas');

// ───────── PWA: instalación y service worker ─────────
let avisoInstalacion = null;
window.addEventListener('beforeinstallprompt', (evento) => { evento.preventDefault(); avisoInstalacion = evento; seleccionar('#botonInstalar').hidden = false; });
seleccionar('#botonInstalar').addEventListener('click', async () => {
  if (!avisoInstalacion) return;
  avisoInstalacion.prompt(); await avisoInstalacion.userChoice; avisoInstalacion = null; seleccionar('#botonInstalar').hidden = true;
});
if ('serviceWorker' in navigator && !esNativa && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

arrancar().catch((error) => mostrar(`<div class="tarjeta">${escapar(textoError(error))}</div>`));
