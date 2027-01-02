// Service worker de Jornix: la interfaz funciona sin conexión; los datos siempre van a la red.
const VERSION = 'jornix-v1.3.0';
const ARCHIVOS_BASE = ['./', 'index.html', 'estilos.css', 'app.js', 'configuracion.js', 'manifest.webmanifest',
  'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js', 'iconos/icono-192.png', 'iconos/icono-512.png'];

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(ARCHIVOS_BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((clave) => clave !== VERSION).map((clave) => caches.delete(clave))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // Red primero para tener siempre la última versión; caché si no hay conexión
  evento.respondWith(
    fetch(evento.request).then((res) => {
      if (res.ok) { const copia = res.clone(); caches.open(VERSION).then((cache) => cache.put(evento.request, copia)); }
      return res;
    }).catch(() => caches.match(evento.request, { ignoreSearch: true }).then((respuesta) => respuesta || caches.match('index.html')))
  );
});
