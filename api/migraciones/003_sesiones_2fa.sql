-- Sesiones en base de datos (revocables al instante), autenticador TOTP,
-- dispositivos de confianza, recuperación de contraseña e invitaciones de 72 h.

alter table usuarios add column debe_cambiar_contrasena boolean not null default false;
alter table usuarios add column totp_activo boolean not null default false;
alter table usuarios add column totp_secreto text; -- cifrado con AES-256-GCM (ver cifrado.service.ts)
alter table usuarios add column totp_ultimo_paso bigint; -- evita reutilizar un código ya usado

-- Ya no se usa el token JWT con versión: cada sesión es una fila que se puede revocar
alter table usuarios drop column version_token;

create table sesiones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  token_hash text not null unique,                 -- sha256 del token; el token en claro nunca se guarda
  fase text not null default 'completa' check (fase in ('completa', 'pendiente_2fa', 'configurar_2fa')),
  creada_en timestamptz not null default now(),
  ultimo_uso timestamptz not null default now(),
  caduca_en timestamptz not null,                  -- tope absoluto de la sesión
  ip text,
  agente text,
  revocada_en timestamptz
);
create index sesiones_usuario_activas on sesiones (usuario_id) where revocada_en is null;

create table codigos_recuperacion (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  codigo_hash text not null,
  usado_en timestamptz,
  unique (usuario_id, codigo_hash)
);

create table dispositivos_confianza (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  token_hash text not null unique,
  agente text,
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null
);

create table restablecimientos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  token_hash text not null unique,
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null,
  usado_en timestamptz
);

-- Invitaciones: 72 horas y, opcionalmente, ligadas a un email
alter table invitaciones add column email text;
alter table invitaciones alter column caduca_en set default now() + interval '72 hours';
