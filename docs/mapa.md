# Mapa de Jornix

Léelo antes de abrir archivos: indica qué tocar para cada cosa.

## API (`api/src/`)

| Nodo | Archivo | Depende de | Rutas |
|---|---|---|---|
| Arranque | `main.ts`, `app.module.ts` | todos | sirve `/api` y la web estática |
| Base de datos | `bd.service.ts` (clase `BaseDatos`) | `pg` | `consulta`, `una`, `transaccion`, `migrar` |
| Acceso | `acceso/acceso.guard.ts`, `acceso.controller.ts`, `seguridad.controller.ts`, `sesiones.service.ts`, `bloqueo.ts`, `contrasenas.ts` | BaseDatos, Cifrado, Correos | `/acceso/*`, `/yo`, `/2fa/*`, `/sesiones` |
| Cifrado | `cifrado.service.ts` | env CLAVES_CIFRADO | AES-256-GCM con rotación |
| Correo | `correo.service.ts` | SMTP_* | recuperar contraseña, invitaciones |
| Empresa | `empresa/empresa.controller.ts` | BaseDatos, Acceso | `/empresa`, `/usuarios`, `/invitaciones` |
| Jornada | `jornada/jornada.controller.ts` | BaseDatos, Acceso, `fichar()` SQL | `/fichaje`, `/jornadas`, `/equipo/estado`, `/auditoria` |
| Ausencias | `ausencias/ausencias.controller.ts` | BaseDatos, Acceso | `/ausencias` |
| Archivos | `archivos/archivos.controller.ts` | BaseDatos, Acceso, multer | `/nominas`, `/documentos` |
| Salud | `salud.controller.ts` | nada | `/salud` |
| Planes | `config/planes.ts` | nada | planes, precios (céntimos), límites, `enSoloLectura()` |
| Actividad | `actividad.service.ts` | BaseDatos | tabla `actividad` (solo inserción) |
| Avisos | `avisos/avisos.service.ts`, `avisos.controller.ts` | BaseDatos, Correos | `/avisos`, `/avisos/contador`, `/avisos/leer` (campana) |
| Sugerencias | `sugerencias/sugerencias.controller.ts` | BaseDatos, Avisos | `/sugerencias`, `/sugerencias/mias` |
| Plataforma | `plataforma/plataforma.controller.ts` (solo superadmin; para el resto 404) | BaseDatos, Sesiones, Actividad | `/plataforma/*`: resumen, clientes (+acciones, entrar-como), actividad, sugerencias, salud |
| Comandos | `cli.ts` | BaseDatos | `npm run superadmin -- crear-superadmin <email> "<Nombre>"`, `restablecer-2fa <email>` |

Base de datos: `api/migraciones/001_inicial.sql` (tablas, trigger `auditar_jornada`, función `fichar`).
Tests: `api/test/api.test.ts`.

## Web (`app/www/`)

| Nodo | Archivo | Qué hace |
|---|---|---|
| Página | `index.html` | Estructura, barra de pestañas, diálogo |
| Lógica | `app.js` | Vistas del equipo: fichar, historial, ausencias, archivo, más (perfil, empresa, equipo, suscripción, sugerencias). Vistas de plataforma: resumen, clientes, sugerencias, actividad, salud. Componentes: `pintarTabla` (selección múltiple, acciones en bloque, paginación), `preguntar`, campana, banner «entrar como» |
| Estilos | `estilos.css` | Tema y componentes |
| Configuración | `configuracion.js` | `URL_API`, `URL_WEB` (el APK la sobrescribe al compilar) |
| Sin conexión | `sw.js` | Caché de la interfaz |
| Instalable | `manifest.webmanifest`, `iconos/` | PWA |

## Nombres y lint

La regla `id-length` (mínimo 3 letras, solo `id`) está en `api/eslint.config.mjs` (API y pruebas) y `eslint.config.mjs` (web y demo). Se lanza con `npm run lint` y `npm run lint:web` en `api/`.

## Fuera del código

- `.github/workflows/api.yml`: tests de la API. `android.yml`: APK.
- `deploy/`: producción en VPS (pendiente pasar a Nginx, bloque de infraestructura).
