# Jornix ⏱

SaaS de control horario para empresas: fichaje, vacaciones, nóminas y documentos.
Una sola web (PWA instalable) que también se empaqueta como **APK Android** con Capacitor.

| Parte | Tecnología | Carpeta |
|---|---|---|
| API | NestJS 12 + PostgreSQL (`pg`, SQL puro) + JWT | `api/` |
| Web / PWA | HTML + CSS + JS sin compilación, service worker | `app/www/` |
| Android | Capacitor 9 (APK compilado por GitHub Actions) | `app/android/` |

## Funciones

- **Fichaje**: iniciar jornada, pausa, reanudar y finalizar. Hora del servidor (no manipulable desde el móvil). Funciona **sin conexión**: guarda el fichaje y lo sincroniza al volver la red (máx. 72 h, queda marcado como "offline").
- **Historial** por semana o mes, con horas trabajadas y saldo frente a la jornada pactada.
- **Exportar** el registro de jornada a **CSV** y **PDF** (con datos de empresa/trabajador y firmas), como pide el art. 34.9 del Estatuto de los Trabajadores.
- **Correcciones** del administrador con motivo obligatorio y **auditoría** de cada cambio (quién, cuándo, antes/después).
- **Ausencias**: vacaciones, asuntos propios, bajas, permisos y festivos. El empleado solicita; el admin aprueba o rechaza. Contador de días laborables disponibles.
- **Nóminas**: el admin las sube (PDF), el empleado las ve y descarga; se marca cuándo la abrió.
- **Documentos**: de empresa (para todos) o personales (contratos, justificantes…). El empleado puede subir sus justificantes.
- **Multiempresa**: cada empresa solo ve sus datos. Alta de empresa → el creador es admin → invita a su equipo con un código de un solo uso.
- **Equipo**: quién está trabajando ahora, roles (admin/empleado), dar de baja, asignar nueva contraseña.

## Arrancar en local

Con Docker (lo más rápido):

```bash
docker compose up --build
# abre http://localhost:3000
```

Sin Docker (necesitas Node 22+ y PostgreSQL 14+):

```bash
cd api
cp .env.example .env        # pon tu DATABASE_URL y un JWT_SECRET largo (openssl rand -hex 32)
npm install
npm run dev                 # aplica las migraciones y sirve API + web en http://localhost:3000
```

Las migraciones (`api/migraciones/*.sql`) se aplican solas al arrancar.

## Crear el superadmin

El superadmin no se registra por la web: se crea con un comando en el servidor (en el VPS, dentro del contenedor de la API).

```bash
docker compose exec api node dist/src/cli.js crear-superadmin info@framarketing.es "Fran"
```

| Parte | Qué hace |
|---|---|
| `docker compose exec api` | Ejecuta un comando dentro del contenedor de la API |
| `node dist/src/cli.js` | Programa de comandos de Jornix |
| `crear-superadmin` | Crea la cuenta de plataforma y el cliente interno «Plataforma Jornix» |
| `info@framarketing.es "Fran"` | Email y nombre |

Imprime un enlace de un solo uso (24 h) para elegir la contraseña; al entrar hay que configurar el autenticador. Si pierdes el móvil: `node dist/src/cli.js restablecer-2fa info@framarketing.es`. En local: `cd api && npm run superadmin -- crear-superadmin <email> "<Nombre>"`.

## Tests

```bash
cd api
DATABASE_URL=postgres://... JWT_SECRET=... NODE_ENV=test npm test
```

26 pruebas de extremo a extremo contra PostgreSQL real: alta, invitaciones, permisos, fichaje completo, modo offline, auditoría, ausencias, nóminas/documentos **aislamiento entre empresas** y la regla de responder 404 (no 403) si un recurso no es tuyo. Se ejecutan en GitHub Actions en cada cambio de `api/`.

## APK Android

GitHub Actions (`.github/workflows/android.yml`) compila el APK en cada cambio de `app/` y lo deja en la pestaña **Actions → última ejecución → Artifacts → jornix-apk**. Si publicas una *release*, el APK se adjunta a ella.

Antes, define en **Settings → Secrets and variables → Actions → Variables**:

- `JORNIX_API_URL`: URL pública de la API, p. ej. `https://jornix.tudominio.es/api` (debe ser HTTPS).
- `JORNIX_APP_URL`: URL pública de la web (para los enlaces de invitación).

Para compilar en tu PC: Android Studio + JDK 21, luego `cd app && npm install && npm run apk`.

## Despliegue

Para tu propio servidor, sigue [deploy/README.md](deploy/README.md) (Docker + HTTPS automático + copias diarias).

`api/Dockerfile` genera una imagen con la API y la web juntas (misma URL, sin CORS). Sirve en cualquier sitio que ejecute Docker + PostgreSQL (Railway, Render, Fly.io, un VPS…). Variables:

| Variable | Descripción |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL |
| `DATABASE_SSL` | `true` si el proveedor exige SSL |
| `JWT_SECRET` | Clave de al menos 32 caracteres |
| `CORS_ORIGINS` | Orígenes permitidos separados por comas. Para la app Android incluye `https://localhost` |
| `PORT` | Puerto (por defecto 3000) |
| `NODE_ENV` | `production` en el servidor (exige `CLAVES_CIFRADO`) |
| `CLAVES_CIFRADO` | Claves AES-256-GCM `id:base64` separadas por comas; la última cifra, todas descifran |
| `URL_WEB` | URL pública de la web (enlaces de los correos) |
| `COOKIE_SEGURA` | `true` para marcar las cookies como Secure |
| `ALTA_PUBLICA` | `false` cierra el alta de empresas por la web (solo por invitación o desde Plataforma) |
| `ESTADO_COPIAS` | Ruta de un JSON `{"ultima":"…","ok":true}` que deja el script de copias; alimenta la pantalla Salud |
| `SMTP_HOST`, `SMTP_PUERTO`, `SMTP_SEGURO`, `SMTP_USUARIO`, `SMTP_CLAVE`, `SMTP_DESDE` | Correo saliente (cualquier proveedor SMTP) |

## API (resumen)

Todas bajo `/api`, con `Authorization: Bearer <token>` salvo registro, entrada y salud.

```
POST /acceso/registro   POST /acceso/entrar   POST /acceso/salir   GET|PATCH /yo   GET /salud
POST /acceso/olvido     POST /acceso/restablecer
GET /2fa   POST /2fa/preparar|activar|verificar|desactivar|codigos
GET|DELETE /sesiones    DELETE /sesiones/:id
PATCH /empresa          GET /usuarios         PATCH /usuarios/:id     POST|GET /invitaciones   DELETE /invitaciones/:codigo
POST /fichaje           GET /fichaje/hoy      GET|POST /jornadas      PATCH|DELETE /jornadas/:id
GET /equipo/estado      GET /auditoria
GET /suscripcion        GET /actividad        GET /empresa/exportar   POST /usuarios/:id/entrar-como
GET /avisos             GET /avisos/contador  POST /avisos/leer
POST /sugerencias       GET /sugerencias/mias
POST /acceso/salir-como
# Solo superadmin (para los demás, 404):
GET /plataforma/resumen|planes|salud|actividad|sugerencias   PATCH /plataforma/sugerencias/:id
GET|POST /plataforma/clientes   GET|PATCH|DELETE /plataforma/clientes/:id
POST /plataforma/clientes/acciones   POST /plataforma/clientes/:id/entrar-como
GET|POST /ausencias     PATCH|DELETE /ausencias/:id
GET|POST /nominas       GET /nominas/:id/archivo      DELETE /nominas/:id
GET|POST /documentos    GET /documentos/:id/archivo   DELETE /documentos/:id
```

## Estructura por bloques

| Bloque | Qué contiene | Dónde |
|---|---|---|
| Base de datos | Tablas, triggers de auditoría y función `fichar()` | `api/migraciones/` |
| Acceso | Registro, entrada, sesiones, autenticador, recuperar contraseña | `api/src/acceso/` |
| Empresa | Datos de empresa, usuarios, invitaciones, suscripción, actividad y exportar datos | `api/src/empresa/` |
| Plataforma | Superadmin: clientes, planes, entrar como, salud, sugerencias | `api/src/plataforma/`, `api/src/cli.ts` |
| Avisos y sugerencias | Campana y botón «Sugerir una mejora» | `api/src/avisos/`, `api/src/sugerencias/` |
| Jornada | Fichaje, jornadas, equipo y auditoría | `api/src/jornada/` |
| Ausencias | Vacaciones, permisos y aprobación | `api/src/ausencias/` |
| Archivos | Nóminas y documentos (bytea) | `api/src/archivos/` |
| Web/PWA | Interfaz, service worker, configuración | `app/www/` |
| Android | Proyecto Capacitor | `app/android/` |
| Despliegue | Docker compose de producción y copias | `deploy/` |
| Documentación | Requisitos, reglas y mapa | `docs/`, `CLAUDE.md`, `.claude/mapa.md` |

## Pendiente / siguientes pasos

- Firma del empleado en el registro mensual y notificaciones push.
- Cobro de los planes con Stripe (paso 9; los planes y el solo lectura ya funcionan).
- APK firmado para Google Play (hoy se genera APK *debug*, instalable directamente).
