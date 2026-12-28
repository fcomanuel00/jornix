# Mapa de Jornix

Léelo antes de abrir archivos: indica qué tocar para cada cosa.

## API (`api/src/`)

| Nodo | Archivo | Depende de | Rutas |
|---|---|---|---|
| Arranque | `main.ts`, `app.module.ts` | todos | sirve `/api` y la web estática |
| Base de datos | `bd.service.ts` | `pg` | `consulta`, `una`, `transaccion`, `migrar` |
| Acceso | `acceso/acceso.guard.ts`, `acceso.controller.ts`, `seguridad.controller.ts`, `sesiones.service.ts`, `bloqueo.ts`, `contrasenas.ts` | Bd, Cifrado, Correos | `/acceso/*`, `/yo`, `/2fa/*`, `/sesiones` |
| Cifrado | `cifrado.service.ts` | env CLAVES_CIFRADO | AES-256-GCM con rotación |
| Correo | `correo.service.ts` | SMTP_* | recuperar contraseña, invitaciones |
| Empresa | `empresa/empresa.controller.ts` | Bd, Acceso | `/empresa`, `/usuarios`, `/invitaciones` |
| Jornada | `jornada/jornada.controller.ts` | Bd, Acceso, `fichar()` SQL | `/fichaje`, `/jornadas`, `/equipo/estado`, `/auditoria` |
| Ausencias | `ausencias/ausencias.controller.ts` | Bd, Acceso | `/ausencias` |
| Archivos | `archivos/archivos.controller.ts` | Bd, Acceso, multer | `/nominas`, `/documentos` |
| Salud | `salud.controller.ts` | nada | `/salud` |

Base de datos: `api/migraciones/001_inicial.sql` (tablas, trigger `auditar_jornada`, función `fichar`).
Tests: `api/test/api.test.ts`.

## Web (`app/www/`)

| Nodo | Archivo | Qué hace |
|---|---|---|
| Página | `index.html` | Estructura, barra de pestañas, diálogo |
| Lógica | `app.js` | Vistas: fichar, historial, ausencias, archivo (nóminas/documentos), más (perfil, empresa, equipo) |
| Estilos | `estilos.css` | Tema y componentes |
| Configuración | `configuracion.js` | `URL_API`, `URL_WEB` (el APK la sobrescribe al compilar) |
| Sin conexión | `sw.js` | Caché de la interfaz |
| Instalable | `manifest.webmanifest`, `iconos/` | PWA |

## Fuera del código

- `.github/workflows/api.yml`: tests de la API. `android.yml`: APK.
- `deploy/`: producción en VPS (pendiente pasar a Nginx, bloque de infraestructura).
