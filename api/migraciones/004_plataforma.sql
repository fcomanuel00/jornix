-- Plataforma: superadmin, estado y plan de cada cliente, actividad inmutable, avisos y sugerencias.

-- ── Roles: se añade superadmin (pertenece a la empresa "plataforma", sin datos de negocio) ──
alter table usuarios drop constraint usuarios_rol_check;
alter table usuarios add constraint usuarios_rol_check check (rol in ('superadmin', 'admin', 'empleado'));

alter table empresas add column es_plataforma boolean not null default false;
create unique index empresas_una_plataforma on empresas (es_plataforma) where es_plataforma;

-- ── Estado, plan y papelera de cada cliente ──
alter table empresas add column estado text not null default 'prueba' check (estado in ('prueba', 'activa', 'suspendida'));
alter table empresas add column plan text not null default 'basico';
alter table empresas add column prueba_hasta date;
alter table empresas add column solo_lectura boolean not null default false;   -- impago: consulta sí, modificar no
alter table empresas add column archivada_en timestamptz;
alter table empresas add column borrada_en timestamptz;                        -- papelera
alter table empresas add column condiciones_aceptadas_en timestamptz;
alter table empresas add column condiciones_version text;
alter table empresas add column notas_internas text;
update empresas set prueba_hasta = (creado_en + interval '14 days')::date where prueba_hasta is null;

-- ── Sesiones: entrar como (soporte) ──
alter table sesiones add column suplantador_id uuid references usuarios(id) on delete cascade;
alter table sesiones add column solo_lectura boolean not null default false;

-- ── Actividad: registro de solo inserción (no se puede editar ni borrar) ──
create table actividad (
  id bigserial primary key,
  creado_en timestamptz not null default now(),
  empresa_id uuid,                -- sin clave foránea: el registro sobrevive al borrado del cliente
  usuario_id uuid,
  suplantador_id uuid,            -- quién estaba dentro de la cuenta, si se entró como otro usuario
  tipo text not null,
  detalle jsonb not null default '{}',
  ip text
);
create index actividad_empresa on actividad (empresa_id, creado_en desc);
create index actividad_tipo on actividad (tipo, creado_en desc);

create function bloquear_cambios_actividad() returns trigger language plpgsql as $$
begin
  raise exception 'La actividad es de solo inserción: no se puede editar ni borrar';
end $$;
create trigger actividad_inmutable before update or delete on actividad for each row execute function bloquear_cambios_actividad();
create trigger actividad_sin_vaciar before truncate on actividad for each statement execute function bloquear_cambios_actividad();

-- ── Avisos (la campana) ──
create table avisos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references usuarios(id) on delete cascade,
  tipo text not null,
  titulo text not null,
  texto text not null default '',
  enlace text,                    -- vista de la app a la que lleva, p. ej. "ausencias"
  creado_en timestamptz not null default now(),
  leido_en timestamptz
);
create index avisos_usuario on avisos (usuario_id, creado_en desc);

-- ── Sugerencias de mejora ──
create table sugerencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  tipo text not null check (tipo in ('mejora', 'error', 'idea')),
  titulo text not null check (length(titulo) between 3 and 120),
  descripcion text not null check (length(descripcion) <= 4000),
  pantalla text,
  estado text not null default 'nueva' check (estado in ('nueva', 'en_estudio', 'planificada', 'hecha', 'descartada')),
  respuesta text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index sugerencias_empresa on sugerencias (empresa_id, creado_en desc);
create index sugerencias_estado on sugerencias (estado, creado_en desc);
create trigger sugerencias_actualizado before update on sugerencias for each row execute function marcar_actualizado();

-- ── Aceptación de condiciones y privacidad por usuario (fecha y versión) ──
alter table usuarios add column condiciones_aceptadas_en timestamptz;
alter table usuarios add column condiciones_version text;
