# Demo de Jornix en Vercel

Proyecto de Vercel con **directorio raíz `demo-vercel`**. Publica la web (`public/`) y la API NestJS como una función (`api/index.js`).

Variables de entorno (en Vercel, nunca en el repo):

| Variable | Valor |
|---|---|
| `DATABASE_URL` | Cadena del *Transaction pooler* de Supabase (puerto 6543) |
| `DATABASE_SSL` | `true` |
| `JWT_SECRET` | 32 caracteres o más |
| `CLAVES_CIFRADO` | `1:<base64 de 32 bytes>` |
| `COOKIE_SEGURA` | `true` |
| `BD_MAX_CONEXIONES` | `3` |

Las migraciones se aplican solas en el primer arranque. No hay datos precargados: quien prueba crea su propia empresa de ejemplo.
