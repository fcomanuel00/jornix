<!-- Copia de C:\Proyectos\REQUISITOS-SAAS.md tomada el 13/12/2026, sin el anexo de pendientes por proyecto. Si el original o la copia docs/REQUISITOS-SAAS.md del repo están a mano, mandan ellos. -->

# Requisitos comunes de todos mis proyectos (Framarketing)

> Documento maestro **único**: el original vive en `C:\Proyectos\REQUISITOS-SAAS.md` y **solo se edita ahí**.
> Cada proyecto lleva una **copia automática** en `docs/REQUISITOS-SAAS.md` y su `CLAUDE.md` la carga con la línea `@docs/REQUISITOS-SAAS.md`. Así Claude la tiene **desde el primer mensaje de cada sesión**, tanto en mi PC como en la nube (donde no se ve mi disco `C:`), sin que yo tenga que adjuntarla ni recordarla.
> La copia **nunca se edita a mano**: la genera el script de sincronización (ver «Cómo se reparte este documento») cada vez que cambia el original.
> Todo lo que aparece aquí es **obligatorio** salvo que el proyecto diga expresamente lo contrario en su `CLAUDE.md`.
> Hay **dos tipos de proyecto** (ver «Tipos de proyecto» justo debajo): **SaaS** y **web corporativa**. Cada uno aplica solo sus apartados.
> **Este documento SOLO AÑADE, nunca quita.** Si un proyecto ya tiene funciones, pantallas o mejoras que no salen aquí, **se quedan tal cual**: no se borran, no se simplifican ni se «igualan a la baja».
> Si algo del núcleo ya existe con otro nombre o en otro sitio, se **completa** lo que le falte para cumplir el estándar, sin quitar nada de lo que ya hace y sin perder datos. Si para cumplir el estándar habría que cambiar o quitar algo existente, **se pregunta antes**.

---

## Tipos de proyecto: qué apartados aplica cada uno

Al empezar, Claude me pregunta el tipo (si no está en el `CLAUDE.md`) y aplica **solo lo que le toca**. Así una web sencilla no se llena de paneles que no necesita.

| Apartado | SaaS | Web corporativa |
|---|---|---|
| 0. Cómo trabajar conmigo | ✅ | ✅ |
| 1. Núcleo común (roles, paneles, cobros, Stripe, avisos, mensajes, sugerencias, salud, entrar como…) | ✅ | ❌ |
| 2. Frontend y producto | ✅ completo | ✅ solo 2.1 |
| 3. SEO, medición y formularios | ✅ (solo parte pública) | ✅ **completo: es lo principal** |
| 4. Infraestructura | ✅ completo | ✅ lo que aplique (puede ir en Plesk sin Docker) |
| 5. Documentación | ✅ completo | ✅ solo README y CLAUDE.md |
| 6. Checklist final | 6.1 + 6.2 | solo 6.1 |

**SaaS**: plataforma con login, clientes que pagan una suscripción y paneles (superadmin, cliente, usuarios). Lleva todo.

**Web corporativa**: la web de una empresa para darse a conocer y captar clientes. Sin login, sin panel, sin suscripciones. Lleva:
- Páginas típicas: **Inicio, Servicios** (una página por servicio, buena para el SEO), **Quiénes somos, Contacto** y **legales** (aviso legal, privacidad, cookies). Blog o proyectos, solo si lo pido.
- **Contacto**: formulario (con email + webhook a n8n), botón flotante de **WhatsApp**, teléfono que se pulsa para llamar, mapa de Google y horario.
- Todo el **SEO de la sección 3**, Analytics, Search Console, Píxel y banner de cookies.
- Diseño mobile-first, rápido y con llamadas a la acción claras («Pide presupuesto», «Llámanos»).
- Si necesito editar textos yo mismo, se pregunta antes: no se monta un panel por defecto.

> Si el proyecto no encaja en ninguno (tienda online, app, herramienta interna), Claude me pregunta qué apartados aplicar antes de empezar.

---

## Cómo se reparte este documento (para que ningún proyecto se quede sin él)

> **Por qué**: una sesión de Claude en la nube clona el repo de GitHub y **no ve `C:\Proyectos`**. Si el `CLAUDE.md` solo nombra la ruta de mi PC, Claude no puede leer el documento y se salta el estándar (pasó en Optalia: Clientes sin «crear» ni selección múltiple, aunque la 1.8 ya lo pedía).

1. **Original**: `C:\Proyectos\REQUISITOS-SAAS.md`. Es el único que se edita.
2. **Copia en cada repo**: `docs/REQUISITOS-SAAS.md`, con una primera línea que avisa: «Copia automática. No editar aquí: el original está en `C:\Proyectos\REQUISITOS-SAAS.md`».
3. **Carga automática**: el `CLAUDE.md` de cada proyecto incluye la línea `@docs/REQUISITOS-SAAS.md`. Claude Code mete ese archivo en su contexto al empezar cada sesión.
4. **Script de sincronización**: `C:\Proyectos\sincronizar-requisitos.ps1`. Copia el original a `docs/` de cada proyecto de la lista, hace commit («Actualiza los requisitos comunes») a nombre de `fcomanuel00` y lo sube a GitHub. Si un repo tiene cambios sin subir en ese archivo, no lo pisa y avisa.
   - Proyectos de la lista: Optalia (`licitaciones`), Togalia (`togalia`), Mesira (`mesaria-bares`), Rutinova (`rutinova`) y cada proyecto nuevo que se cree.
5. **Cuándo se ejecuta**: **siempre que Claude cambie el original**, en ese mismo momento, si tiene acceso a mi PC. Si no lo tiene, me lo recuerda con el comando exacto.
6. **Proyectos locales nuevos**: mi `CLAUDE.md` personal del PC (`%USERPROFILE%\.claude\CLAUDE.md`) dice: «si el proyecto no tiene `docs/REQUISITOS-SAAS.md`, lee `C:\Proyectos\REQUISITOS-SAAS.md` antes de empezar». No lo carga con `@`, para no cargarlo dos veces en los proyectos que ya llevan la copia.

**Registro del cambio y cómo quitarlo si consume demasiado**

| Fecha | Cambio | Coste |
|---|---|---|
| 12/12/2026 | Copia en `docs/` + línea `@docs/REQUISITOS-SAAS.md` en el `CLAUDE.md` de Optalia, Togalia, Mesira y Rutinova, y script `sincronizar-requisitos.ps1` | El documento ocupa unos **58 KB ≈ 15.000 tokens**, que se cargan **en cada sesión** de esos proyectos |

Si se come demasiados tokens, hay dos salidas (Claude lo hace en un momento):
- **Quitar la carga automática** (vuelve a costar 0): en el `CLAUDE.md` de cada proyecto, cambiar la línea `@docs/REQUISITOS-SAAS.md` por el texto «Lee `docs/REQUISITOS-SAAS.md` antes de crear o cambiar pantallas, tablas o funciones». La copia se queda en `docs/` y el script sigue funcionando; Claude solo la abre cuando la necesita (en la nube también, porque está dentro del repo).
- **Término medio**: que el script copie a cada proyecto solo el estándar y **su propio apartado del anexo**, sin los de los demás proyectos. Baja bastante el tamaño.

---

## Cómo aplicar este documento a un proyecto

1. Añadir el proyecto a la lista del script de sincronización y poner en su `CLAUDE.md` la línea `@docs/REQUISITOS-SAAS.md` y su ficha: «Tipo: SaaS o WEB CORPORATIVA» y, si es SaaS, «Nivel de seguridad: ALTA o MEDIA · Soporte con permiso: SÍ o NO» (lo que yo diga).
2. **Auditoría** punto por punto de los apartados de su tipo (tabla de arriba), con una tabla `Punto | Estado (hecho / a medias / falta) | Qué harás`. Mirar también el **anexo final**, por si el proyecto tiene pendientes ya detectados.
3. **No programar hasta que yo confirme la tabla.**
4. Completar lo que falte **de uno en uno**, esperando mi confirmación entre puntos.
5. Si el proyecto tiene clientes reales: ninguna migración borra datos, todas tienen `down()` y se recuerda hacer copia antes de desplegar.

---

## 0. Cómo trabajar conmigo (Claude)

- **Idioma**: todo en español: comentarios, mensajes de commit, textos de la app, documentación.
- **Nombres en el código en español** (clases, funciones, variables, tablas, campos, rutas, eventos). En inglés solo lo que impone el lenguaje o el framework (`@Controller`, `findMany`, `useState`, `*.service.ts`…). Sin tildes ni ñ en identificadores (`anio`, `peticion`).
- **Paso a paso**: avanzar un paso cada vez y esperar mi confirmación antes del siguiente.
- **Cada comando explicado parte por parte**, en una tabla `Parte | Qué hace`.
- Trabajo en **Windows con PowerShell** en `C:\Proyectos`. Los comandos de local, en PowerShell; los del VPS, en bash.
- Sin phpMyAdmin ni herramientas gráficas de BD: todo desde terminal.
- **El estándar se aplica sin que yo lo pida.** Cualquier pantalla, tabla o función que Claude cree o toque **sale ya cumpliendo este documento**, aunque mi mensaje solo hable de una parte. Ejemplo: si le pido arreglar algo en Clientes, la tabla de Clientes queda con crear, editar, borrar, selección múltiple, acciones en bloque, archivar, papelera y exportar (1.8). Si ve que algo del estándar falta en lo que está tocando, lo hace o me lo dice en ese momento; no espera a que yo lo descubra.
- **Claude tiene acceso a todo** (mi PC a través del enlace con la app, el VPS por SSH desde mi PC y GitHub): lo que se pueda hacer, **lo hace directamente**. Si en ese momento no tiene acceso a algo, **me avisa** y me dice exactamente qué hacer.
- **GitHub y local siempre sincronizados**: todo repo de `fcomanuel00` tiene su copia en `C:\Proyectos\<repo>`, enlazada a GitHub (`origin`) y al día.
  - Al empezar a trabajar en un proyecto: `git pull --ff-only` (solo trae cambios que encajan sin mezclar; nunca pisa lo que haya sin subir).
  - Si se crea un repo nuevo en GitHub, se clona en `C:\Proyectos` en ese momento.
  - Un proyecto nuevo se sube a GitHub desde el principio: nada vive solo en el VPS o solo en el PC. Claude crea el repo **privado** con `gh` (instalado en mi PC con sesión iniciada): `gh repo create fcomanuel00/<nombre> --private`.
  - Si una carpeta local tiene cambios sin subir o choca con otra, no se toca: me lo dice.
  - **Excepción**: `proyecto-ciclo` es privado mío. No se sincroniza, ni se clona, ni se toca, ni en local ni en GitHub.
- **Git**: commits solo a nombre de `fcomanuel00`. Nada de `Co-Authored-By`, `Claude-Session` ni menciones a Claude en commits o PR. Mensajes en español.
- **Al empezar un proyecto**, pedirme los datos de la sección 3.1 (negocio, keywords, Analytics, Píxel, webhook…). Si aún no los tengo, dejarlo preparado con variables vacías y apuntarlo como pendiente.
- **Antes de dar por terminado un proyecto**, repasar la checklist de la sección 6 y **recordarme lo que falte**, sobre todo lo de la sección 3. No decir «terminado» con algo de esa sección sin hacer.
- **Al empezar un proyecto**, preguntarme el **tipo (SaaS o web corporativa)** si no está en el `CLAUDE.md`. Si es SaaS, también el **nivel de seguridad (alta o media)**, y construir primero el núcleo de la sección 1.
- Antes de explorar un proyecto grande, leer `.claude/mapa.md` (mapa de módulos) y mantenerlo al día al crear, mover o borrar módulos.

---

## 1. Núcleo común de todos los SaaS (igual en todos)

> **Regla**: todo SaaS tiene el MISMO núcleo, con los **mismos nombres de menú, las mismas pantallas y el mismo funcionamiento**. Solo cambian los módulos propios del negocio (expedientes, comandas, rutinas…).
> Si al empezar un SaaS falta alguna pieza del núcleo, se construye **antes** que los módulos del negocio.
> Referencia de cómo está hecho bien: **Togalia** (seguridad alta, tablas, salud, soporte), **Rutinova** (seguridad media, cobros, sugerencias, actividad) y **Mesira** (planes y cobro de cuotas).

### 1.1 Roles (siempre estos cuatro niveles)

| Rol estándar | Quién | Ejemplos por SaaS |
|---|---|---|
| **Superadmin** | Yo (Framarketing) | — |
| **Administrador** | El dueño o responsable del cliente que me paga. Puede haber varios | Admin del despacho, dueño del restaurante, responsable del gimnasio |
| **Personal** | Su equipo. Con **subroles propios del negocio** | Abogado, asistente · encargado, camarero, cocina · entrenador |
| **Cliente final** | Los clientes de mi cliente, si el SaaS tiene portal (opcional) | Cliente del despacho, socio del gimnasio |

- Cada rol de personal puede limitarse a **«solo lo que tenga asignado»** (como el abogado de Togalia que solo ve sus expedientes).
- Mi cuenta de superadmin se crea por **comando** (`crear-superadmin info@framarketing.es "Fran"`), nunca con registro público.
- Los permisos se comprueban **en el backend** (policies, guards), no solo ocultando botones.

### 1.2 Menús estándar (mismos nombres y mismo orden en todos)

**Superadmin → «Plataforma»**
1. **Resumen**: clientes activos, en prueba, en impago, ingresos del mes, sugerencias nuevas, alertas de salud.
2. **Clientes**: tabla completa (sección 1.8) + ficha de cada cliente.
   - Botón **«+ Nuevo cliente»** para darlo de alta a mano (empresa, CIF opcional, nombre y email del administrador, plan): crea el cliente y envía la invitación al administrador.
   - Editar, suspender, reactivar, archivar y borrar (papelera), uno a uno o **varios a la vez** con la selección múltiple.
   - **Solicitudes**: las peticiones de prueba que llegan de la landing (sección 1.15), dentro de Clientes o como entrada propia.
3. **Cobros**: todos los cobros de la plataforma (sección 1.4).
4. **Sugerencias**: bandeja (sección 1.7).
5. **Comunicados**: mensajes a todos los clientes o a uno (novedades, mantenimiento).
6. **Actividad**: registro de todo lo importante de la plataforma.
7. **Salud**: estado del sistema (sección 1.9).

> El menú «Clientes» puede mostrar el nombre del negocio («Despachos», «Restaurantes», «Gimnasios»), pero va en el mismo sitio y funciona igual.

**Ficha de un cliente (superadmin)**, con pestañas: Datos · Plan y cobros · Usuarios · Actividad · Soporte (botón «Entrar como»).

**Panel del cliente (administrador)**
1. **Inicio** (resumen del negocio)
2. *[Módulos propios del SaaS]*
3. **Equipo**: personal, roles, invitar, baja, reactivar, entrar como uno de ellos.
4. **Mensajes**
5. **Suscripción**: plan, cuotas por pagar y pagadas, botón «Pagar», recibos, cambiar de plan.
6. **Ajustes**: datos de la empresa, **marca** (logo y colores), seguridad, permiso de soporte, **Integraciones (API y webhooks)** (sección 1.17), exportar datos y darse de baja.
7. **Actividad**: lo que hace su equipo.

**Siempre visibles en la cabecera**, para todos los roles: 🔔 **Avisos** (campana) · 💡 **Sugerir una mejora** · 📲 **Instalar app** (si aún no está instalada) · 👤 **Mi perfil** (datos, contraseña, autenticador si aplica, mis sesiones, preferencias de avisos, **apariencia clara / oscura / del sistema**, eliminar mi cuenta, salir).

### 1.3 Acceso y login
- Pantalla de acceso única para todos los roles; tras entrar, cada uno va a su panel.
- **Invitaciones por enlace** de un solo uso (72 h): el invitado elige su contraseña. Nunca se envían contraseñas por email.
- **«He olvidado mi contraseña»** por enlace de 1 h, que cierra todas las sesiones.
- **Bloqueo temporal** tras 5 intentos fallidos + límite por IP. Mismo mensaje exista o no el email.
- Cambiar la contraseña, el rol, dar de baja o suspender al cliente **cierra sus sesiones al momento**.
- **Mis sesiones**: ver dónde hay sesión abierta y cerrarlas.
- Acceso rápido por **PIN** solo donde tenga sentido (tablets compartidas, sala), siempre ligado al cliente.
- Con **seguridad alta**: además, autenticador obligatorio (sección 1.10).

### 1.4 Planes, suscripción y cobros (el modelo de los tres SaaS: cuotas + Stripe)

**Planes**
- En **un archivo de configuración** (`planes`): clave, nombre, precio, precio normal, periodicidad, límites (usuarios, almacenamiento, módulos…) y qué incluye. La landing lee de ahí los precios.
- **Límites aplicados en el backend**: al llegar al límite, aviso claro y botón «Mejorar plan».
- **Prueba gratuita** sin tarjeta (días en configuración). Durante la prueba no se generan cuotas.
- **Precio congelado**: cada cliente guarda su importe al darse de alta; quien entra con la oferta la conserva.
- **Precio de lanzamiento con fecha de fin** en la configuración: hasta esa fecha la landing enseña el precio de lanzamiento tachando el normal; después, solo el normal (como Rutinova).
- Precios con **IVA incluido**.

**Cuotas (cómo me pagan)**
- Cada periodo (mes o año) se **genera una cuota** del cliente por una tarea diaria. Si el sistema estuvo parado, se pone al día.
- El administrador la paga con el botón **«Pagar»** desde Suscripción o desde el email: **Stripe Checkout, pago suelto** (la tarjeta nunca pasa por mi servidor).
- El botón **«Pagar ahora» de los emails** es un **enlace firmado que caduca**: lleva directo al pago **sin tener que entrar** en la app (como Rutinova). Así se cobra antes.
- Webhook `/api/stripe/webhook` con **firma comprobada**, **idempotente** (cada evento una vez) y que ignora eventos desordenados. Un pago por **menos** del importe no salda la cuota.
- Yo puedo **marcar como pagada** (transferencia, efectivo, bizum), **anular**, **editar importe o fecha** y añadir **cargos sueltos** (alta, extra).
- **Recibo PDF** de cada cuota pagada.
- Claves de Stripe en `.env`; probar siempre primero con `sk_test_`.

**Impagos (igual en todos)**
- Al vencer: aviso al administrador del cliente y a mí.
- Recordatorios a los **7 y 3 días** antes del corte.
- Tras `DIAS_GRACIA_IMPAGO` (15 por defecto) → **solo lectura**: entra y consulta todo, pero no modifica. Banner rojo fijo: «Cuota pendiente · Pagar ahora».
- Al pagar todo lo pendiente, se **regulariza solo**. Botón manual «Quitar solo lectura» en la ficha del cliente.
- Lo mismo al terminar la prueba sin elegir plan.

**Pantalla «Cobros» del superadmin**
- Resumen: ingresos del mes, pendiente de cobro, en prueba, en impago.
- Tabla de cuotas de todos los clientes con filtros (por pagar, pagadas, vencidas, anuladas) y acciones en bloque (marcar pagadas, avisar por email, exportar).
- En la ficha del cliente: plan, importe, periodicidad, próximo vencimiento, histórico, **cambiar de plan** con fecha de efecto y **precio personalizado**.

**Si el cliente también cobra a SUS clientes** (cuotas de socios, pedidos…): es un módulo aparte, con **su propia** clave de Stripe guardada cifrada. Nunca se mezcla con lo que me paga a mí.

### 1.5 Avisos (campana) y notificaciones
- **Campana** en la cabecera con contador de no leídos, lista y «marcar todo como leído».
- Canales: **en la app**, **email** y **push** (PWA, móvil y PC). Cada usuario elige en Mi perfil qué quiere por email y por push.
- Avisos mínimos del núcleo:
  - Cuota generada, recordatorio, vencida, solo lectura, pago recibido.
  - Nuevo mensaje.
  - Respuesta o cambio de estado de una sugerencia.
  - Solo con «soporte con permiso» (1.12): alguien de soporte ha entrado en tu cuenta.
  - Invitación aceptada, usuario dado de baja.
  - A mí: cliente nuevo, pago recibido, impago, sugerencia nueva, alerta de salud.
- Emails con la **marca del SaaS**, botón directo a la pantalla y **sin datos sensibles** dentro.
- Tareas diarias programadas: generar cuotas, revisar impagos, recordatorios y resumen de avisos.

### 1.6 Mensajes
- **Mensajes internos** entre los usuarios de un mismo cliente (administrador ↔ personal ↔ cliente final, según el SaaS), con conversaciones, no leídos y adjuntos.
- Aviso en la campana, y email si no se ha leído en X minutos.
- **Comunicados** del superadmin: mensaje a todos los clientes, a un plan o a uno solo. Aparece en Avisos y por email.
- Nunca se ven mensajes de otro cliente.

### 1.7 Sugerencias de mejora
- Botón **💡 «Sugerir una mejora»** en la cabecera, para todos los roles.
- Formulario: título, descripción, tipo (mejora, error, idea) y captura opcional. Se guarda automáticamente quién, de qué cliente y **desde qué pantalla**.
- Límite de envíos por hora (antispam).
- **Bandeja del superadmin**: filtros por estado y tipo, aviso por email de cada nueva.
- Estados: **nueva → en estudio → planificada → hecha / descartada**, con respuesta.
- **«Mis sugerencias»**: el que la envió ve el estado y la respuesta, y recibe aviso al cambiar.

### 1.8 Tablas y listados (en TODAS las listas, también las del superadmin)
- **CRUD completo**: crear, ver ficha, editar y borrar. Nada solo de lectura.
- **Selección múltiple**: casilla por fila y «seleccionar todo» (lo visible con el filtro actual).
- **Barra de acciones en bloque**: archivar, **duplicar**, borrar, cambiar estado y **exportar a Excel y PDF**.
- **Archivar** lo que tenga histórico (filtro «Ver archivados»). Borrar va a la **papelera** con restaurar.
- Buscador, filtros, orden por columna y paginación.
- Clic en la fila abre la ficha; la casilla y los botones no.
- Tras borrar, **«Deshacer»** unos segundos en vez de «¿Seguro?».
- Hecho con **un componente reutilizable** (selección + barra de acciones + exportar) que usan todas las tablas.

### 1.9 Salud de la plataforma (superadmin)
- Semáforo general: «Todo funciona con normalidad» / «Revisar».
- Estado de: base de datos (responde / lenta), colas y caché (con un **trabajo de latido**: si el trabajador de colas lo procesa, está vivo), **errores recientes**, accesos fallidos y bloqueos, **tareas programadas** con su última ejecución, **copias de seguridad** (última copia, leída del estado que deja el script del VPS: ver 4.1), email, Stripe, almacenamiento en disco y versiones.
- Endpoint público de salud para Uptime Kuma, sin datos sensibles: vale **`/salud` o `/api/salud`** (Rutinova usa `/salud`; Mesira y Togalia, `/api/salud`).
- **Alertas por email** a mí ante picos de errores, de accesos fallidos, tareas paradas o copia no hecha.

### 1.10 Seguridad: dos niveles (lo decido yo según el SaaS)

Cada SaaS indica su nivel en su `CLAUDE.md`: **alta** o **media**.

**Media** (SaaS normales: gimnasios, hostelería, comercios…). Usuario y contraseña, **sin autenticador**.
- Todo lo de la sección 1.3 (invitaciones por enlace, recuperar contraseña, bloqueo, cerrar sesiones).
- Contraseñas con el hash del framework (bcrypt o Argon2), mínimo 8 caracteres.
- CSRF, cabeceras de seguridad, SQL parametrizado, validación estricta.
- Aislamiento entre clientes (1.11) con prueba automática.
- Claves de terceros cifradas en la BD; archivos con tipo real comprobado, nombre aleatorio y tamaño máximo.
- Actividad registrada.

**Alta** (datos sensibles: abogados, salud, menores, finanzas). Todo lo de media y además:
- **Autenticador de Google** (TOTP: Google o Microsoft Authenticator) **obligatorio** para superadmin, administrador y personal. Opcional para el cliente final. 10 códigos de recuperación y dispositivos de confianza (90 días).
- Contraseñas de 12+ caracteres con Argon2id.
- Sesiones en BD revocables al instante, con caducidad corta.
- **Cifrado** de documentos y datos sensibles con rotación de clave; **antivirus** en las subidas.
- **Actividad inmutable** (no se puede editar ni borrar).
- Emails y push sin contenido del caso; contenedores endurecidos; `docs/SEGURIDAD.md`; auditoría por un agente distinto antes de lanzar.

### 1.11 Aislamiento entre clientes (regla de oro)
- Una sola BD; **todas las tablas de negocio llevan el id del cliente**.
- Ese id sale **siempre de la sesión**, nunca del navegador. Toda consulta filtra por él (scope global, guard o servicio central).
- Si algo no es tuyo: **404**, no 403.
- Al enlazar registros se comprueba que son del mismo cliente.
- Prueba automática que intenta ver y tocar datos de otro cliente.

### 1.12 Entrar como (soporte)
- **Desde el superadmin**: en la ficha del cliente, «Entrar como» → elegir **administrador o cualquier usuario**.
- **Desde el administrador del cliente**: «Entrar como» un miembro de su equipo o cliente final, para ver lo que ve.
- Por defecto **en solo lectura**; casilla para permitir cambios.
- **Banner fijo** arriba: «Estás viendo como *Nombre* · Salir». Al salir, vuelves a tu cuenta.
- Queda en **Actividad** (quién, como quién, cuándo y qué hizo).
- **No se avisa al cliente ni se le pide permiso** (ni en seguridad alta ni en media): solo yo veo el banner de que estoy dentro de su cuenta.
- Nunca se puede cambiar contraseña, email, autenticador ni seguridad de la cuenta en la que se ha entrado.
- **Excepción «soporte con permiso»** (solo si el `CLAUDE.md` del proyecto lo dice; hoy **solo Togalia**, por el secreto profesional): hace falta el **permiso del cliente** (interruptor en Ajustes, retirable al instante), **mi código del autenticador** en ese momento, dura **1 hora**, hay lista blanca de acciones y el cliente recibe **aviso en la app y por email**.

### 1.13 Actividad (auditoría)
- Se registra: accesos, entrar como, cambios de plan y cobros, altas, bajas y borrados, cambios de permisos, exportaciones.
- El superadmin ve todo; el administrador, lo de su cuenta.
- Filtros por usuario, tipo y fechas; exportar.

### 1.14 Otras piezas del núcleo
- **Marca** por cliente: logo y colores.
- **Exportar mis datos** (RGPD) desde Ajustes.
- **Cliente de demostración**: comando que crea uno con datos de ejemplo marcados y un botón «Borrar datos de ejemplo».
- **Funciones con terceros** (IA, etc.): desactivadas por defecto, las activa el administrador y queda registrado.
- **IA**: **tope mensual por plan** (preguntas y tokens) controlado en el servidor, para que el coste nunca se dispare, y pantalla **«Uso IA»** en Plataforma con el consumo de cada cliente (como Togalia). En desarrollo, modo simulado sin coste.
- **Demo para enseñar**: además del comando `crear-demo`, una demo online con un cliente ficticio (p. ej. «Restaurante Demo») para enseñar en reuniones y para las **capturas de la landing**, que nunca muestran datos de clientes reales (como Mesira).

### 1.15 Alta de clientes nuevos
- En la landing, botón **«Solicitar prueba gratuita»** con un formulario corto (nombre, empresa, email, teléfono, qué necesita). Va también al webhook de n8n (sección 3.12).
- Llega a **Solicitudes** en mi panel, con aviso por email. Desde ahí, con un clic: **«Crear cliente»** (con los datos ya rellenos) o **«Crear demo»** con datos de ejemplo. Se envía la invitación al administrador para que elija su contraseña.
- **Alta por autoservicio** (registrarse uno mismo con prueba gratuita) solo para planes de particulares o autónomos, si lo decido para ese SaaS.
- Al dar de alta: casilla de **aceptación de condiciones y privacidad**, guardando fecha y versión aceptada.
- **Email de bienvenida** con la marca, enlace de acceso y primeros pasos.
- **Primeros pasos** dentro de la app la primera vez: qué configurar y la opción de cargar datos de ejemplo (borrables de un clic).

### 1.16 Baja del cliente y de usuarios
- El administrador puede **cancelar la suscripción** desde Suscripción. Sigue activa hasta el final del periodo pagado y después pasa a solo lectura.
- Antes de irse puede **exportar sus datos** (RGPD).
- Borrar el cliente: va a la **papelera** un tiempo (configurable) y después se borra de forma definitiva, también sus archivos. Antes del borrado definitivo, aviso a mí.
- Cada usuario puede **eliminar su cuenta** desde Mi perfil (salvo el último administrador, que antes tiene que dar de baja la cuenta o pasar el puesto a otro).

### 1.17 Integraciones: API y webhooks (para n8n, Make, Zapier)
> Modelo de Togalia (`docs/API.md`). **Obligatorio** en todos los SaaS; si no se hace al principio, queda apuntado como pendiente.
- **Claves de API** en Ajustes → Integraciones, solo para administradores: nombre, permisos (**solo leer** o **leer y escribir**) y caducidad opcional. La clave se enseña **una vez**; se guarda solo su huella. Aviso a los administradores al crear una.
- API en `/api/v1` con `Authorization: Bearer <clave>`, documentación **OpenAPI** (`/api/v1/openapi.json`) y `docs/API.md` en español.
- La clave solo actúa en su cliente, deja de valer si se revoca, caduca, quien la creó deja de ser administrador o la cuenta está suspendida. En solo lectura por impago responde `402`.
- **Webhooks salientes**: el cliente elige la URL y los eventos (nuevo registro, cambio de estado, pago…). Van **firmados** (HMAC), en segundo plano, con reintentos y con un registro de envíos.
- Límite de peticiones por clave (p. ej. 300/min) y todo lo hecho por API queda en Actividad como «vía API».

### 1.18 App móvil
- Todos los SaaS son **PWA instalables**, con botón «Instalar app» y push.
- Si se publica en **Google Play**:
  - **TWA** (la web dentro de una app, como Togalia) si basta con la web; **nativa** (como Rutinova, con reloj Wear OS) solo si hace falta algo que la web no puede.
  - **Dentro de la app de Google Play se ocultan los pagos con Stripe** (Play no permite cobrar suscripciones digitales fuera de su sistema). Se paga desde la web.
  - **Aviso de versión nueva** y versión mínima obligatoria desde la configuración del servidor.
  - La app usa la API con **tokens propios del usuario** (no las claves de integración).
  - Si trabaja **sin conexión**, cada registro lleva un identificador creado en el móvil para que al reintentar la subida no se duplique.
- Documentar en `android/README.md` cómo compilar, firmar y publicar.

### 1.19 Detalles técnicos que se repiten (hacerlos siempre igual)
- **Dinero**: nunca números con decimales (`float`). Siempre **céntimos enteros** o tipo `Decimal`.
- **Fechas**: zona `Europe/Madrid` también dentro de la app. Los vencimientos se comparan por **día**, no por hora. Las tareas diarias se **ponen al día** si el sistema estuvo parado.
- **Subida de archivos**: zona de **arrastrar y soltar** y varios a la vez.
- **Respuestas de la API sin secretos**: una red de seguridad que quita siempre contraseñas, tokens y claves aunque una ruta devuelva la fila entera.
- **Datos especiales** (salud, menores…): consentimiento expreso del usuario, guardado con fecha. Sin él, no se guarda nada de ese tipo.
- **Tiempo real** (WebSocket) solo donde aporta (pantallas de cocina, chats); en el resto basta con consultar cada pocos segundos.
- **Aviso breve tras cada acción** («Guardado ✓», «Enviado ✓») y **mensajes de error en español** y comprensibles («No se ha podido guardar: falta el email»), nunca trazas técnicas al usuario.

### 1.20 Pruebas automáticas
- Mínimo en todo SaaS: **aislamiento entre clientes**, login y bloqueo, permisos por rol, **webhook de Stripe** (firma falsa y evento repetido), impagos y solo lectura, y entrar como.
- **GitHub Actions** que pasa las pruebas y el linter en cada push (como Rutinova). Si fallan, no se despliega.

---

## 2. Frontend y producto

### 2.1 Todos los proyectos
- **Mobile-first**, rápido, con estados de carga y error, y que funcione en móviles baratos y con mala cobertura.
- Páginas **legales**: aviso legal, privacidad y cookies (datos del titular en configuración).
- **WhatsApp y teléfono** siempre a mano, y llamadas a la acción claras.
- **Modo claro y oscuro**:
  - La **cabecera (menú superior) y el menú lateral van SIEMPRE oscuros**, en los dos modos.
  - El botón claro/oscuro (☀️/🌙) cambia **la zona central** (el contenido). Por defecto sigue al sistema (móvil u ordenador) y se recuerda la elección. En los SaaS, también en Mi perfil.
  - Colores definidos como variables, con buen contraste en los dos modos (también logos e imágenes sobre fondo claro y oscuro).

### 2.2 Solo SaaS
- **Amigable y muy sencillo**: pocas pulsaciones, botones grandes (mín. 48 px), una pantalla = una tarea, colores por estado, textos cortos sin tecnicismos, «Deshacer» en vez de «¿Seguro?».
- **PWA instalable**.
- Estados de carga, vacío y error en todas las pantallas.
- **Landing de venta** con planes y precios (leídos de la configuración), formulario de contacto y WhatsApp.
- Además de las legales, **condiciones de contratación** del servicio.
- Si el producto emite facturas o tickets: preparado para **Verifactu** (registros inmutables con huella encadenada).

---

## 3. SEO, medición y formularios (TODOS los proyectos)

> Se aplica **desde el primer día**, no al final. En los SaaS, el SEO va en la parte pública (landing, web del cliente, legales); el panel con login lleva `noindex` y no entra en el sitemap.
> Cada ID y clave (Analytics, Tag Manager, Píxel, webhook…) va en la **configuración o el `.env`**, **nunca escrito a mano en el código**. Si un ID está vacío, esa etiqueta no se carga.
> En una **web o landing estática** (HTML sin servidor), los IDs van en un pequeño archivo `/js/config.js` que **se genera al desplegar** a partir del `.env`, y el resto de scripts lo leen de ahí.

### 3.1 Datos que Claude me pide al empezar
Nombre de la empresa · dominio · teléfono · WhatsApp · email · dirección completa · ciudad o zona · sector · redes sociales (Facebook, Instagram, LinkedIn…) · ficha de Google Business · **keywords** principales por página · ID de Google Analytics · ID del Píxel de Meta · URL del webhook de n8n · clave de reCAPTCHA (si la hay).
Lo que no tenga aún se deja como variable vacía y se apunta como pendiente.

### 3.2 Etiquetas de cada página (en la plantilla común de la cabecera)
- `<title>` **único** por página: «Keyword principal | Empresa» (50-60 caracteres).
- `<meta name="description">` **única** (110-160 caracteres, con la keyword).
- `<meta name="robots" content="index, follow">` (y `noindex` en paneles, pagos y páginas privadas).
- `<link rel="canonical">` con la URL completa (la pasa el backend, no se calcula a mano en cada plantilla).
- `<meta name="viewport" content="width=device-width, initial-scale=1">` y `lang="es"`.
- Descripción de cada página pensada con su keyword: inicio (keyword + zona + propuesta de valor), servicios (keyword + beneficio + ventaja), contacto (con teléfono y WhatsApp), tienda (productos + envío + compra online).

### 3.3 Vista previa al compartir (WhatsApp, Facebook, LinkedIn, Telegram)
- **Open Graph**: `og:title`, `og:description`, `og:image` (1200×630 px, en `/img/og-<empresa>.jpg`), `og:url`, `og:type=website`, `og:locale=es_ES`, `og:site_name`.
- **Twitter/X Cards**: `twitter:card=summary_large_image`, título, descripción e imagen iguales a Open Graph.

### 3.4 Datos estructurados (Schema.org, JSON-LD en la cabecera)
- Tipo según el negocio: `LocalBusiness`, `Organization`, `SoftwareApplication` (SaaS), `Restaurant`, `LegalService`…
- `name`, `url`, `telephone`, `email`, `address` completa, `sameAs` (redes reales), `openingHours` y `priceRange` si aplican.
- En la landing de un SaaS: también los planes (`Offer`) y las preguntas frecuentes (`FAQPage`) si las hay.

### 3.5 Sitemap, robots y favicon
- `/sitemap.xml` **generado solo** con todas las páginas públicas (`loc`, `lastmod`, `changefreq`, `priority`: 1.0 inicio, 0.8 principales, 0.6 secundarias, 0.5 productos). Fuera: paneles, `/admin`, subidas, pagos y webhooks.
- `/robots.txt` dinámico: `Allow: /`, `Disallow` de paneles, subidas, pagos y webhooks, y al final `Sitemap: https://<dominio>/sitemap.xml`.
- `favicon.ico` en la raíz (32×32 o 64×64) + icono para móvil (`apple-touch-icon`) y `manifest` si es PWA.

### 3.6 Contenido y estructura
- **Un solo `<h1>`** por página con la keyword; `<h2>` para secciones y `<h3>` para subsecciones, sin saltar niveles.
- **Imágenes**: `alt` descriptivo (nunca vacío ni «imagen»), nombre de archivo descriptivo (`fibra-optica-sevilla.webp`, no `IMG_001.jpg`), formato **WebP**, máx. 200 KB y `loading="lazy"` fuera de la primera pantalla.
- **URLs limpias**: minúsculas, con guiones (`/fibra-optica`), sin extensiones (`.html`, `.php`) ni parámetros innecesarios.

### 3.7 Velocidad y móvil (Core Web Vitals)
- CSS y JS minificados; scripts con `defer` o `async` (nada que bloquee la carga en la cabecera).
- Fuentes con `font-display: swap`.
- Diseño **mobile-first**: responsive en todos los tamaños, menú móvil que funciona, sin scroll horizontal.

### 3.8 Google Analytics 4
- En un archivo aparte (`/js/analitica.js`) cargado con `defer`, ID en `GA_ID`. Cuenta de Framarketing; propiedad = dominio de la web.
- Eventos clave: envío de formulario, clic en WhatsApp o teléfono, alta o prueba, compra o pago.
- En apps con login: solo en la parte pública, nunca dentro del panel con datos de clientes.

### 3.9 Google Search Console
- Verificar el dominio por **DNS (registro TXT)**, que cubre todos los subdominios. Si no se puede, archivo `google<codigo>.html` en la raíz.
- Enviar el sitemap y **solicitar indexación** de las 5-10 páginas clave tras publicar (máx. 10 al día).

### 3.10 Píxel de Meta (Facebook / Instagram)
- Con su ID (`META_PIXEL_ID`) y eventos: `PageView`, `Lead` (formulario), `CompleteRegistration` (alta), `Purchase` (pago).
- Opcional: API de Conversiones desde el servidor, para no perder eventos por bloqueadores.

### 3.11 Banner de cookies (obligatorio por ley: LSSI y RGPD)
- Analytics y el Píxel **no se cargan hasta que el visitante acepta**. Botones «Aceptar», «Rechazar» y «Configurar» con el mismo peso.
- **Modo de consentimiento de Google (Consent Mode v2)**.
- Página de política de cookies con la lista, y opción de cambiar la elección después.

### 3.12 Formularios: webhook a n8n
- Todo formulario (contacto, presupuesto, alta, reserva…) envía, además del email, un **POST JSON** a `WEBHOOK_FORMULARIOS_URL` (normalmente n8n).
- Datos: nombre del formulario, campos, página de origen, UTM (`utm_source`, `utm_campaign`…), fecha y dominio.
- Firmado con `WEBHOOK_FORMULARIOS_SECRETO` (cabecera HMAC) para que n8n compruebe que viene de la web.
- En segundo plano y con reintentos: si n8n está caído, el visitante no ve error y el envío no se pierde.
- Antispam: campo trampa (honeypot), límite de envíos por IP y reCAPTCHA si hace falta.

### 3.13 Notas por tecnología
- **Spring Boot + Thymeleaf** (como romatel.es): sitemap y robots en un `SeoController`; etiquetas en el fragmento `head.html` con parámetros `th:with`; favicon y archivo de Google en `/static/`; el `canonical` lo pasa el controlador como variable del modelo (`#request` no está disponible en Thymeleaf).
- **Laravel / Inertia, NestJS + React, etc.**: las mismas piezas en la plantilla base (`app.blade.php`, `index.html`) y rutas propias para `/sitemap.xml` y `/robots.txt`.

---

## 4. Infraestructura (Docker + VPS)

- `docker-compose.yml` (desarrollo) y `docker-compose.prod.yml` (producción), **comentados en español línea a línea**. Si un proyecto ya usa otros nombres (por ejemplo `docker-compose.dev.yml` + `docker-compose.yml`), vale igual: lo importante es que haya uno para cada entorno y que estén comentados.
- **Prefijo propio** por proyecto en contenedores, red y volúmenes (`name:` en el compose) para no chocar con otros proyectos.
- **Puertos propios** por proyecto y publicados solo en `127.0.0.1`.
- `TZ: Europe/Madrid` en todos los contenedores.
- **Volúmenes persistentes** con nombre para datos y archivos.
- **Red Docker propia** por proyecto; la BD sin puertos publicados en producción y en red sin salida a internet.
- **Labels de Watchtower**: la base de datos con `watchtower.enable: "false"`.
- Healthchecks en los contenedores. En seguridad alta, además: usuario sin privilegios, `cap_drop: ALL`, `no-new-privileges` y límites de memoria.
- **Nginx** como proxy inverso (en Plesk o en el VPS), config **comentada en español**, HTTPS con Let's Encrypt.
- `.env.example` completo y un comando que **genera los secretos**.
- Al arrancar, la app aplica migraciones pendientes sola.
- **Copias de seguridad**: las hace el **script general del VPS**, nunca la app (ver 4.1).
- **Panel de mando del VPS** opcional (`herramientas/<proyecto>.sh`): estado, logs, copia al momento, crear demo.
- **Comandos estándar** en todo SaaS: `crear-superadmin`, `crear-demo`, `generar-secretos` y, en seguridad alta, `rotar-clave`.


### 4.1 Copias de seguridad (script general del VPS)

**Cómo funciona hoy** (srv1.framarketing.es, crontab de root):

| Hora | Script | Qué copia | Dónde y cuánto tiempo |
|---|---|---|---|
| 2:00 | `/root/odoo_backup.sh` | Volúmenes de Odoo (filestore, config, addons) | `gdrive_cifrado:odoo-archivos` · 14 días |
| 3:30 | `/usr/local/bin/backup_plesk_modular.sh` | Webs de Plesk (`/var/www/vhosts`), BD MySQL de Plesk, PostgreSQL de Plesk y correos | `gdrive_cifrado:webs`, `:db`, `:mail` · 4 días |
| 3:30 (dentro del anterior) | `/root/backup_docker.sh` | Docker: **BD de cada contenedor** (dump comprobado), volúmenes, carpetas `/opt/<proyecto>`, imágenes propias, stacks de Plesk y configuración de contenedores | `gdrive_cifrado:docker` · 14 días |

- Todo va **cifrado** con rclone crypt (`gdrive_cifrado`), y un email con el resultado llega a info@framarketing.es. El resultado global queda en `/root/backup_status.txt` y el log en `/var/log/backup.log`.
- Cada volcado de base de datos se **comprueba**: el dump termina bien, el gzip no está roto y lleva la marca final.
- Secretos para restaurar (contraseña y salt de `gdrive_cifrado`, claves de cifrado de las apps) **fuera del servidor**, en el gestor de contraseñas.

**Qué entra solo y qué hay que hacer a mano en cada proyecto nuevo**

| Pieza | ¿Entra sola? | Qué hacer |
|---|---|---|
| Base de datos en contenedor con imagen oficial (`postgres`, `pgvector`, `mysql`, `mariadb`) | ✅ Sí, se detecta sola | Usar siempre imagen oficial para la BD |
| Volúmenes Docker | ✅ Sí | Si alguno no hace falta (caché, firmas de antivirus, datos que ya cubre el dump), añadirlo a `EXCLUIR` en `backup_docker.sh` |
| Carpeta del proyecto en `/opt/<proyecto>` (compose, `.env`, código, datos montados) | ✅ Sí | Desplegar siempre en `/opt/<proyecto>` |
| **Imagen propia** del proyecto (el código va dentro) | ❌ **No** | **Añadirla a `IMAGENES` en `backup_docker.sh`** (con su tag si es `:local`). Si no, el script no la copia |
| Estado de la copia para su pantalla de Salud | ✅ Sí: el script escribe `/var/lib/estado-copias/<contenedor-bd>.json` de cada BD | La **app tiene que leerlo** (ver «Estado de copias en Salud») |

**En el mismo despliegue de un proyecto nuevo (obligatorio, no se deja para después)**
1. **Si Claude tiene acceso al VPS** (por SSH desde mi PC: `ssh root@84.246.212.108`), lo hace él en ese momento:
   - Copia del script antes de tocarlo: `cp -p /root/backup_docker.sh /root/backup_docker.sh.bak-<fecha>`.
   - Añade la imagen propia a `IMAGENES` (con un comentario y la fecha) y, si hace falta, los volúmenes que no deben copiarse a `EXCLUIR`.
   - Comprueba que el script sigue bien: `bash -n /root/backup_docker.sh`, y me enseña las diferencias con `diff`.
   - Crea el estado inicial de su BD en `/var/lib/estado-copias/` para que Salud salga en verde desde el primer día.
2. **Si no tiene acceso**, **me lo recuerda** antes de dar el despliegue por terminado, con las líneas exactas que tengo que añadir.
3. La **app** monta `/var/lib/estado-copias:/estado-copias:ro`, pone `COPIA_CONTENEDOR_BD=<su-bd>` en el `.env` y su Salud tiene que salir en **verde** en Copias. Si sale en rojo o «sin datos», el despliegue no está terminado.
4. Tras la primera copia nocturna, comprobar en el log que aparecen su BD, su imagen y su carpeta de `/opt`.

**Estado de copias en Salud (igual en todas las apps)**
- **Ya funciona** (desde el 9/12/2026). El script del VPS escribe, tras volcar la BD de cada contenedor, un archivo **`/var/lib/estado-copias/<contenedor-bd>.json`** con `{"fecha": "...", "ok": true, "tamano": "12M"}`. Si falla, con `"ok": false`.
- Cada app **monta esa carpeta en solo lectura** en su `docker-compose.yml` (`/var/lib/estado-copias:/estado-copias:ro`) y sabe el nombre de su contenedor de BD por el `.env` (`COPIA_CONTENEDOR_BD=optalia-db`).
- La pantalla de **Salud** lee ese archivo:
  - 🟢 Verde: última copia correcta hace menos de 26 h, con su tamaño.
  - 🔴 Rojo: la última falló o hace más de 26 h que no hay copia.
  - ⚪ «Sin datos todavía»: el archivo aún no existe (app recién desplegada). No cuenta como error.
- Así el script **no tiene que conocer cada app**: una app nueva solo monta la carpeta. Rutinova sigue funcionando con su comando `app:copia-hecha`, porque este documento no quita nada.
- **Prueba de restauración** cada mes: descargar el último volcado de una app, comprobar la marca final y cargarlo en una BD de prueba (pasos en el README de cada proyecto).

---

## 5. Documentación del proyecto

- `README.md` con:
  1. Qué es el producto en dos líneas.
  2. **Estructura por bloques** (árbol con emojis: infraestructura, backend, frontend, landing).
  3. Arrancar en local (PowerShell), cada comando con su tabla `Parte | Qué hace`.
  4. Producción (VPS), secretos, Stripe, copias, actualizar.
- `CLAUDE.md` con las reglas de la sección 0, la línea **`@docs/REQUISITOS-SAAS.md`** (carga este documento en cada sesión) y la ficha del proyecto: tipo, nivel de seguridad (alta o media) y soporte con permiso.
- `docs/REQUISITOS-SAAS.md`: copia automática de este documento (la pone el script; no se edita a mano).
- `docs/plan.md` (alcance, fases y lo pendiente) y, en seguridad alta, `docs/SEGURIDAD.md`.
- `.claude/mapa.md` con el mapa de módulos.
- `docs/API.md` si el SaaS tiene API, y `android/README.md` si tiene app.

---

## 6. Checklist antes de dar por terminado un proyecto

> Claude repasa con Fran la lista que toque antes de cerrar y le recuerda lo que falte.

### 6.1 Todos los proyectos (SaaS y web corporativa)

- [ ] `CLAUDE.md` con `@docs/REQUISITOS-SAAS.md`, la copia en `docs/` y el proyecto en la lista del script de sincronización
- [ ] Páginas legales (aviso legal, privacidad, cookies) con los datos reales del titular
- [ ] WhatsApp, teléfono y formulario visibles; llamadas a la acción claras
- [ ] Cabecera y menú lateral siempre oscuros; la zona central cambia entre claro y oscuro (sigue al sistema, con botón) y tiene buen contraste en los dos
- [ ] Title y description **únicos** en cada página; un solo H1; `canonical`
- [ ] Open Graph correcto (probar la URL en opengraph.xyz) y Schema válido (search.google.com/test/rich-results)
- [ ] `/sitemap.xml` y `/robots.txt` correctos; favicon visible
- [ ] Imágenes con `alt`, WebP y lazy; URLs limpias; sin errores 404 en JS, CSS ni imágenes
- [ ] Móvil sin scroll horizontal y menú móvil funcionando
- [ ] **Google Analytics 4** recibe datos (Informes → Tiempo real), ID en el `.env`
- [ ] **Search Console** verificado, sitemap enviado e indexación solicitada de las páginas clave
- [ ] **Píxel de Meta** con eventos (ID puesto, no vacío)
- [ ] **Banner de cookies** que bloquea Analytics y Píxel hasta aceptar
- [ ] **Formularios**: llegan los emails y el **webhook a n8n**, probado con un envío real
- [ ] Despliegue: Nginx y HTTPS; en SaaS además Docker dev/prod comentados, `.env.example` y generador de secretos
- [ ] Copias (4.1): proyecto en `/opt/<proyecto>`, BD con imagen oficial, **imagen propia añadida a `IMAGENES`** (lo hace Claude si tiene acceso al VPS; si no, me lo recuerda), Salud con las copias en **verde** y su BD presente en el log de la siguiente copia
- [ ] README y CLAUDE.md (en SaaS además plan.md, mapa y, en seguridad alta, SEGURIDAD.md)

### 6.2 Solo SaaS

- [ ] Roles estándar (superadmin, administrador, personal, cliente final) y permisos en el backend
- [ ] Menús estándar con los mismos nombres (Plataforma: Resumen, Clientes, Cobros, Sugerencias, Comunicados, Actividad, Salud)
- [ ] Login: invitaciones, recuperar contraseña, bloqueo, Mis sesiones · autenticador si es seguridad alta
- [ ] Planes en configuración, límites, prueba, precio congelado
- [ ] Cuotas + pago con Stripe + webhook firmado · marcar pagada, anular, cargos sueltos, recibos
- [ ] Impagos: avisos 7 y 3 días, gracia, solo lectura, regularización automática
- [ ] Campana de avisos + email + push, con preferencias por usuario
- [ ] Mensajes internos y comunicados del superadmin
- [ ] Sugerencias con bandeja, estados y «Mis sugerencias»
- [ ] Tablas: CRUD, selección múltiple, acciones en bloque, exportar, archivados, papelera, deshacer
- [ ] Salud con semáforo, tareas y alertas por email; **estado de copias** leído de `/var/lib/estado-copias` (4.1)
- [ ] Entrar como (superadmin y administrador), banner, solo lectura por defecto y registro
- [ ] Actividad, marca, exportar datos, demo
- [ ] Aislamiento entre clientes probado
- [ ] Alta de clientes: Solicitudes desde la landing, crear cliente o demo, bienvenida, aceptación de condiciones
- [ ] Baja: cancelar suscripción, exportar, papelera y borrado definitivo, eliminar mi cuenta
- [ ] Integraciones: claves de API, webhooks salientes firmados, OpenAPI y `docs/API.md`
- [ ] PWA instalable; si hay app en Google Play, pagos ocultos dentro de la app y aviso de versión
- [ ] Dinero sin decimales `float`, fechas en Madrid, respuestas sin secretos
- [ ] Pruebas mínimas (1.20) y GitHub Actions en verde
- [ ] Landing de venta con planes, PWA, diseño sencillo
- [ ] Antes de clientes reales: textos legales revisados y servidor en la UE (en seguridad alta, también pentest externo y contrato de encargado del tratamiento)

