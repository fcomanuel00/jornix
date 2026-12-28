-- Bloqueo temporal por intentos fallidos de entrada.
-- La clave es 'email:<email>' o 'ip:<ip>', así el bloqueo existe aunque el email no esté dado de alta
-- y la respuesta es idéntica en ambos casos.
create table intentos_acceso (
  clave text primary key,
  fallos integer not null default 0,
  primer_fallo timestamptz not null default now(),
  bloqueado_hasta timestamptz
);
create index intentos_acceso_primer_fallo on intentos_acceso (primer_fallo);
