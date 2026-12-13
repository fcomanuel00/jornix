-- Jornix: esquema inicial multiempresa (PostgreSQL 14+)
-- El aislamiento entre empresas lo aplica la API: toda consulta filtra por empresa_id de la sesión.

create extension if not exists pgcrypto;

create table empresas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(nombre) between 2 and 120),
  cif text,
  horas_diarias numeric(4,2) not null default 8 check (horas_diarias between 0 and 24),
  dias_vacaciones int not null default 22 check (dias_vacaciones between 0 and 60),
  creado_en timestamptz not null default now()
);

create table usuarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  email text not null,
  hash_contrasena text not null,
  nombre_completo text not null default '',
  dni text,
  rol text not null default 'empleado' check (rol in ('admin','empleado')),
  activo boolean not null default true,
  version_token int not null default 0,       -- invalida sesiones al cambiar contraseña, rol o desactivar
  creado_en timestamptz not null default now()
);
create unique index usuarios_email_unico on usuarios (lower(email));
create index on usuarios(empresa_id);

create table invitaciones (
  codigo text primary key,
  empresa_id uuid not null references empresas(id) on delete cascade,
  rol text not null default 'empleado' check (rol in ('admin','empleado')),
  creado_por uuid references usuarios(id) on delete set null,
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null default now() + interval '14 days',
  usado_por uuid references usuarios(id) on delete set null,
  usado_en timestamptz
);
create index on invitaciones(empresa_id);

-- Jornada: una fila por jornada (inicio → fin) y sus pausas
create table jornadas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  inicio timestamptz not null,
  fin timestamptz,
  nota text,
  origen text not null default 'app' check (origen in ('app','sin_conexion','manual')),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (fin is null or fin >= inicio)
);
create index on jornadas(empresa_id, inicio);
create index on jornadas(usuario_id, inicio);
-- Solo una jornada abierta por persona
create unique index jornadas_una_abierta on jornadas(usuario_id) where fin is null;

create table pausas (
  id uuid primary key default gen_random_uuid(),
  jornada_id uuid not null references jornadas(id) on delete cascade,
  empresa_id uuid not null references empresas(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  inicio timestamptz not null,
  fin timestamptz,
  check (fin is null or fin >= inicio)
);
create index on pausas(jornada_id);
create unique index pausas_una_abierta on pausas(jornada_id) where fin is null;

-- Auditoría del registro de jornada (art. 34.9 ET: conservar 4 años)
create table auditoria_jornada (
  id bigint generated always as identity primary key,
  empresa_id uuid not null,
  tabla text not null,
  fila_id uuid not null,
  accion text not null,
  cambiado_por uuid,
  cambiado_en timestamptz not null default now(),
  datos_antes jsonb,
  datos_despues jsonb
);
create index on auditoria_jornada(empresa_id, cambiado_en);

create table ausencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  tipo text not null default 'vacaciones' check (tipo in ('vacaciones','asuntos','baja','permiso','festivo')),
  fecha_desde date not null,
  fecha_hasta date not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','aprobada','rechazada')),
  nota text,
  revisado_por uuid references usuarios(id) on delete set null,
  revisado_en timestamptz,
  creado_en timestamptz not null default now(),
  check (fecha_hasta >= fecha_desde)
);
create index on ausencias(empresa_id, fecha_desde);
create index on ausencias(usuario_id);

-- Archivos guardados en la propia base de datos (máx. 10 MB): basta PostgreSQL para alojarlo
create table archivos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nombre_archivo text not null,
  tipo_mime text not null,
  tamano int not null check (tamano <= 10485760),
  contenido bytea not null,
  creado_en timestamptz not null default now()
);
create index on archivos(empresa_id);

create table nominas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  periodo date not null,               -- primer día del mes
  bruto numeric(10,2),
  neto numeric(10,2),
  archivo_id uuid not null references archivos(id) on delete restrict,
  subido_por uuid references usuarios(id) on delete set null,
  creado_en timestamptz not null default now(),
  visto_en timestamptz
);
create index on nominas(empresa_id, periodo);
create index on nominas(usuario_id);

create table documentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  usuario_id uuid references usuarios(id) on delete cascade, -- null = para toda la empresa
  titulo text not null,
  categoria text not null default 'Otros',
  fecha_documento date,
  archivo_id uuid not null references archivos(id) on delete restrict,
  subido_por uuid references usuarios(id) on delete set null,
  creado_en timestamptz not null default now()
);
create index on documentos(empresa_id);

-- ───────── Disparadores ─────────
create function marcar_actualizado() returns trigger language plpgsql as $$
begin new.actualizado_en := now(); return new; end $$;
create trigger jornadas_actualizado before update on jornadas for each row execute function marcar_actualizado();

-- La API fija app.usuario_id en cada transacción para saber quién hizo el cambio
create function auditar_jornada() returns trigger language plpgsql as $$
begin
  insert into auditoria_jornada(empresa_id, tabla, fila_id, accion, cambiado_por, datos_antes, datos_despues)
  values (coalesce(new.empresa_id, old.empresa_id), tg_table_name, coalesce(new.id, old.id), tg_op,
          nullif(current_setting('app.usuario_id', true), '')::uuid,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
create trigger jornadas_auditoria after insert or update or delete on jornadas for each row execute function auditar_jornada();
create trigger pausas_auditoria after insert or update or delete on pausas for each row execute function auditar_jornada();

-- ───────── Fichaje atómico con la hora del servidor ─────────
-- p_momento solo se usa para fichajes hechos sin conexión (máx. 72 h atrás, nunca en el futuro).
create function fichar(p_usuario uuid, p_accion text, p_momento timestamptz default null)
returns uuid language plpgsql as $$
declare
  v_empresa uuid;
  v_momento timestamptz := now();
  v_origen text := 'app';
  v_jornada jornadas;
  v_pausa pausas;
begin
  select empresa_id into v_empresa from usuarios where id = p_usuario and activo;
  if v_empresa is null then raise exception 'Usuario desactivado' using errcode = 'P0001'; end if;
  if p_momento is not null and abs(extract(epoch from (now() - p_momento))) > 60 then
    if p_momento > now() + interval '1 minute' or p_momento < now() - interval '72 hours' then
      raise exception 'Hora de fichaje fuera de rango' using errcode = 'P0001';
    end if;
    v_momento := p_momento; v_origen := 'sin_conexion';
  end if;

  select * into v_jornada from jornadas where usuario_id = p_usuario and fin is null for update;
  if v_jornada.id is not null then
    select * into v_pausa from pausas where jornada_id = v_jornada.id and fin is null for update;
  end if;

  if p_accion = 'inicio' then
    if v_jornada.id is not null then raise exception 'Ya tienes una jornada iniciada' using errcode = 'P0001'; end if;
    insert into jornadas(empresa_id, usuario_id, inicio, origen) values (v_empresa, p_usuario, v_momento, v_origen) returning * into v_jornada;
  elsif p_accion = 'pausa' then
    if v_jornada.id is null then raise exception 'No hay jornada iniciada' using errcode = 'P0001'; end if;
    if v_pausa.id is not null then raise exception 'Ya estás en pausa' using errcode = 'P0001'; end if;
    insert into pausas(jornada_id, empresa_id, usuario_id, inicio) values (v_jornada.id, v_empresa, p_usuario, greatest(v_momento, v_jornada.inicio));
  elsif p_accion = 'reanudar' then
    if v_pausa.id is null then raise exception 'No estás en pausa' using errcode = 'P0001'; end if;
    update pausas set fin = greatest(v_momento, v_pausa.inicio) where id = v_pausa.id;
  elsif p_accion = 'fin' then
    if v_jornada.id is null then raise exception 'No hay jornada iniciada' using errcode = 'P0001'; end if;
    if v_pausa.id is not null then update pausas set fin = greatest(v_momento, v_pausa.inicio) where id = v_pausa.id; end if;
    update jornadas set fin = greatest(v_momento, v_jornada.inicio) where id = v_jornada.id;
  else
    raise exception 'Acción no válida' using errcode = 'P0001';
  end if;
  return v_jornada.id;
end $$;
