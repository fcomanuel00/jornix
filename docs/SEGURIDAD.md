# Seguridad de Jornix (nivel **alta**)

Jornix guarda nóminas, DNI, registros de jornada y (próximamente) partes de baja y denuncias de acoso. Por eso aplica el nivel de seguridad **alta** de `docs/REQUISITOS-SAAS.md` (sección 1.10).

## Qué está hecho

| Medida | Cómo funciona | Dónde |
|---|---|---|
| Contraseñas | Argon2id (19 MiB, 2 pasadas), entre 12 y 128 caracteres. Los hashes bcrypt antiguos se renuevan solos al entrar y quien tenga una clave corta debe cambiarla | `api/src/acceso/contrasenas.ts` |
| Bloqueo | 5 fallos por email o 30 por IP en 15 min bloquean 15 min. Guardado en BD. Mismo mensaje y mismo tiempo de cálculo si el email no existe | `bloqueo.ts`, tabla `intentos_acceso` |
| Sesiones | Una fila en BD por sesión (token aleatorio, solo se guarda su sha256). Caducan a las 24 h sin uso y a los 30 días como tope. Se revocan al instante al cambiar contraseña, rol, baja o quitar el autenticador | `sesiones.service.ts`, tabla `sesiones` |
| Cookies y CSRF | La web usa cookie `HttpOnly`, `SameSite=Strict` y `Secure`. Las peticiones que modifican datos exigen cabecera `x-csrf-token` derivada con HMAC del token de sesión. La app Android usa cabecera `Authorization` (sin cookies, no es vulnerable a CSRF) | `acceso.guard.ts` |
| Autenticador (TOTP) | Obligatorio para administradores; opcional para empleados. Código de 6 cifras, un solo uso por código, 10 códigos de recuperación (guardados con hash), dispositivos de confianza 90 días. El secreto se guarda cifrado | `seguridad.controller.ts` |
| Fases de sesión | Tras la contraseña, una sesión nace `pendiente_2fa` o `configurar_2fa`: solo puede usar las rutas del autenticador hasta completar el paso | `acceso.guard.ts` |
| Recuperar contraseña | Enlace de un solo uso y 1 h; cierra todas las sesiones; misma respuesta exista o no el email; máximo 3 solicitudes por hora | `acceso.controller.ts` |
| Invitaciones | Enlace de un solo uso, 72 h, código de 16 caracteres, opcionalmente ligado a un email y anulable. La persona elige su contraseña (nunca se envían contraseñas) | `empresa.controller.ts` |
| Cifrado | AES-256-GCM con rotación de claves (`CLAVES_CIFRADO`, la última cifra y todas descifran) | `cifrado.service.ts` |
| Aislamiento | El id de empresa sale siempre de la sesión; si algo no es tuyo, 404. Pruebas automáticas de acceso cruzado | `api/test/api.test.ts` |
| Superadmin | Solo se crea con el comando `crear-superadmin` en el servidor (nunca por la web). Recibe un enlace de 24 h y un solo uso para elegir contraseña; el autenticador es obligatorio. Su zona `/plataforma` responde 404 a cualquier otro usuario | `cli.ts`, `plataforma.controller.ts` |
| Entrar como | El superadmin (a un cliente) y el administrador (a un empleado suyo) pueden ver su cuenta: por defecto solo lectura, 2 h máximo, nunca se pueden cambiar contraseña, autenticador ni sesiones desde ahí, y cada acción queda en `actividad` con quién la hizo | `sesiones.service.ts`, `acceso.guard.ts` |
| Actividad | Tabla de solo inserción (un trigger impide `UPDATE`, `DELETE` y `TRUNCATE`) y sin clave foránea, así que sobrevive al borrado de un cliente. Cada empresa solo ve la suya | migración `004_plataforma.sql` |
| Suspensión y solo lectura | Una empresa suspendida no puede entrar y sus sesiones se cierran al instante. En solo lectura (impago o prueba terminada) todo lo que modifica datos devuelve 402 | `acceso.guard.ts`, `config/planes.ts` |
| Condiciones | Para crear cuenta hay que aceptar las condiciones; se guarda fecha y versión | `acceso.controller.ts` |
| Entradas | `ValidationPipe` con `whitelist` y `forbidNonWhitelisted`; SQL siempre parametrizado; cabeceras con `helmet` | `main.ts` |

## Pendiente (ver `docs/plan.md`)

- Cifrado de archivos (nóminas, documentos) con rotación y antivirus en las subidas, tipo real del archivo.
- Auditoría inmutable de todo el sistema (hoy solo las jornadas).
- Contenedores endurecidos y Nginx (bloque de infraestructura).
- Auditoría final por un agente distinto antes de lanzar.

## Rotar la clave de cifrado

1. Genera otra: `openssl rand -base64 32`.
2. Añádela al final: `CLAVES_CIFRADO=1:<antigua>,2:<nueva>`. Lo nuevo se cifra con la 2; lo antiguo se sigue leyendo con la 1.
3. Cuando todo se haya vuelto a cifrar, puedes retirar la antigua. Guarda siempre una copia de las claves fuera del servidor: sin ellas, los datos cifrados no se pueden recuperar.
