# Jornix: reglas de trabajo

Este repo sigue las normas comunes de los SaaS de Fran: [docs/REQUISITOS-SAAS.md](docs/REQUISITOS-SAAS.md). Si algo de aquí choca con ese documento, manda el documento.

## Reglas que no se saltan

- **Git**: commits solo a nombre de `fcomanuel00`. Nada de `Co-Authored-By`, `Claude-Session` ni menciones a Claude en commits o PR. Mensajes en español.
- **Idioma**: todo en español, también los identificadores del código (clases, funciones, variables, tablas, campos, rutas). Inglés solo lo que impone el lenguaje o el framework. Sin tildes ni ñ en identificadores (`anio`, `peticion`).
- **Paso a paso**: un paso cada vez y esperar confirmación antes del siguiente.
- **Comandos explicados** en una tabla `Parte | Qué hace`. Local: Windows PowerShell en `C:\Proyectos`. VPS: bash. Nada de herramientas gráficas de base de datos.
- **Aislamiento**: el id de empresa sale siempre de la sesión, nunca del cliente. Si un recurso no es tuyo, respuesta **404**, no 403. Cada módulo nuevo lleva su test de acceso cruzado.
- **Validación estricta** de entradas (`ValidationPipe` con `whitelist` y `forbidNonWhitelisted`).

## Cómo está hecho

- API: NestJS 12 en ESM (imports con `.js`), SQL puro con `pg` (`api/src/bd.service.ts`), migraciones en `api/migraciones/` que se aplican al arrancar.
- Web: JS sin compilación en `app/www/`. La configuración va en `configuracion.js` (`window.CONFIGURACION_JORNIX`).
- Mapa de módulos: [.claude/mapa.md](.claude/mapa.md).

## Comprobar antes de subir

- `cd api && npm test` (necesita PostgreSQL y `DATABASE_URL`).
- `node --check app/www/app.js`.
