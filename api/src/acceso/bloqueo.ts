import { HttpException } from '@nestjs/common';
import { BaseDatos } from '../bd.service.js';

// Bloqueos temporales guardados en la BD (sobreviven a reinicios y valen con varios servidores).
// La clave puede ser 'email:...', 'ip:...', '2fa:<usuario>' u 'olvido:...': así el bloqueo existe aunque la cuenta no exista.
export const VENTANA_MIN = 15;
export const LIMITES_ENTRADA = (email: string, direccionIp: string) => [
  { clave: `email:${email}`, limite: 5 },
  { clave: `ip:${direccionIp}`, limite: 30 },
];

export const MENSAJE_BLOQUEO = 'Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.';

/** Lanza 429 si alguna de las claves está bloqueada. */
export async function comprobarBloqueo(baseDatos: BaseDatos, claves: string[]) {
  const resultado = await baseDatos.consulta('select 1 from intentos_acceso where clave = any($1) and bloqueado_hasta > now() limit 1', [claves]);
  if (resultado.length) throw new HttpException(MENSAJE_BLOQUEO, 429);
}

export async function anotarFallo(baseDatos: BaseDatos, claves: { clave: string; limite: number }[], minutos = VENTANA_MIN) {
  for (const { clave, limite } of claves) {
    await baseDatos.consulta(
      `insert into intentos_acceso (clave, fallos, primer_fallo) values ($1, 1, now())
       on conflict (clave) do update set
         fallos = case when intentos_acceso.primer_fallo < now() - make_interval(mins => $3) then 1 else intentos_acceso.fallos + 1 end,
         primer_fallo = case when intentos_acceso.primer_fallo < now() - make_interval(mins => $3) then now() else intentos_acceso.primer_fallo end,
         bloqueado_hasta = case
           when (case when intentos_acceso.primer_fallo < now() - make_interval(mins => $3) then 1 else intentos_acceso.fallos + 1 end) >= $2
           then now() + make_interval(mins => $3) else null end`,
      [clave, limite, minutos]);
  }
}

/** Acierto: se borra el contador de esa clave y se limpian filas antiguas. */
export async function limpiarFallos(baseDatos: BaseDatos, clave: string) {
  await baseDatos.consulta('delete from intentos_acceso where clave = $1', [clave]);
  await baseDatos.consulta(`delete from intentos_acceso where primer_fallo < now() - interval '1 day'`);
}
