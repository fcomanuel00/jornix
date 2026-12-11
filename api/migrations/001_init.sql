-- Jornix: esquema inicial multiempresa (PostgreSQL 14+)
-- El aislamiento entre empresas lo aplica la API: toda consulta filtra por company_id del token.

create extension if not exists pgcrypto;

create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 120),
  cif text,
  daily_hours numeric(4,2) not null default 8 check (daily_hours between 0 and 24),
  vacation_days int not null default 22 check (vacation_days between 0 and 60),
  created_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  email text not null,
  password_hash text not null,
  full_name text not null default '',
  dni text,
  role text not null default 'employee' check (role in ('admin','employee')),
  active boolean not null default true,
  token_version int not null default 0,       -- invalida sesiones al cambiar contraseña o desactivar
  created_at timestamptz not null default now()
);
create unique index users_email_unique on users (lower(email));
create index on users(company_id);

create table invitations (
  code text primary key,
  company_id uuid not null references companies(id) on delete cascade,
  role text not null default 'employee' check (role in ('admin','employee')),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid references users(id) on delete set null,
  used_at timestamptz
);
create index on invitations(company_id);

create table workdays (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  note text,
  source text not null default 'app' check (source in ('app','offline','manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);
create index on workdays(company_id, started_at);
create index on workdays(user_id, started_at);
create unique index workdays_one_open on workdays(user_id) where ended_at is null;

create table pauses (
  id uuid primary key default gen_random_uuid(),
  workday_id uuid not null references workdays(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  check (ended_at is null or ended_at >= started_at)
);
create index on pauses(workday_id);
create unique index pauses_one_open on pauses(workday_id) where ended_at is null;

-- Auditoría del registro de jornada (art. 34.9 ET: conservar 4 años)
create table time_audit (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  table_name text not null,
  row_id uuid not null,
  action text not null,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  old_data jsonb,
  new_data jsonb
);
create index on time_audit(company_id, changed_at);

create table leave_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  type text not null default 'vacaciones' check (type in ('vacaciones','asuntos','baja','permiso','festivo')),
  date_from date not null,
  date_to date not null,
  status text not null default 'pendiente' check (status in ('pendiente','aprobada','rechazada')),
  note text,
  reviewed_by uuid references users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (date_to >= date_from)
);
create index on leave_requests(company_id, date_from);
create index on leave_requests(user_id);

-- Archivos guardados en la propia base de datos (máx. 10 MB). Así basta con PostgreSQL para alojarlo.
create table files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  filename text not null,
  mime text not null,
  size int not null check (size <= 10485760),
  data bytea not null,
  created_at timestamptz not null default now()
);
create index on files(company_id);

create table payslips (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  period date not null,
  gross numeric(10,2),
  net numeric(10,2),
  file_id uuid not null references files(id) on delete restrict,
  uploaded_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  viewed_at timestamptz
);
create index on payslips(company_id, period);
create index on payslips(user_id);

create table documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid references users(id) on delete cascade, -- null = toda la empresa
  title text not null,
  category text not null default 'Otros',
  doc_date date,
  file_id uuid not null references files(id) on delete restrict,
  uploaded_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on documents(company_id);

-- ───────── Triggers ─────────
create function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger workdays_touch before update on workdays for each row execute function touch_updated_at();

-- La API fija app.user_id en cada transacción para saber quién hizo el cambio
create function audit_time() returns trigger language plpgsql as $$
begin
  insert into time_audit(company_id, table_name, row_id, action, changed_by, old_data, new_data)
  values (coalesce(new.company_id, old.company_id), tg_table_name, coalesce(new.id, old.id), tg_op,
          nullif(current_setting('app.user_id', true), '')::uuid,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
create trigger workdays_audit after insert or update or delete on workdays for each row execute function audit_time();
create trigger pauses_audit after insert or update or delete on pauses for each row execute function audit_time();

-- ───────── Fichaje atómico con hora del servidor ─────────
-- p_at solo se usa para fichajes hechos sin conexión (máx. 72 h atrás, nunca en el futuro).
create function clock(p_user uuid, p_action text, p_at timestamptz default null)
returns uuid language plpgsql as $$
declare
  v_company uuid;
  v_at timestamptz := now();
  v_source text := 'app';
  v_day workdays;
  v_pause pauses;
begin
  select company_id into v_company from users where id = p_user and active;
  if v_company is null then raise exception 'Usuario desactivado' using errcode = 'P0001'; end if;
  if p_at is not null and abs(extract(epoch from (now() - p_at))) > 60 then
    if p_at > now() + interval '1 minute' or p_at < now() - interval '72 hours' then
      raise exception 'Hora de fichaje fuera de rango' using errcode = 'P0001';
    end if;
    v_at := p_at; v_source := 'offline';
  end if;

  select * into v_day from workdays where user_id = p_user and ended_at is null for update;
  if v_day.id is not null then
    select * into v_pause from pauses where workday_id = v_day.id and ended_at is null for update;
  end if;

  if p_action = 'start' then
    if v_day.id is not null then raise exception 'Ya tienes una jornada iniciada' using errcode = 'P0001'; end if;
    insert into workdays(company_id, user_id, started_at, source) values (v_company, p_user, v_at, v_source) returning * into v_day;
  elsif p_action = 'pause' then
    if v_day.id is null then raise exception 'No hay jornada iniciada' using errcode = 'P0001'; end if;
    if v_pause.id is not null then raise exception 'Ya estás en pausa' using errcode = 'P0001'; end if;
    insert into pauses(workday_id, company_id, user_id, started_at) values (v_day.id, v_company, p_user, greatest(v_at, v_day.started_at));
  elsif p_action = 'resume' then
    if v_pause.id is null then raise exception 'No estás en pausa' using errcode = 'P0001'; end if;
    update pauses set ended_at = greatest(v_at, v_pause.started_at) where id = v_pause.id;
  elsif p_action = 'end' then
    if v_day.id is null then raise exception 'No hay jornada iniciada' using errcode = 'P0001'; end if;
    if v_pause.id is not null then update pauses set ended_at = greatest(v_at, v_pause.started_at) where id = v_pause.id; end if;
    update workdays set ended_at = greatest(v_at, v_day.started_at) where id = v_day.id;
  else
    raise exception 'Acción no válida' using errcode = 'P0001';
  end if;
  return v_day.id;
end $$;
