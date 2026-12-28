import { HttpException } from '@nestjs/common';
import { Bd } from '../bd.service.js';

// 5 fallos por email en 15 min bloquean ese email 15 min; además, 30 fallos por IP bloquean la IP.
const VENTANA_MIN = 15;
const LIMITES = { email: 5, ip: 30 } as const;

const MENSAJE = 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.';

function claves(email: string, ip: string) {
  return [
    { clave: `email:${email}`, limite: LIMITES.email },
    { clave: `ip:${ip}`, limite: LIMITES.ip },
  ];
}

// Lanza 429 si el email o la IP están bloqueados (igual exista o no la cuenta)
export async function comprobarBloqueo(bd: Bd, email: string, ip: string) {
  const r = await bd.consulta(
    'select 1 from intentos_acceso where clave = any($1) and bloqueado_hasta > now() limit 1',
    [claves(email, ip).map((c) => c.clave)]);
  if (r.length) throw new HttpException(MENSAJE, 429);
}

export async function anotarFallo(bd: Bd, email: string, ip: string) {
  for (const { clave, limite } of claves(email, ip)) {
    await bd.consulta(
      `insert into intentos_acceso (clave, fallos, primer_fallo) values ($1, 1, now())
       on conflict (clave) do update set
         fallos = case when intentos_acceso.primer_fallo < now() - make_interval(mins => $3) then 1 else intentos_acceso.fallos + 1 end,
         primer_fallo = case when intentos_acceso.primer_fallo < now() - make_interval(mins => $3) then now() else intentos_acceso.primer_fallo end,
         bloqueado_hasta = case
           when (case when intentos_acceso.primer_fallo < now() - make_interval(mins => $3) then 1 else intentos_acceso.fallos + 1 end) >= $2
           then now() + make_interval(mins => $3) else null end`,
      [clave, limite, VENTANA_MIN]);
  }
}

// Entrada correcta: se borra el contador del email (el de la IP sigue su curso)
export async function limpiarFallos(bd: Bd, email: string) {
  await bd.consulta('delete from intentos_acceso where clave = $1', [`email:${email}`]);
  // Limpieza de filas antiguas
  await bd.consulta(`delete from intentos_acceso where primer_fallo < now() - interval '1 day'`);
}
