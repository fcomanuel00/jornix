# Plan de Jornix

Estado del desarrollo por pasos (seguridad nivel **alta**). Se marca al terminar cada punto.

| Paso | Contenido | Estado |
|---|---|---|
| 1 | Código y base de datos en español, `CLAUDE.md`, mapa, README por bloques | hecho |
| 2.1 | Contraseñas Argon2id (12–128) y bloqueo de 5 fallos en 15 min | hecho |
| 2.2 | Sesiones en BD, cookies HttpOnly + CSRF, «Mis sesiones», cambio obligatorio de claves cortas | hecho |
| 2.3 | Invitaciones por enlace de 72 h, recuperar contraseña (1 h), correo SMTP | hecho |
| 2.4 | Autenticador TOTP obligatorio para administradores, códigos de recuperación, dispositivos de confianza | hecho |
| 3 | Superadmin (creado por comando), planes en archivo de configuración, panel de plataforma (clientes con tabla, papelera y acciones en bloque), entrar como, salud, actividad, avisos (campana) y sugerencias, solo lectura y suspensión | hecho |
| 4 | Cifrado de archivos con rotación, tipo real de archivo, antivirus (ClamAV), auditoría inmutable de todo el sistema | pendiente |
| 5 | Partes de baja (IT) y documentos de prevención de riesgos | pendiente |
| 6 | Canal de acoso (normal y de género) según Ley 2/2023: anónimo, acuse en 7 días, respuesta en 3 meses, solo el responsable designado | pendiente |
| 7 | Vacaciones y nóminas pulidas (saldo, calendario del equipo, avisos), sugerencias de mejora | pendiente |
| 8 | APIs públicas (clave por empresa con permisos) y webhooks para n8n / Make | pendiente |
| 9 | Stripe (Checkout, portal, webhook firmado e idempotente, impagos en solo lectura), Nginx, contenedores endurecidos, copias cifradas, landing y documentación final | pendiente |
