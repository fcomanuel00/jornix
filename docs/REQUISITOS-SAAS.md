# Requisitos comunes de todos mis proyectos (Framarketing)

> Documento maestro **único**: el original vive en `C:\Proyectos\REQUISITOS-SAAS.md` y **solo se edita ahí**.
> Cada proyecto lleva una **copia automática** en `docs/REQUISITOS-SAAS.md` y su `AGENTS.md` la carga con la línea `@docs/REQUISITOS-SAAS.md`. Así Claude la tiene **desde el primer mensaje de cada sesión**, tanto en mi PC como en la nube (donde no se ve mi disco `C:`), sin que yo tenga que adjuntarla ni recordarla.
> La copia **nunca se edita a mano**: la genera el script de sincronización (ver «Cómo se reparte este documento») cada vez que cambia el original.
> Todo lo que aparece aquí es **obligatorio** salvo que el proyecto diga expresamente lo contrario en su `AGENTS.md`.
> Hay **dos tipos de proyecto** (ver «Tipos de proyecto» justo debajo): **SaaS** y **web corporativa**. Cada uno aplica solo sus apartados.
> **Este documento SOLO AÑADE, nunca quita.** Si un proyecto ya tiene funciones, pantallas o mejoras que no salen aquí, **se quedan tal cual**: no se borran, no se simplifican ni se «igualan a la baja».
> Si algo del núcleo ya existe con otro nombre o en otro sitio, se **completa** lo que le falte para cumplir el estándar, sin quitar nada de lo que ya hace y sin perder datos. Si para cumplir el estándar habría que cambiar o quitar algo existente, **se pregunta antes**.

---

## Tipos de proyecto: qué apartados aplica cada uno

Al empezar, Claude me pregunta el tipo (si no está en el `AGENTS.md`) y aplica **solo lo que le toca**. Así una web sencilla no se llena de paneles que no necesita.

| Apartado | SaaS | Web corporativa |
|---|---|---|
| 0. Cómo trabajar conmigo | ✅ | ✅ |
| 1. Núcleo común (roles, paneles, cobros, Stripe, avisos, mensajes, sugerencias, salud, entrar como…) | ✅ | ❌ |
| 2. Frontend y producto | ✅ completo | ✅ solo 2.1 |
| 3. SEO, medición y formularios | ✅ (solo parte pública) | ✅ **completo: es lo principal** |
| 4. Infraestructura | ✅ completo | ✅ lo que aplique (puede ir en Plesk sin Docker) |
| 5. Documentación | ✅ completo | ✅ solo README y AGENTS.md |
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

> **Por qué**: una sesión de Claude en la nube clona el repo de GitHub y **no ve `C:\Proyectos`**. Si el archivo de instrucciones del proyecto solo nombra la ruta de mi PC, Claude no puede leer el documento y se salta el estándar (pasó en Optalia: Clientes sin «crear» ni selección múltiple, aunque la 1.8 ya lo pedía).

1. **Original**: `C:\Proyectos\REQUISITOS-SAAS.md`. Es el único que se edita.
2. **Copia en cada repo**: `docs/REQUISITOS-SAAS.md`, con una primera línea que avisa: «Copia automática. No editar aquí: el original está en `C:\Proyectos\REQUISITOS-SAAS.md`».
3. **Carga automática**: el `AGENTS.md` de cada proyecto incluye la línea `@docs/REQUISITOS-SAAS.md`. Claude Code abre solo ese archivo al empezar cada sesión y, con esa línea, carga también los requisitos. Sin él, el documento sigue en `docs/`, pero nadie lo abre.
   - **Por qué `AGENTS.md` y no `CLAUDE.md`**: es un nombre neutro, que usan varias herramientas de IA, y así no queda rastro de Claude en GitHub. Claude Code lo lee **solo si el proyecto no tiene `CLAUDE.md` ni `CLAUDE.local.md`**, y entiende igual la línea `@docs/REQUISITOS-SAAS.md`. Necesita Claude Code 2.1.277 o posterior.
   - **Prohibido crear `CLAUDE.md` o `CLAUDE.local.md` en un repo**: si aparece uno, Claude Code deja de leer `AGENTS.md` y se pierde el estándar sin avisar.
   - **Nada de carpeta `.claude/` en el repo**: el mapa de módulos va en `docs/mapa.md`. Si un proyecto necesita algo que solo funciona dentro de `.claude/` (ajustes o skills de Claude Code), se me pregunta antes.
4. **Script de sincronización**: `C:\Proyectos\sincronizar-requisitos.ps1`. Copia el original a `docs/` de cada proyecto de la lista, hace commit («Actualiza los requisitos comunes») a nombre de `fcomanuel00` y lo sube a GitHub. Si un repo tiene cambios sin subir en ese archivo, no lo pisa y avisa.
   - Proyectos de la lista: Optalia (`licitaciones`), Togalia (`togalia`), Mesira (`mesaria-bares`), Rutinova (`rutinova`), Juvemail (`juvemail`), `marketplace-desguace` y cada proyecto nuevo que se cree.
5. **Cuándo se ejecuta**: **siempre que Claude cambie el original**, en ese mismo momento, si tiene acceso a mi PC. Si no lo tiene, me lo recuerda con el comando exacto.
6. **Proyectos locales nuevos**: mi `CLAUDE.md` personal del PC (`%USERPROFILE%\.claude\CLAUDE.md`) dice: «si el proyecto no tiene `docs/REQUISITOS-SAAS.md`, lee `C:\Proyectos\REQUISITOS-SAAS.md` antes de empezar». No lo carga con `@`, para no cargarlo dos veces en los proyectos que ya llevan la copia. Ese sí se llama `CLAUDE.md` porque vive solo en mi PC, nunca en GitHub.

**Registro del cambio y cómo quitarlo si consume demasiado**

| Fecha | Cambio | Coste |
|---|---|---|
| 12/12/2026 | Copia en `docs/` + línea `@docs/REQUISITOS-SAAS.md` en el `CLAUDE.md` de Optalia, Togalia, Mesira y Rutinova, y script `sincronizar-requisitos.ps1` | El documento ocupa unos **58 KB ≈ 15.000 tokens**, que se cargan **en cada sesión** de esos proyectos |
| 2/1/2027 | En todos los repos, `CLAUDE.md` pasa a llamarse `AGENTS.md` y `.claude/mapa.md` pasa a `docs/mapa.md`, para que no quede rastro de Claude en GitHub | Ninguno: se carga lo mismo |

Si se come demasiados tokens, hay dos salidas (Claude lo hace en un momento):
- **Quitar la carga automática** (vuelve a costar 0): en el `AGENTS.md` de cada proyecto, cambiar la línea `@docs/REQUISITOS-SAAS.md` por el texto «Lee `docs/REQUISITOS-SAAS.md` antes de crear o cambiar pantallas, tablas o funciones». La copia se queda en `docs/` y el script sigue funcionando; Claude solo la abre cuando la necesita (en la nube también, porque está dentro del repo).
- **Término medio**: que el script copie a cada proyecto solo el estándar y **su propio apartado del anexo**, sin los de los demás proyectos. Baja bastante el tamaño.

---

## Cómo aplicar este documento a un proyecto

1. Añadir el proyecto a la lista del script de sincronización y poner en su `AGENTS.md` la línea `@docs/REQUISITOS-SAAS.md` y su ficha: «Tipo: SaaS o WEB CORPORATIVA» y, si es SaaS, «Nivel de seguridad: ALTA o MEDIA · Soporte con permiso: SÍ o NO» (lo que yo diga).
2. **Auditoría** punto por punto de los apartados de su tipo (tabla de arriba), con una tabla `Punto | Estado (hecho / a medias / falta) | Qué harás`. Mirar también el **anexo final**, por si el proyecto tiene pendientes ya detectados.
3. **No programar hasta que yo confirme la tabla.**
4. Completar lo que falte **de uno en uno**, esperando mi confirmación entre puntos.
5. Si el proyecto tiene clientes reales: ninguna migración borra datos, todas tienen `down()` y se recuerda hacer copia antes de desplegar.

---

## 0. Cómo trabajar conmigo (Claude)

- **Idioma**: todo en español: comentarios, mensajes de commit, textos de la app, documentación.
- **Nombres en el código en español** (clases, funciones, variables, tablas, campos, rutas, eventos). En inglés solo lo que impone el lenguaje o el framework (`@Controller`, `findMany`, `useState`, `*.service.ts`…). Sin tildes ni ñ en identificadores (`anio`, `peticion`).
- **PROHIBIDAS las variables de una letra o sin significado.** Cada variable, constante, parámetro y función lleva **una palabra en español que diga qué guarda o qué hace**:
  - ✅ `const fecha`, `let cabeceras`, `const mensaje`, `const llegada`, `for (const cliente of clientes)`, `usuarios.map((usuario) => …)`, `indice` en un bucle.
  - ❌ `let d`, `const h`, `m.headers`, `(u) => …`, `for (let i…)`, `x`, `tmp`, `aux`, `data`, `res2`, abreviaturas como `usr` o `cnt`.
  - Sin excepciones, tampoco en bucles, funciones flecha o código «rápido». Ejemplo: `let coche`, nunca `let c`.
  - En el código que Claude toque, renombra también las letras sueltas que ya hubiera en esas funciones.
  - En JS/TS, la regla de ESLint `id-length` (`{ min: 3, exceptions: ["id"] }`) impide que se cuele. En PHP, lo revisa Claude antes de cada commit.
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
- **Git**: commits solo a nombre de `fcomanuel00`. Mensajes en español.
- **NI RASTRO de Claude, Claudia, Anthropic ni de ninguna IA en GitHub.** Nada de eso en:
  - commits (ni `Co-Authored-By`, ni `Claude-Session`, ni menciones en el mensaje);
  - pull requests (título, descripción, «Generated with…», emojis de robot);
  - **nombres de rama**: nada de `claude/…`, `claudia/…` ni parecidos;
  - etiquetas, comentarios de GitHub, issues ni releases;
  - **nombres de archivo y carpeta**: nada de `CLAUDE.md`, `CLAUDE.local.md` ni carpeta `.claude/`. Las instrucciones del proyecto van en `AGENTS.md` y el mapa en `docs/mapa.md`.
- **Nombres de rama en español** que digan qué se hace: `arreglo/hora-correos`, `mejora/tabla-clientes`, `nuevo/sugerencias`. Si la herramienta crea una rama con otro nombre, se renombra **antes de subirla** (`git branch -m arreglo/hora-correos`), y si ya está subida, se renombra en GitHub (el PR abierto la sigue solo).
- Antes de cada `push`, Claude revisa que ni la rama, ni los commits, ni el PR lleven ninguna de esas palabras.
- **Al empezar un proyecto**, pedirme los datos de la sección 3.1 (negocio, keywords, Analytics, Píxel, webhook…). Si aún no los tengo, dejarlo preparado con variables vacías y apuntarlo como pendiente.
- **Antes de dar por terminado un proyecto**, repasar la checklist de la sección 6 y **recordarme lo que falte**, sobre todo lo de la sección 3. No decir «terminado» con algo de esa sección sin hacer.
- **Al empezar un proyecto**, preguntarme el **tipo (SaaS o web corporativa)** si no está en el `AGENTS.md`. Si es SaaS, también el **nivel de seguridad (alta o media)**, y construir primero el núcleo de la sección 1.
- Antes de explorar un proyecto grande, leer `docs/mapa.md` (mapa de módulos) y mantenerlo al día al crear, mover o borrar módulos.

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
6. **Mensajes**: el soporte con los usuarios de los clientes (sección 1.6). Cada usuario tiene su conversación con el superadmin, y el superadmin puede escribir primero a uno o a varios usuarios de un cliente (también con un botón «Enviar mensaje» en la ficha del cliente).
7. **Actividad**: registro de todo lo importante de la plataforma.
8. **Salud**: estado del sistema (sección 1.9).

> El menú «Clientes» puede mostrar el nombre del negocio («Despachos», «Restaurantes», «Gimnasios»), pero va en el mismo sitio y funciona igual.

**Ficha de un cliente (superadmin)**, con pestañas: Datos · Plan y cobros · Usuarios · Actividad · Soporte (botón «Entrar como»).

**Panel del cliente (administrador)**
1. **Inicio** (resumen del negocio)
2. *[Módulos propios del SaaS]*
3. **Equipo**: personal, roles, invitar, baja, reactivar, entrar como uno de ellos.
4. **Mensajes**: con el equipo (de dos y de grupo) y con el soporte de la plataforma (sección 1.6).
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
  - Conversaciones **de dos** (si ya existe, se reutiliza) y **de grupo** (con nombre; cualquiera del grupo añade gente, solo quien lo creó quita a otros; se puede salir).
  - Adjuntos con **arrastrar y soltar**, varios a la vez, guardados como el resto de archivos (cifrados en seguridad alta, antivirus, tipo real comprobado). Cuentan en el almacenamiento del cliente.
- **Soporte con la plataforma**: cada usuario del cliente tiene **su propia conversación** con el superadmin (la ve solo él y el soporte; sus compañeros, no).
  - En la lista de Mensajes del usuario sale **siempre la primera**, aunque aún no haya escrito.
  - Lo que escribe el superadmin sale firmado como «Soporte de *nombre del SaaS*», no con su nombre.
  - El superadmin ve todas en Plataforma › Mensajes (con el usuario y el cliente, buscador y filtro por cliente) y puede **escribir primero** a uno o a varios usuarios de un cliente; a cada uno, en la suya.
  - Funciona **también en solo lectura** por impago: pueden necesitar ayuda justo para pagar.
  - El superadmin **no ve** las conversaciones del equipo, y en «Entrar como» no se pueden leer los mensajes internos.
- Aviso en la campana, y email si no se ha leído en X minutos.
  - Concretamente: en la campana al momento (sin email) y, si sigue sin leer **15 minutos**, **un** email sin el contenido («Tienes mensajes sin leer»), que no se repite por los mismos mensajes y respeta las preferencias de avisos del usuario. Si ya tenía mensajes sin leer de esa conversación, no se le vuelve a llenar la campana.
- **Comunicados** del superadmin: mensaje a todos los clientes, a un plan o a uno solo. Aparece en Avisos y por email.
- Nunca se ven mensajes de otro cliente.
- Textos de los mensajes **cifrados** en seguridad alta. Mientras la conversación está abierta, se consulta cada pocos segundos (no hace falta tiempo real).
- También en la **API v1** (leer, escribir, nueva conversación y escribir a soporte) y con un **webhook** de mensaje nuevo (1.17).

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

Cada SaaS indica su nivel en su `AGENTS.md`: **alta** o **media**.

**Media** (SaaS normales: gimnasios, hostelería, comercios…). Usuario y contraseña, **sin autenticador**.
- Todo lo de la sección 1.3 (invitaciones por enlace, recuperar contraseña, bloqueo, cerrar sesiones).
- Contraseñas con el hash del framework (bcrypt o Argon2), mínimo 8 caracteres.
- **Sesiones a prueba de manipulación** (contra el «cookie tampering»: cambiar en la cookie el usuario o el rol para hacerse pasar por administrador):
  - La cookie de sesión lleva **solo un código aleatorio** que se busca en la BD, o un **token firmado** con una clave que solo tiene el servidor. **Nunca** el id, el email o el rol del usuario, ni en claro ni codificado (hexadecimal o base64 no protegen nada).
  - El **rol y el cliente se leen de la BD en cada petición**. Si van dentro de un token firmado, se comparan con la BD y, si no coinciden (le han cambiado el rol, lo han dado de baja), la sesión deja de valer.
  - Cookie `HttpOnly`, `Secure` y `SameSite`. El token de sesión **nunca en `localStorage`**: ahí lo puede leer cualquier script de la página si hubiera un fallo XSS.
  - La clave de firma es obligatoria en producción: si falta o tiene el valor de ejemplo, la app no arranca.
  - Una prueba automática manda una cookie o un token cambiado a mano y comprueba que se rechaza.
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
- **Excepción «soporte con permiso»** (solo si el `AGENTS.md` del proyecto lo dice; hoy **solo Togalia**, por el secreto profesional): hace falta el **permiso del cliente** (interruptor en Ajustes, retirable al instante), **mi código del autenticador** en ese momento, dura **1 hora**, hay lista blanca de acciones y el cliente recibe **aviso en la app y por email**.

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
- Páginas **legales OBLIGATORIAS en todas las webs**: **aviso legal**, **política de privacidad** y **política de cookies**, enlazadas en el pie de todas las páginas. **Ninguna web se publica sin las tres.** Los datos del titular van en la configuración.
- **Titular según el grupo** de la web:

  | Grupo | Titular | NIF |
  |---|---|---|
  | Grupo Romatel | **ROMATEL GLOBAL SL** | **B26573931** |
  | Grupo Allcotex | **GRUPO ALLCOTEX CONFECCIÓN Y CONFORT SL** | **B19420660** |

  Si no está claro de qué grupo es una web, Claude **me lo pregunta** antes de publicar las legales; no lo supone.
- **PROHIBIDO publicar texto provisional**: nada entre corchetes («[pendiente]», «[teléfono]», «[dirección]»), ni «XXX», «Lorem ipsum», un teléfono o NIF inventado. **Mejor no poner nada.** Si un dato no se tiene, **no sale**: la plantilla omite la línea entera. Lo que falta se apunta en `docs/plan.md`, no en la web. Una prueba automática comprueba que las páginas públicas no contienen «pendiente» ni texto entre corchetes.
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
**Grupo (Romatel o Allcotex) para el titular de las legales** · nombre de la empresa · dominio · teléfono · WhatsApp · email · dirección completa · ciudad o zona · sector · redes sociales (Facebook, Instagram, LinkedIn…) · ficha de Google Business · **keywords** principales por página · ID de Google Analytics · **ID del Píxel de Meta** (un píxel con el nombre del proyecto) · **código de verificación del dominio en Meta** (o hacerlo por DNS) · URL del webhook de n8n · clave de reCAPTCHA (si la hay).
Lo que no tenga aún se deja como variable vacía (y no sale en la web) y se apunta como pendiente en `docs/plan.md`, **nunca en la web**. Antes de dar el proyecto por terminado, Claude me recuerda lo que siga vacío, sobre todo el **Píxel** y la **verificación del dominio en Meta**.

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
- **`FAQPage` en cualquier página que tenga preguntas frecuentes** (también en webs corporativas), con las mismas preguntas y respuestas que se ven en la página: Google puede mostrarlas desplegadas en el resultado y ocupas más espacio.
- Además del tipo principal: `WebSite` en la home y `ItemList` en los listados de servicios, proyectos o productos. `LocalBusiness` siempre que el negocio trabaje en una zona o tenga dirección (es el que más ayuda en búsquedas «… en Sevilla» y en Maps).

### 3.5 Sitemap, robots y favicon
- `/sitemap.xml` **generado solo** con todas las páginas públicas (`loc`, `lastmod`, `changefreq`, `priority`: 1.0 inicio, 0.8 principales, 0.6 secundarias, 0.5 productos). Fuera: paneles, `/admin`, subidas, pagos y webhooks.
- `/robots.txt` dinámico: `Allow: /`, `Disallow` de paneles, subidas, pagos y webhooks, y al final `Sitemap: https://<dominio>/sitemap.xml`.
- **Nunca** bloquear en `robots.txt` páginas públicas que deben posicionar (`/contacto`, servicios…). `Disallow` solo para lo que no debe salir en Google.
- `favicon.ico` en la raíz (32×32 o 64×64) + icono para móvil (`apple-touch-icon`) y `manifest` si es PWA.

### 3.6 Contenido y estructura
- **Un solo `<h1>`** por página con la keyword; `<h2>` para secciones y `<h3>` para subsecciones, sin saltar niveles.
- **Imágenes**: `alt` descriptivo (nunca vacío ni «imagen»), nombre de archivo descriptivo (`fibra-optica-sevilla.webp`, no `IMG_001.jpg`), formato **WebP**, máx. 200 KB y `loading="lazy"` fuera de la primera pantalla.
- **URLs limpias**: minúsculas, con guiones (`/fibra-optica`), sin extensiones (`.html`, `.php`) ni parámetros innecesarios.
- **Cada `<h2>` aporta keyword o beneficio**: nada de encabezados que solo repiten la marca o una palabra suelta. Si es decorativo, no va en `<h2>`.
- **Más páginas indexables = más búsquedas cubiertas**: una URL propia por servicio, por módulo o producto, por proyecto o caso de éxito y por comparativa o recurso útil (p. ej. «PrestaShop vs WooCommerce», auditoría gratuita). Todas en el sitemap y enlazadas entre sí.
- **Texto suficiente**: la home y cada página de servicio con contenido real, no solo titulares (orientativo: 800+ palabras en la home, 400+ en cada servicio).
- **Blog**: Claude lo propone si el proyecto vive del SEO (mejor con temas que la competencia no cubre), pero solo se monta si lo pido. Si se monta: `/blog` y `/blog/<slug>`, autor y fecha visibles, schema `Article` y entradas en el sitemap. Nada de publicar de golpe varios artículos genéricos seguidos: se nota hecho en serie.

### 3.7 Velocidad y móvil (Core Web Vitals)
- CSS y JS minificados; scripts con `defer` o `async` (nada que bloquee la carga en la cabecera).
- Fuentes con `font-display: swap`.
- Diseño **mobile-first**: responsive en todos los tamaños, menú móvil que funciona, sin scroll horizontal.
- **Stack ligero en webs corporativas**: HTML generado en el servidor (Express, Thymeleaf…) sin framework de interfaz si no hace falta. React/Next.js solo cuando haya mucha interactividad (paneles, áreas de cliente). Menos JavaScript = mejor nota en móvil.
- Compresión (Brotli o gzip) y caché larga de estáticos (CSS, JS, imágenes) en Nginx. CDN (p. ej. Cloudflare) si el proyecto recibe tráfico de toda España.
- Medir con **PageSpeed Insights** (móvil) al publicar y compararlo con la competencia.

### 3.8 Google Analytics 4
- En un archivo aparte (`/js/analitica.js`) cargado con `defer`, ID en `GA_ID`. Cuenta de Framarketing; propiedad = dominio de la web.
- Eventos clave: envío de formulario, clic en WhatsApp o teléfono, alta o prueba, compra o pago.
- En apps con login: solo en la parte pública, nunca dentro del panel con datos de clientes.

### 3.9 Google Search Console
- Verificar el dominio por **DNS (registro TXT)**, que cubre todos los subdominios. Si no se puede, archivo `google<codigo>.html` en la raíz.
- Enviar el sitemap y **solicitar indexación** de las 5-10 páginas clave tras publicar (máx. 10 al día).

### 3.10 Píxel de Meta (Facebook / Instagram)
- Con su ID (`META_PIXEL_ID`) y eventos: `PageView`, `Lead` (formulario), `CompleteRegistration` (alta), `Purchase` (pago).
- **Un píxel (conjunto de datos) por proyecto**, con el nombre del proyecto («optalia web», «togalia web»…), en el portfolio «Agencia Framarketing». Nada de píxeles con nombres sueltos («1», «2», «3»).
- **Dominio verificado en Meta Business** (Configuración → Seguridad de la marca → Dominios → Añadir), obligatorio en cada proyecto: sin él, Meta limita los eventos que usa para los anuncios.
  - Por **metaetiqueta** `<meta name="facebook-domain-verification" content="…">` en la cabecera de la web pública (también en la página de inicio), con el código en `META_VERIFICACION_DOMINIO` del `.env`, nunca escrito a mano en la plantilla. En una web estática, en el `/js/config.js` generado al desplegar o por **registro DNS TXT**.
  - Tras publicarla, pulsar «Verificar dominio» en Meta (puede tardar hasta 72 h).
  - Lo mismo vale para Google Search Console si no se verifica por DNS: `GOOGLE_VERIFICACION`.
- Comprobar con «Probar eventos» del Administrador de eventos que llega el `PageView` tras aceptar las cookies.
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
- **Node.js + Express** (como framarketing.es y allcotex.com): rutas propias `app.get('/sitemap.xml')` y `app.get('/robots.txt')`; etiquetas en un parcial común de la cabecera; `canonical` construido en el servidor con `req.path`; `compression()` activado y `app.disable('x-powered-by')`; el 404 devuelve una página HTML con `noindex` y enlaces a las páginas principales, no solo texto plano.
- **Next.js**: `metadata` o `generateMetadata` en cada página, `app/sitemap.ts` y `app/robots.ts`, y el JSON-LD dentro del componente de la página.

### 3.14 Cabeceras de seguridad (en Nginx o en el backend)
- `Strict-Transport-Security` (HSTS), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (o `frame-ancestors` en la CSP), `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (cámara, micro y ubicación desactivados si no se usan) y una `Content-Security-Policy` que permita solo los dominios que la web usa (Stripe, Google, Meta…).
- Ocultar las cabeceras que delatan la tecnología (`X-Powered-By`): en Express con `app.disable('x-powered-by')`; en Plesk con `proxy_hide_header X-Powered-By;` en las directivas adicionales de Nginx.
- Comprobar con securityheaders.com.

### 3.15 Confianza y prueba social (lo que convierte la visita en cliente)
- **Reseñas reales**: ficha de Google Business con reseñas y enlace directo para dejarlas; testimonios en la web solo de clientes reales (nombre, empresa y, si se puede, logo). Nunca inventados ni «ilustrativos».
- **Casos de éxito** con datos (antes/después: tráfico, ventas, ROAS) y enlace a la web del cliente.
- **Redes sociales enlazadas** y visibles en el pie (y en `sameAs` del schema).
- **Fichas de productos digitales** (módulos, plugins, apps): versiones compatibles, capturas o vídeo de demo, registro de cambios (changelog), qué incluye la licencia y valoraciones de compradores.
- Precios «desde» visibles cuando el sector lo permita, y el proceso de trabajo explicado en pasos (diagnóstico → propuesta cerrada → desarrollo → entrega).

### 3.16 Revisión rápida de SEO (propia o de la competencia)
Con la web abierta, pegar en la consola del navegador (F12 → Consola):
```js
const q=s=>document.querySelector(s), im=[...document.images];
({title:document.title, desc:q('meta[name=description]')?.content, canonical:q('link[rel=canonical]')?.href,
 h1:[...document.querySelectorAll('h1')].map(e=>e.innerText.trim()), h2:document.querySelectorAll('h2').length,
 schema:[...document.querySelectorAll('script[type="application/ld+json"]')].map(s=>{try{const j=JSON.parse(s.textContent);return [].concat(j['@graph']||j).map(x=>x['@type'])}catch(e){return 'error'}}),
 imagenes:im.length, sinAlt:im.filter(i=>!i.alt).length, palabras:document.body.innerText.split(/\s+/).length,
 urlsSitemap:(await (await fetch('/sitemap.xml')).text()).match(/<loc>/g)?.length||0})
```
- Devuelve title, description, canonical, H1, número de H2, tipos de schema, imágenes sin `alt`, palabras de la página y URLs del sitemap.
- La tecnología se ve en las cabeceras (F12 → Red → la primera petición): `x-nextjs-*` = Next.js; ETag `W/"tamaño-hash"` con `charset=utf-8` en minúsculas = Express; `X-Powered-By: PleskLin` = Plesk.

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
- `AGENTS.md` con las reglas de la sección 0, la línea **`@docs/REQUISITOS-SAAS.md`** (carga este documento en cada sesión) y la ficha del proyecto: tipo, nivel de seguridad (alta o media) y soporte con permiso.
- `docs/REQUISITOS-SAAS.md`: copia automática de este documento (la pone el script; no se edita a mano).
- `docs/plan.md` (alcance, fases y lo pendiente) y, en seguridad alta, `docs/SEGURIDAD.md`.
- `docs/mapa.md` con el mapa de módulos.
- `docs/API.md` si el SaaS tiene API, y `android/README.md` si tiene app.

---

## 6. Checklist antes de dar por terminado un proyecto

> Claude repasa con Fran la lista que toque antes de cerrar y le recuerda lo que falte.

### 6.1 Todos los proyectos (SaaS y web corporativa)

- [ ] **Ninguna variable de una letra** ni sin significado: todas con palabras en español que digan qué guardan
- [ ] **Cero rastros de Claude, Claudia, Anthropic o IA** en GitHub: ramas, commits, PR, etiquetas, comentarios y nombres de archivo (`AGENTS.md` y `docs/mapa.md`; ni `CLAUDE.md` ni carpeta `.claude/`)
- [ ] `AGENTS.md` con `@docs/REQUISITOS-SAAS.md`, la copia en `docs/` y el proyecto en la lista del script de sincronización
- [ ] **Aviso legal, privacidad y cookies publicados**, enlazados en el pie, con el titular de su grupo (ROMATEL GLOBAL SL · B26573931, o GRUPO ALLCOTEX CONFECCIÓN Y CONFORT SL · B19420660)
- [ ] **Ni un texto provisional** en lo publicado: nada entre corchetes, «pendiente», «XXX» ni datos inventados
- [ ] WhatsApp, teléfono y formulario visibles; llamadas a la acción claras
- [ ] Cabecera y menú lateral siempre oscuros; la zona central cambia entre claro y oscuro (sigue al sistema, con botón) y tiene buen contraste en los dos
- [ ] Title y description **únicos** en cada página; un solo H1; `canonical`
- [ ] Ningún `<h2>` que solo repita la marca; `FAQPage` en las páginas con preguntas frecuentes
- [ ] `robots.txt` no bloquea ninguna página pública que deba posicionar (p. ej. `/contacto`)
- [ ] Cabeceras de seguridad (3.14) puestas y sin `X-Powered-By`; PageSpeed móvil medido
- [ ] Prueba social (3.15): reseñas o testimonios reales y redes enlazadas en el pie; en productos digitales, versiones compatibles y changelog
- [ ] Open Graph correcto (probar la URL en opengraph.xyz) y Schema válido (search.google.com/test/rich-results)
- [ ] `/sitemap.xml` y `/robots.txt` correctos; favicon visible
- [ ] Imágenes con `alt`, WebP y lazy; URLs limpias; sin errores 404 en JS, CSS ni imágenes
- [ ] Móvil sin scroll horizontal y menú móvil funcionando
- [ ] **Google Analytics 4** recibe datos (Informes → Tiempo real), ID en el `.env`
- [ ] **Search Console** verificado, sitemap enviado e indexación solicitada de las páginas clave
- [ ] **Píxel de Meta** con eventos (ID puesto, no vacío), un píxel con el nombre del proyecto y **dominio verificado en Meta Business** (metaetiqueta o DNS) y botón «Verificar dominio» pulsado
- [ ] **Banner de cookies** que bloquea Analytics y Píxel hasta aceptar
- [ ] **Formularios**: llegan los emails y el **webhook a n8n**, probado con un envío real
- [ ] Despliegue: Nginx y HTTPS; en SaaS además Docker dev/prod comentados, `.env.example` y generador de secretos
- [ ] Copias (4.1): proyecto en `/opt/<proyecto>`, BD con imagen oficial, **imagen propia añadida a `IMAGENES`** (lo hace Claude si tiene acceso al VPS; si no, me lo recuerda), Salud con las copias en **verde** y su BD presente en el log de la siguiente copia
- [ ] README y AGENTS.md (en SaaS además plan.md, mapa y, en seguridad alta, SEGURIDAD.md)

### 6.2 Solo SaaS

- [ ] Roles estándar (superadmin, administrador, personal, cliente final) y permisos en el backend
- [ ] Menús estándar con los mismos nombres (Plataforma: Resumen, Clientes, Cobros, Sugerencias, Comunicados, Actividad, Salud)
- [ ] Login: invitaciones, recuperar contraseña, bloqueo, Mis sesiones · autenticador si es seguridad alta
- [ ] Planes en configuración, límites, prueba, precio congelado
- [ ] Cuotas + pago con Stripe + webhook firmado · marcar pagada, anular, cargos sueltos, recibos
- [ ] Impagos: avisos 7 y 3 días, gracia, solo lectura, regularización automática
- [ ] Campana de avisos + email + push, con preferencias por usuario
- [ ] Mensajes internos (de dos y de grupo), soporte de cada usuario con el superadmin y comunicados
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

---

## 7. Errores que Fran ya ha corregido (no repetirlos en ningún proyecto)

> Cada fallo que Fran ha tenido que señalar se apunta aquí con la regla que deja. Claude lo lee antes de trabajar y **no lo repite**. Se añaden los nuevos al final, con fecha.

| Fecha | Error | Regla que queda |
|---|---|---|
| 9/12/2026 | Se conectó el antivirus de Togalia a una red compartida con Optalia | **Los proyectos nunca se vinculan entre sí.** Un servicio común (como `clam-antivirus`) entra en cada proyecto por **su propia red**, y los proyectos no se ven entre ellos |
| 9/12/2026 | Commits con un autor o email que no eran los de Fran | Commits **solo** a nombre de `fcomanuel00` <`fmrodriguez91@hotmail.com`>, **hechos en el PC de Fran** para que salgan firmados (*Verified*), sin menciones a Claude |
| 12/12/2026 | La tabla de Clientes no dejaba crear, ni seleccionar varios, ni archivar o borrar | El estándar 1.8 se aplica **sin que Fran lo pida**: toda tabla nace con crear, editar, selección múltiple, acciones en bloque, archivar, papelera y exportar |
| 13/12/2026 | «Entrar como» existía pero solo dentro de una pestaña de la ficha, y Fran no lo encontraba | Lo que pide el estándar tiene que **verse donde se espera**: botón en la fila de la tabla y en la cabecera de la ficha, no escondido |
| 13/12/2026 | Las búsquedas no parecían editables (solo se editaban pulsando en un hueco de la fila) | Toda fila editable lleva un botón **«✏️ Editar»** visible. El enlace del nombre no sustituye a la edición |
| 13/12/2026 | La plataforma mandaba al anuncio oficial, ilegible («tanto texto para decir que quiere 50 almohadas») | La app **facilita la vida**: explica en lenguaje llano lo importante (qué, cuántos, dónde, para cuándo, requisitos). Enviar a otra web es el último recurso |
| 13/12/2026 | El resumen falló (la IA estaba apagada) y el aviso salió arriba, fuera de la vista: «no ha hecho nada» | Si un botón no puede funcionar, el **motivo se ve junto al botón** y se ofrece la solución ahí mismo (p. ej. «Activar la IA») |
| 13/12/2026 | Pagos de Stripe de todos los proyectos llegaban al webhook de cada uno, y los cobros no se distinguían | Cada pago va **etiquetado con su proyecto** (`metadata.proyecto`, descripción «Proyecto · …» y sufijo en el extracto) y cada webhook **ignora lo que no es suyo** |
| 13/12/2026 | Se abrió una pestaña nueva de Chrome cuando Fran ya tenía la página abierta | En el navegador de Fran se trabaja **en la pestaña que él ya tiene abierta** si la nombra; no se abren pestañas de más, y las abiertas por Claude se cierran |
| 13/12/2026 | Un píxel de Meta se llamaba «3» | Todo recurso externo (píxel, webhook, clave) lleva el **nombre del proyecto** |
| 14/12/2026 | Las legales publicaban «NIF: [pendiente]» y «Domicilio: [pendiente]» | **Nunca se publica un dato de relleno.** Si no se tiene, la línea no sale (2.1) |
| 14/12/2026 | El titular de Optalia figuraba como persona física | Titular de Optalia: **ROMATEL GLOBAL SL (B26573931)**, sin domicilio. Preguntar el titular de cada proyecto antes de publicar las legales; no deducirlo |
| Oct. 2026 | Buscaba el código de Rutinova en una carpeta que no era (estaba en WSL, que la herramienta de carpetas no abre) | Todo proyecto vive en `C:\Proyectos\<repo>` enlazado a GitHub. Si no aparece ahí, preguntar dónde está en vez de dar vueltas |
| 26/11/2026 | En el menú lateral de Rutinova se marcaban (sombreados) tres botones a la vez | En el menú solo se marca la opción activa; comprobarlo con una captura en las páginas cuyas rutas empiezan igual |
| 9/12/2026 | Seguía preguntando paso a paso después de que Fran dijera «hazlo todo, no me preguntes» | Cuando Fran dice «hazlo todo» o «hazlo tú», se hace todo seguido. Solo se para ante algo irreversible o un dato que solo tiene él |
| 9/12/2026 | Dije que no tenía acceso al VPS porque `ssh root@rutinova.es` falló («Host key verification failed») | Al VPS se entra **por IP**: `ssh root@84.246.212.108` desde el PowerShell del PC de Fran. Antes de decir «no tengo acceso», probar todas las vías |
| 9/12/2026 | Un comando SSH mandado desde PowerShell se rompió (PowerShell interpretó `$(date …)` y las comillas) y dejó un archivo vacío en `/root` | Los scripts para el VPS van en un `@'…'@`, sin `\r`, en base64: `echo <base64> \| base64 -d \| bash`. Si algo se crea por error en el servidor, se borra y se dice |
| 9/12/2026 | En un resumen puse «Avisar por email» sin explicarlo y Fran tuvo que preguntar «esto qué es» | Cada función nueva se explica en una frase: qué hace y dónde está. Nada de nombres de botones sueltos |
| 9/12/2026 | Iba a lanzar en el VPS una simulación de algo que aún no estaba desplegado (habría salido el resultado del código viejo) | Antes de probar algo en producción, comprobar qué versión hay desplegada |
| 14/12/2026 | El código de verificación del dominio en Meta se escribió a mano en la plantilla de Rutinova | Los códigos de verificación (Meta y Google) también van en el `.env` (`META_VERIFICACION_DOMINIO`, `GOOGLE_VERIFICACION`), como los IDs (3.10) |
| 7/12/2026 | Una mejora propuesta para Togalia cambiaba pantallas que ya funcionaban («solo añadimos funcionalidades, no quitamos las existentes… incluso la interfaz, no la toques») | En un proyecto con clientes **solo se añade**: no se quitan funciones ni se cambia la interfaz que ya funciona; se mejora encima |
| 7/12/2026 | Una función nueva de Togalia se iba a hacer solo para la web («no olvides que tenemos APIs») | Toda función nueva entra **también en la API v1 y en los webhooks** (1.17) en el mismo cambio, con su documentación |
| 8/12/2026 | Para invitar a su abogado, el rol «Abogado» de Togalia le dejaba ver todos los expedientes, clientes, agenda y facturas del despacho | Al invitar a alguien del equipo se puede elegir ahí mismo **«Solo los asuntos que le asigne»**: ve solo lo suyo, sin facturas ni clientes de otros asuntos (1.1) |
| 8/12/2026 | Una respuesta de una letra («v») se tomó como un «sí» para corregir el documento común, y Fran no quería que se tocara | El documento común **solo se edita cuando Fran lo pide expresamente**. Si lo manda sin más, es para revisar qué le falta al proyecto. Si la respuesta no es un sí claro, se pregunta |
| 14/12/2026 | El formulario de contacto de Togalia no llegaba a n8n y el código de Google Search Console estaba escrito a mano en `index.html` | Todo formulario manda también el **webhook firmado a n8n**, en segundo plano y con reintentos (3.12), y el flujo de n8n **comprueba la firma**. El cuerpo firmado va con las claves en orden alfabético, porque n8n puede reordenarlas al leerlo y la firma dejaría de cuadrar. Las etiquetas de verificación de Meta y Google van en el HTML (no las aceptan si las añade JavaScript), puestas al arrancar desde el `.env` |
| 21/12/2026 | Al quitar la oferta de Rutinova, Fran dijo «dejamos la cuota tal cual» y se dejaron en la web los precios baratos de la oferta, cuando quería los normales | Cuando una frase sobre precios o cobros se puede leer de dos maneras (lo que pagan los clientes actuales o lo que verá la web), **preguntar antes** con una tabla «antes → después». Los clientes actuales nunca cambian de importe (precio congelado) |
| 2/1/2027 | Los repos tenían `CLAUDE.md` y una carpeta `.claude/`, y un PR salía de una rama `claudia/…` | **Ni rastro de IA en GitHub**: instrucciones en `AGENTS.md`, mapa en `docs/mapa.md`, ramas con nombre en español. No se borran esos archivos: se renombran, porque sin ellos las sesiones en la nube no cargan el estándar |

---

## 7. Errores ya corregidos (no repetir)

> Fallos que Fran ha tenido que corregir. Claude los revisa antes de entregar algo parecido. Si aparece uno nuevo, se añade aquí con la regla que lo evita.

### 7.1 Datos de clientes y privacidad
| Error | Regla para no repetirlo |
|---|---|
| Capturas de la landing con el nombre y la carta de un cliente real (Galán en el hero de Mesira) | Las capturas y demos usan **solo** el cliente ficticio de demo («Restaurante Demo»). Nunca datos, nombres ni logos de clientes reales |
| Textos de ejemplo de los formularios con el nombre de un cliente real («galan» en el campo Local) | Ejemplos **genéricos** («mi-bar», «Mi restaurante»), nunca de un cliente |
| Pistas de que existe un superadmin (mensajes tipo «vacío si eres superadmin», rutas o archivos con su nombre a la vista) | El acceso de superadmin es **secreto**: sin textos, ayudas ni nombres de archivo que lo delaten; su código se carga aparte |
| Correos redactados en nombre de Fran con su teléfono o su email | En los correos que firma Fran, **solo su nombre** |

### 7.2 Despliegue y servidor
| Error | Regla para no repetirlo |
|---|---|
| Desplegar o avisar de despliegues en Vercel cuando ya no se usa | Los proyectos van en el **VPS con Docker**. Vercel desactivado (`ignoreCommand: "exit 0"`); no se publica nada ahí |
| Cambios hechos a mano en el VPS que no estaban en GitHub (commit de otra sesión, topes de RAM en el compose) y que bloquearon el `git pull` | **Nada se cambia solo en el VPS.** Todo va primero al repo y el VPS solo hace `git pull`. Si se encuentra un cambio local, se sube al repo antes de seguir, sin perderlo |
| Healthcheck con `localhost` que fallaba (en Alpine resuelve a IPv6 y la app escucha en IPv4) | En los healthchecks, **`127.0.0.1`**, nunca `localhost` |
| Correo por SMTP en el puerto 587, que Plesk no tiene abierto | En el servidor de correo de Plesk, **puerto 465** (SSL) |
| Etiquetas de Watchtower al revés (la base de datos actualizándose sola) | Base de datos con `watchtower.enable: "false"`; comprobarlo en cada compose |
| Un comando con tubería (`\| tail`) que escondió un error y siguió como si nada | En bash, `set -o pipefail` (o comprobar cada paso) en comandos encadenados que borran o mueven cosas |
| Ediciones de archivos con tildes desde PowerShell que salieron mal (acentos rotos) | Para editar textos con tildes en el PC, un script de **Node** (UTF-8) o las herramientas de archivos, no cadenas pasadas por PowerShell |
| Carpeta local del PC desfasada respecto a GitHub | Al empezar, `git pull --ff-only` en `C:\Proyectos\<repo>`; al terminar, el PC queda al día |

### 7.3 Producto y pantallas
| Error | Regla para no repetirlo |
|---|---|
| Botones relacionados separados (por ejemplo, «Impresión directa» lejos de «Instalar app») | Las acciones del mismo tipo van **juntas**, una al lado de otra |
| Listados de avisos que no seguían el orden de llegada (pedidos web aparte) | Los avisos se **mezclan por orden de llegada**; si un canal tiene prioridad, se le da con una ventaja de tiempo, no separándolo |
| Probar una función en la app que no era (el aviso «Sin internet» solo está en la sala) | Al entregar, decir **dónde** se prueba cada cosa (qué app, qué pantalla) |
| IDs de Analytics o Tag Manager escritos a mano en el código | Los IDs van en el `.env` y, en webs estáticas, en `/js/config.js` generado al arrancar (3.10 y 3.11) |

### 7.4 Forma de trabajar
| Error | Regla para no repetirlo |
|---|---|
| Mandar varios pasos de golpe | **Un paso cada vez** y esperar confirmación (sección 0) |
| Comandos sin explicar | Siempre la tabla `Parte \| Qué hace` |
| Contestar a un mensaje que era para otra conversación («eso no era para ti») | Si un mensaje no encaja con la tarea en curso, **preguntar** antes de ponerse a hacerlo |
| Pedir a Fran que haga a mano algo que Claude podía hacer (por ejemplo, editar el `.env` del VPS teniendo acceso) | Si hay acceso (PC, VPS por SSH, GitHub), **lo hace Claude** y luego lo cuenta |

### 7.5 Lecciones de Juvemail (13-14/12/2026): móvil, apps y servidor

**Móvil y pantallas**
| Error | Regla para no repetirlo |
|---|---|
| Avatares con la inicial en cada fila que solo ocupaban sitio | Nada decorativo que quite espacio en listas del móvil. Selección en el móvil **manteniendo pulsado**; la casilla solo en PC |
| Deslizar una fila borraba sin poder elegir | Los gestos (deslizar a izquierda/derecha) se **configuran en Ajustes**, con opción «Nada» para desactivarlos |
| Al seleccionar aparecía de golpe una barra llena de iconos | Barra de selección **compacta**: las 3-4 acciones principales y el resto en un menú **⋮** |
| Botones con texto que llenaban la pantalla del móvil | En el móvil, **solo iconos** con bocadillo al mantener pulsado; el texto, en PC |
| Barra de filtros que ocupaba 3 líneas en el móvil | Cada barra cabe en **una línea** en el móvil: orden solo con icono (↕) y acciones juntas en la misma fila |
| Botones de Configuración que no cabían en el móvil | Probar **cada pantalla a 360 px** antes de entregar: nada se corta ni obliga a hacer scroll horizontal |
| Al hacer scroll en el menú lateral se movía la lista de detrás | Menús y paneles superpuestos **bloquean el scroll** del fondo |
| El contenido (un correo, un documento) no se podía ampliar en el móvil | El contenido de lectura permite **zoom** (pellizcar y botones A−/A+) |
| Menú lateral estrecho y sin poder ordenar los elementos | Las listas del usuario que importan (cuentas, carpetas) se pueden **ordenar** (arrastrando en PC y con flechas en el móvil) |
| Opciones de seguridad sin ajuste (las imágenes siempre bloqueadas) | Lo que se bloquea por seguridad lleva un **ajuste para cambiarlo**, con una línea que explica el riesgo |

**Rendimiento y conexiones**
| Error | Regla para no repetirlo |
|---|---|
| Abrir un elemento tardaba mucho porque esperaba en la misma cola que la sincronización | Lo que el usuario pide **no espera detrás de tareas de fondo**: canal o cola propia para lo interactivo, comprobación de conexiones muertas y caché de lo recién abierto |
| Una conexión fallida quedaba abierta | Toda conexión a un servidor externo **se cierra al fallar**, con tiempo máximo por operación |
| La app reintentaba contraseñas incorrectas y el fail2ban del VPS bloqueó la IP del contenedor (se cayeron todos los buzones) | **Nunca reintentar una contraseña rechazada** en bucle (pausa mínima de 10 min). La red Docker del proyecto, en la lista blanca de fail2ban si la app se conecta a servicios del propio VPS |
| Se podía añadir dos veces la misma cuenta | Impedir **duplicados** en el backend (no solo en la pantalla) |

**Textos y mensajes**
| Error | Regla para no repetirlo |
|---|---|
| Un error hablaba de Gmail cuando el servidor era otro | Los mensajes de error dicen **lo que pasa de verdad** en ese caso, sin suponer el proveedor |
| Textos que mencionaban a la competencia | **Nunca nombrar a la competencia** en la app, la landing ni los anuncios |
| Creativos o banners que no se parecían a la app real | Las imágenes de anuncios y landing muestran **la app tal como es** (capturas de la demo) |

**Apps (Windows y Android)**
| Error | Regla para no repetirlo |
|---|---|
| Opción «Cambiar servidor» que no hacía falta y confundía | Las apps llevan el **servidor fijo** del producto; nada de opciones técnicas para el usuario |
| «Recargar» en Windows no cogía la versión nueva | Recargar **vacía la caché**; si no hay conexión, pantalla «Reintentar» |
| Los avisos de Android no funcionaban en Android 14+ por falta de un permiso (`ACCESS_NETWORK_STATE`) | Revisar los **permisos que exige cada versión nueva** de Android antes de publicar una APK |
| El icono tenía un punto rojo que parecía una notificación | Los iconos **no imitan avisos** (puntos, números). Cambiar el icono en **todas** las versiones a la vez (Android, Windows, web) |
| Seguía saliendo el icono viejo: la carpeta local de descargas tenía el instalador antiguo, y Windows guarda caché de iconos | Al sacar versión, **actualizar todas las copias** (VPS, Release de GitHub y carpeta local `descargas`) y refrescar la caché de iconos (`ie4uinit.exe -show`) |
| La landing y la página de descargas mostraban la versión anterior | En cada versión nueva, actualizar el **número de versión** en la landing y en descargas en el mismo commit |
| Se podía perder la firma de la APK | La clave de firma (`.keystore`) **fuera de Git** y con copia en el PC de Fran: sin ella no se puede actualizar la app |

**Legal y medición**
| Error | Regla para no repetirlo |
|---|---|
| Píxel de Meta pedido sin aviso de cookies ni verificación de dominio | El píxel se carga **solo tras aceptar** las cookies, y la metaetiqueta de verificación va en el `<head>` estático de la home (3.10 y 3.11) |
| Faltaban aviso legal, privacidad y cookies | Las tres legales **desde la primera publicación**, con el titular que diga Fran y **sin domicilio** si no lo quiere publicar. Pie con «Desarrollado por Framarketing» enlazado a su web |

---

# Anexo · Pendientes detectados por proyecto (revisiones del 9/12/2026)

> Lista de lo que le faltaba a cada proyecto en esa fecha. Cada proyecto mira **solo su apartado**, comprueba antes si ya está hecho y lo marca al completarlo. Nada de esta lista quita funciones.
> La revisión se hizo leyendo el código desde fuera: si al comprobarlo algo **ya existe en parte**, se **completa** lo que falte, no se crea de cero; y si algo de la lista no es cierto, se corrige aquí.

## Togalia · seguridad ALTA · soporte con permiso: SÍ

> Revisado contra el código real de Togalia el 9/12/2026. «Solo lo que tenga asignado» (1.1) ya está hecho.

**Faltan (confirmado)**
1. CLAUDE.md: la línea `@docs/REQUISITOS-SAAS.md` (la copia la pone el script) y la ficha «Tipo: SaaS · Nivel de seguridad: ALTA · Soporte con permiso: SÍ». ✅ 12/12/2026: hecho. Desde el 2/1/2027 se llama `AGENTS.md`.
2. Sugerencias (1.7): no existen. Botón «Sugerir una mejora» en la cabecera para todos los roles, bandeja en Plataforma con estados y respuesta, y «Mis sugerencias». Las capturas se guardan cifradas como los demás documentos.
3. Menú Plataforma (1.2): mismo orden que el estándar: Resumen, Despachos (con Solicitudes = los Contactos actuales), Cobros, Sugerencias, Comunicados, Actividad, Salud. BOE, Uso IA y lo demás van después.
   - **Resumen**: añadir las sugerencias nuevas y las alertas de salud (hoy no las muestra).
   - **Solicitudes (1.15)**: Contactos guarda la petición y avisa por email, pero faltan los botones **«Crear despacho»** y **«Crear demo»** con los datos de la solicitud ya rellenos.
4. Ficha del despacho con pestañas (1.2): hoy es una sola página. Pestañas Datos · Plan y cobros · Usuarios · Actividad · Soporte.
5. Menú del despacho (1.2): añadir **Mensajes**, **Suscripción** y **Actividad** como entradas propias. Hoy Suscripción y Actividad están dentro de Ajustes: se añaden las entradas sin quitar lo que hay en Ajustes.
6. Tablas del superadmin (1.8): Despachos y Cobros no tienen selección múltiple ni acciones en bloque. Usar el mismo componente que en el panel del despacho.
7. Entrar como desde el administrador del despacho (1.12): ver la app como un miembro de su equipo o un cliente, en solo lectura y con registro. Si por el secreto profesional no conviene, dímelo y lo dejamos fuera.
8. Mensajes internos del equipo (1.6): no existen. Solo está el chat con el cliente dentro de cada expediente, que se mantiene. ✅ 29/12/2026: hecho. Menú «Mensajes» con conversaciones de dos y de grupo, adjuntos y la de soporte de cada usuario con el superadmin (Plataforma › Mensajes); campana y email a los 15 minutos sin contenido; API v1 y webhook `mensaje_interno.nuevo`.
9. Marca del despacho (1.14): logo y colores propios. No existe.
10. Medición (sección 3): el ID de Analytics está escrito a mano en `landing/assets/cookies.js` (`G-VW3NWFDY5Y`). Como la landing es HTML estático, pasarlo a `/js/config.js` generado al desplegar desde el `.env`. Faltan también el Píxel de Meta (con consentimiento) y el webhook firmado del formulario de contacto hacia n8n. ✅ 14/12/2026: hecho todo. Analytics y píxel de Meta (1530615101522475, con consentimiento, eventos `PageView` y `Lead`) salen del `.env` en `assets/config.js`, generado al arrancar el contenedor web; las verificaciones de Meta y de Google, también del `.env`; y el formulario de contacto manda el webhook firmado a n8n (flujo «Leads Web Togalia»: guarda el lead y crea la oportunidad en Odoo Romatel sin duplicar), en segundo plano y con reintentos.
11. GitHub Actions (1.20): las pruebas existen. Falta que se pasen solas en cada push.
12. Baja (1.16): «Eliminar mi cuenta» no existe. Para cancelar solo está el portal de Stripe: añadir el botón «Cancelar suscripción» que funcione con el sistema de cuotas (activa hasta fin del periodo pagado y después solo lectura).
13. Cobros (1.4): falta el enlace firmado «Pagar ahora» en los emails, para pagar sin entrar, y el precio de lanzamiento con fecha de fin.
14. Alta (1.15): falta el email de bienvenida (hoy solo llega «elige tu contraseña») y la aceptación de condiciones con fecha y versión.
15. Salud y copias (1.9 y 4.1): añadir el estado de copias leyendo `/estado-copias/tg_postgres.json` (montar `/var/lib/estado-copias` en solo lectura).
16. Documentación (sección 5): faltan `docs/plan.md` y `docs/mapa.md`. El README y `docs/SEGURIDAD.md` ya están.

**Existen en parte (completar, no crear de cero)**
17. Comunicados (1.6): ya existen como «Avisos para los despachos» (a todos o por plan, salen en «BOE y leyes» y, si son importantes, como franja arriba). Falta: enviar a **un solo despacho**, que salgan en la **campana** y que lleguen **por email**.
18. Modo claro y oscuro (2.1): la app ya sigue el modo del sistema y el menú lateral ya es siempre oscuro. Falta: la **cabecera** siempre oscura también en modo claro, el **botón** para cambiar de modo y la opción en **Mi perfil**.
---

## Rutinova · seguridad MEDIA · soporte con permiso: NO · tiene clientes reales

> Revisado contra el código real de Rutinova el 9/12/2026. Ya están bien: sugerencias con bandeja y estados, «Mis sugerencias», salud con semáforo, actividad, tablas con selección y papelera, cobros por cuotas con «Pagar ahora» firmado, push, mensajes, marca y mapa del proyecto.

**Faltan**
1. AGENTS.md: ficha «Tipo: SaaS · Nivel de seguridad: MEDIA · Soporte con permiso: NO» y la línea `@docs/REQUISITOS-SAAS.md`. La copia de `docs/` la mantiene el script de sincronización (no se edita a mano).
2. Documentación (sección 5): falta `docs/plan.md`. El mapa (`docs/mapa.md`) ya está.
3. Ficha del gimnasio con pestañas (1.2): Datos · Plan y cobros · Usuarios · Actividad · Soporte.
4. Mi perfil (1.3 y 1.5): añadir «Mis sesiones» (ver y cerrar sesiones abiertas) y preferencias de avisos (qué quiere recibir por email y por push).
5. Salud (1.9): faltan las **versiones** y las **alertas por email** cuando una tarea programada se para o la copia no se hace.
6. Impagos (1.4): falta pasar a **solo lectura al acabar la prueba sin elegir plan**.
7. Cobros (1.4): «Avisar por email» se puede hacer cuota a cuota, pero **no en bloque** desde la tabla de cobros.
8. Baja (1.16): falta el botón **«Cancelar suscripción»** en Mi suscripción (activa hasta fin del periodo pagado y después solo lectura).
9. Solicitudes (1.15): el formulario de la landing va a n8n, pero no hay bandeja en el superadmin. Añadir «Solicitudes» con «Crear gimnasio» y «Crear demo» con un clic.
10. Alta (1.15): aceptación de condiciones y privacidad guardando fecha y versión.
11. Integraciones (1.17): la API v1 es solo para la app del móvil. Añadir claves de API para el gimnasio (n8n), webhooks salientes firmados, OpenAPI y `docs/API.md`, siguiendo el modelo de Togalia. Las **claves nuevas** responden `402` en solo lectura; la API de la app del móvil puede seguir con su `423`.
12. Medición (sección 3): el ID de Analytics está escrito a mano en `app.blade.php` y debe ir al `.env` (`GA_ID`). Falta el Píxel de Meta (`META_PIXEL_ID`, con el mismo banner de cookies). El webhook del formulario de contacto debe ir firmado con HMAC (`CONTACT_WEBHOOK_SECRETO`).
13. Tablas (1.8): añadir «Duplicar» a las acciones en bloque donde tenga sentido (rutinas, dietas).

**Existen en parte (completar, no crear de cero)**
14. Menú Plataforma (1.2): **Comunicados ya existe, dentro de Avisos**. Sacarlo como entrada propia y dejar el menú en el orden estándar: Resumen, Gimnasios, Cobros, Sugerencias, Comunicados, Actividad, Salud.
15. Cabecera (1.2): Avisos, Sugerir una mejora, Instalar app y Mi perfil están en el **menú lateral**. Ponerlos en la cabecera, como en los demás SaaS. Antes de quitarlos del lateral, preguntar.
16. Sugerencias (1.7): la bandeja filtra por estado, pero **no por tipo** (mejora, error, idea).
17. Modo claro y oscuro (2.1): la app ya tiene el cambio de modo. Ajustarlo para que la cabecera y el menú lateral se queden siempre oscuros y solo cambie la zona central. Comprobar que la landing también tiene el botón.
18. Entrar como (1.12): NO se avisa al gimnasio (el aviso solo existe en Togalia). Comprobar que el banner «Estás viendo como… · Salir» me sale a mí en todas las pantallas, que queda en Actividad y que durante la impersonación no se puede cambiar contraseña, email ni datos de acceso.
19. Copias (4.1): funciona con `app:copia-hecha`. Opcional: leer también `/estado-copias/rutinova-postgres.json`, como las demás apps.

**Por comprobar**
20. App (1.18): que dentro de la app de Google Play no se pueda pagar con Stripe (se paga desde la web).
---

## Mesira · seguridad MEDIA · soporte con permiso: NO

1. Menú Plataforma (1.2): Superadmin.tsx es una sola pantalla. Divídela en Resumen, Restaurantes, Cobros, Sugerencias, Comunicados, Actividad y Salud, con una ficha por restaurante (Datos · Plan y cobros · Usuarios · Actividad · Soporte).
2. Salud (1.9): hoy solo existe `GET /api/salud`. Falta la pantalla con semáforo, BD, errores, tareas programadas (cuotas, avisos), copias, email, Stripe y disco, más las alertas por email.
3. Actividad (1.13): no existe. Registrar accesos, entrar como, cobros, altas, bajas, borrados y cambios de permisos. El superadmin ve todo y el dueño lo de su restaurante.
4. Sugerencias (1.7): no existe. Botón en la cabecera del panel, de la sala y de la pantalla de cocina, bandeja con estados y «Mis sugerencias».
5. Avisos (1.5): campana en el panel con cuotas, impagos, sugerencias y entrar como, más email y push (PWA), con preferencias por usuario.
6. Mensajes y comunicados (1.6): comunicados del superadmin a los restaurantes. Mensajes internos entre dueño y personal (valorar si aportan en hostelería y dímelo).
7. Entrar como (1.12): NO se avisa al dueño (el aviso solo existe en Togalia). Banner «Estás viendo como… · Salir» visible para mí en todas las pantallas, registro en Actividad, solo lectura por defecto y bloqueo de cambiar contraseña o datos de acceso. Que el dueño también pueda entrar como un camarero para ver lo que ve.
8. Acceso (1.3): «He olvidado mi contraseña» por enlace para dueños y superadmin, y «Mis sesiones» en Mi perfil.
9. Tablas (1.8): ninguna tabla tiene selección múltiple, acciones en bloque, exportar a Excel o PDF, archivados ni papelera. Hazlo con un componente común y úsalo en carta, personal, mesas, cobros y restaurantes.
10. Medición (sección 3): Analytics con consentimiento ya está. ✅ 14/12/2026: Píxel de Meta (2351602992081549) con consentimiento, botón «Configurar» y eventos `PageView` y `Lead`. Falta el webhook firmado de los formularios de la web pública hacia n8n.
11. Pruebas (1.20): no hay ninguna prueba automática. Empezar por aislamiento entre restaurantes, login, permisos por rol, webhook de Stripe e impagos, y añadir GitHub Actions.
12. Solicitudes y alta (1.15): la landing no tiene formulario. Añadir «Solicitar prueba gratuita» (con webhook a n8n), bandeja «Solicitudes», email de bienvenida y aceptación de condiciones.
13. Baja (1.16): cancelar la suscripción, exportar los datos, papelera y borrado definitivo del restaurante.
14. Integraciones (1.17): claves de API y webhooks salientes (por ejemplo, «pedido nuevo» o «mesa cerrada» hacia n8n), siguiendo el modelo de Togalia.
15. Cobros (1.4): «Pagar ahora» de los emails como enlace firmado sin entrar, y precio de lanzamiento con fecha de fin.
16. App (1.18): la sala ya se puede instalar como app (botón «Instalar app»). El **panel no**, porque no tiene `manifest`: añadírselo, con su botón.
17. Modo claro y oscuro (2.1): no existe en ninguna parte (landing, panel, sala, cocina, carta). Cabecera y menú lateral siempre oscuros, botón que cambia la zona central (por defecto el del sistema) y opción en Mi perfil.
18. Salud y copias (1.9 y 4.1): en la pantalla de Salud, el estado de copias leyendo `/estado-copias/mesira-db.json` (montar `/var/lib/estado-copias` en solo lectura).
19. AGENTS.md: la línea `@docs/REQUISITOS-SAAS.md` (la copia la pone el script) y la ficha «Tipo: SaaS · Nivel de seguridad: MEDIA · Soporte con permiso: NO».
20. Medición (sección 3): el ID de Tag Manager está escrito a mano en `apps/web/publico/analitica.js` (`GTM-5XG8RW8Q`). Como la web es estática, pasarlo a `/js/config.js` generado al desplegar desde el `.env`. ✅ 14/12/2026: hecho (`GTM_ID`, `META_PIXEL_ID` y `META_VERIFICACION_DOMINIO` en el `.env`; `docker/nginx/generar-config.sh` crea `config.js` y la etiqueta de Meta al arrancar).
21. Menú del restaurante (1.2): Mensajes y Actividad como entradas propias cuando existan (puntos 3 y 6). Suscripción ya tiene su pantalla.
22. Cobros · webhook de Stripe (1.4): no existe. Hoy el pago se confirma al volver de Stripe; si el dueño cierra el navegador tras pagar, la cuota no se marca. Añadir `/api/stripe/webhook` con firma comprobada e idempotente (y su prueba en 1.20).
23. Cobros · recibos (1.4): falta el recibo PDF de cada cuota pagada, descargable en Suscripción.
24. Avisos de cobro al dueño (1.4 y 1.5): el email diario de cobros solo llega a info@mesira.es. Al dueño no le llega nada: cuota generada, recordatorios a 7 y 3 días, vencida y pago recibido (con el «Pagar ahora» del punto 15).
25. Impago (1.4): hoy se bloquea el panel entero del dueño (el TPV y la sala siguen funcionando). El estándar dice «solo lectura». Decidir antes de cambiarlo: mantener el bloqueo o pasar a solo lectura con banner «Cuota pendiente · Pagar ahora».
26. Watchtower (4): las etiquetas están al revés. `mesira-db` tiene `watchtower.enable: 'true'` y la API y la web `'false'`. La base de datos debe ir en `'false'`.
27. Comandos estándar (4): el de la demo se llama `demo` (`pnpm --filter @mesira/db demo`); añadir el alias `crear-demo`. Falta `generar-secretos`. `.env.example` ya existe en `docker/`.
28. Sesiones (1.10): el JWT está bien firmado y se compara con la BD en cada petición, así que no se puede falsificar. Pero el panel lo guarda en `localStorage` (también la sesión del superadmin al «Entrar como»). Pasarlo a una cookie `HttpOnly`, `Secure` y `SameSite`, como Togalia, y añadir la prueba de token manipulado.
---

## Todos los proyectos · Píxel y dominio verificado en Meta (añadido el 14/12/2026)

> Revisar en cada proyecto (sección 3.10). Optalia ya está hecho y sirve de modelo (`META_VERIFICACION_DOMINIO` en el `.env` y la etiqueta en `views/parciales/cabecera.ejs`).

| Proyecto | Dominio | Píxel con su nombre | Dominio verificado |
|---|---|---|---|
| Optalia | optalia.es | ✅ «optalia web» | ⏳ etiqueta publicada el 14/12/2026; falta pulsar «Verificar dominio» |
| Togalia | togalia.es | ✅ Píxel 1530615101522475 puesto, llega el `PageView` (comprobar que se llama «togalia web») | ⏳ etiqueta publicada el 14/12/2026; falta pulsar «Verificar dominio» |
| Rutinova | rutinova.es | Comprobar | Falta |
| Mesira | mesira.es | ✅ Píxel 2351602992081549 puesto (comprobar que se llama «mesira web») | ⏳ etiqueta publicada el 14/12/2026; falta pulsar «Verificar dominio» |
| Framarketing | framarketing.es | ✅ «framarketing pixel web» | Falta |
| ROMATEL | romatel.es | ✅ «Romatel pixel web» | Falta |

- En Meta hay conjuntos de datos sin nombre («0», «1», «2»): averiguar de qué proyecto es cada uno y renombrarlos, o borrarlos si no se usan.

---

## Todos los proyectos · ramas con nombre de IA (añadido el 2/1/2027)

- ✅ 2/1/2027 **juvemail**: el PR #1 ya estaba fusionado. Sus ramas `claudia/…` fusionadas se han borrado y la que tenía trabajo sin fusionar se llama ahora `mejora/aviso-hotmail-microsoft` (pendiente de revisar). **Falta**: las variables de una letra (`d`, `h`, `m`) de `backend/src/mail/mail.service.ts`, que ya están en `main`: renombrarlas (`fecha`, `cabeceras`, `mensaje`).
- ✅ 2/1/2027: no queda ninguna rama `claude/…` ni `claudia/…` en los repos de la lista.
- ✅ 2/1/2027: `CLAUDE.md` → `AGENTS.md` y mapa en `docs/mapa.md` en los seis repos. En Togalia se deja `.claude/settings.json`, que impide el «Co-Authored-By» en los commits.
- ✅ 2/1/2027: **historial limpio** en los seis repos: sin «Co-Authored-By: Claude», «Claude-Session» ni autores «Claude», y títulos con `AGENTS.md`. Mismo contenido y mismas fechas; los commits que estaban firmados se han vuelto a firmar. Las copias del VPS se han puesto al día. Copia de cómo estaba antes en `C:\Proyectos\_copias-historial\` (se restaura con `git clone <archivo>.bundle`). La página del PR #1 de juvemail sigue mostrando el nombre antiguo de la rama: GitHub no deja cambiarlo.

---

## VPS (srv1) · scripts de copias

1. ✅ Hecho el 9/12/2026: `backup_docker.sh` escribe `/var/lib/estado-copias/<contenedor>.json` tras cada volcado (4.1). El aviso de Rutinova se mantiene. Original guardado en `/root/backup_docker.sh.bak-2026-12-09`.
2. ✅ Hecho el 9/12/2026: **`optalia-app`** añadida a `IMAGENES`.
3. Revisión del 9/12/2026: todos los SaaS (Togalia, Mesira, Rutinova, Optalia, Mizancada) tienen copia de su BD, sus volúmenes y su carpeta de `/opt`. Faltaba solo la imagen de Optalia.
4. ✅ 9/12/2026: **ClamAV común** del VPS en `/opt/clam-antivirus` (contenedor `clam-antivirus`, una sola carga de firmas para todos). Cada proyecto entra por **su propia red** (`clam-optalia`, `clam-togalia`…), así el antivirus es compartido pero los proyectos no se ven entre sí. Un proyecto nuevo: añadir su red `clam-<proyecto>` en ese compose y declararla externa en el suyo. Ya no existe `tg_clamav`.

---

## Optalia y cualquier SaaS nuevo

Seguir «Cómo aplicar este documento» (al principio). Optalia: seguridad ALTA, soporte con permiso: NO.

Optalia, ya hecho:
- ✅ 9/12/2026: Salud lee `/estado-copias/optalia-db.json` (copias en verde).
- ✅ 12/12/2026: `CLAUDE.md` con la ficha (SaaS · ALTA · soporte con permiso NO) y la línea `@docs/REQUISITOS-SAAS.md`. Desde el 2/1/2027 se llama `AGENTS.md`.
- ✅ 12/12/2026: Clientes del superadmin con «+ Nuevo cliente» y acciones con varios a la vez.
- ✅ 12/12/2026: auditoría completa de la sección 1 y todo lo que faltaba:
  - Tablas (1.8) con el componente común en Clientes, Cobros, Solicitudes (con «+ Nueva solicitud» y crear varios clientes a la vez), Sugerencias, Comunicados (con «Usar como plantilla»), Equipo, Claves de API y Webhooks: selección múltiple, acciones en bloque, archivar, papelera con restaurar y borrado definitivo, «Deshacer», exportar y fichas.
  - Actividad (1.13) con filtros por quién, tipo, cliente y fechas, y exportar.
  - Sugerencias (1.7) con captura opcional cifrada y límite de 5 por hora.
  - IA (1.14) desactivada por defecto en los clientes nuevos; la activa el administrador en Ajustes y queda registrado.
  - Primeros pasos (1.15) con «Cargar / Borrar datos de ejemplo».
  - Subidas (1.19) con arrastrar y soltar.
  - Linter (ESLint) en GitHub Actions, alias `crear-demo` y `generar-secretos`, y `cap_drop: ALL` en producción.

Optalia, pendiente:
- Stripe: claves (primero `sk_test_`) y webhook en el panel de Stripe (lo aporta Fran).
- Auditoría de seguridad por un agente distinto antes de lanzar (1.10, seguridad ALTA).
- Medición (sección 3): ID de Analytics y webhook de n8n; verificar Search Console y enviar el sitemap.
- ✅ 14/12/2026: Píxel de Meta «optalia web» puesto (llega el `PageView`) y metaetiqueta de verificación del dominio publicada. Falta pulsar «Verificar dominio» en Meta.
- ✅ 14/12/2026: titular ROMATEL GLOBAL SL (NIF B26573931) en las legales, sin domicilio por decisión de Fran; los datos vacíos ya no salen.
- WhatsApp y teléfono en `config/sitio.json` (mientras estén vacíos, no se muestran). Textos legales revisados antes de clientes reales.
