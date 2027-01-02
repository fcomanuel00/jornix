// Planes de Jornix. Un solo archivo: la web y la API leen de aquí.
// Los precios son en céntimos de euro (nunca decimales) e incluyen IVA.
// OJO: los importes y límites son provisionales hasta que se decidan; cambiarlos aquí los cambia en toda la plataforma.

export interface Plan {
  nombre: string;
  precio_centimos: number;         // por periodo, IVA incluido
  precio_normal_centimos: number;  // el que se tacha si hay oferta de lanzamiento
  periodicidad: 'mes' | 'anio';
  limites: { usuarios: number; almacenamiento_mb: number };
  incluye: string[];
}

export const PLANES: Record<string, Plan> = {
  basico: {
    nombre: 'Básico', precio_centimos: 1900, precio_normal_centimos: 2900, periodicidad: 'mes',
    limites: { usuarios: 10, almacenamiento_mb: 1000 },
    incluye: ['Fichaje y registro de jornada', 'Vacaciones y ausencias', 'Nóminas y documentos', 'Hasta 10 usuarios'],
  },
  equipo: {
    nombre: 'Equipo', precio_centimos: 4900, precio_normal_centimos: 6900, periodicidad: 'mes',
    limites: { usuarios: 50, almacenamiento_mb: 10000 },
    incluye: ['Todo lo del plan Básico', 'Partes de baja y prevención', 'Canal de acoso', 'Hasta 50 usuarios'],
  },
  empresa: {
    nombre: 'Empresa', precio_centimos: 9900, precio_normal_centimos: 12900, periodicidad: 'mes',
    limites: { usuarios: 250, almacenamiento_mb: 50000 },
    incluye: ['Todo lo del plan Equipo', 'API y webhooks', 'Hasta 250 usuarios', 'Soporte prioritario'],
  },
};

export const PLAN_POR_DEFECTO = 'basico';
export const DIAS_PRUEBA = 14;
/** Días de gracia tras vencer una cuota antes de pasar a solo lectura. */
export const DIAS_GRACIA_IMPAGO = Number(process.env.DIAS_GRACIA_IMPAGO ?? 15);
/** Días que un cliente borrado permanece en la papelera antes del borrado definitivo. */
export const DIAS_PAPELERA = Number(process.env.DIAS_PAPELERA ?? 30);
/** Fecha límite de la oferta de lanzamiento (hasta ese día se enseña el precio de lanzamiento tachando el normal). */
export const FIN_OFERTA_LANZAMIENTO = '2027-03-31';

export const planValido = (clave: string) => Object.prototype.hasOwnProperty.call(PLANES, clave);
export const limiteUsuarios = (clave: string) => PLANES[clave]?.limites.usuarios ?? PLANES[PLAN_POR_DEFECTO].limites.usuarios;

/** ¿La empresa está en solo lectura? (impago, o prueba terminada sin contratar un plan) */
export function enSoloLectura(empresa: { estado: string; solo_lectura: boolean; prueba_hasta: string | Date | null }) {
  if (empresa.solo_lectura) return true;
  if (empresa.estado === 'prueba' && empresa.prueba_hasta) return String(empresa.prueba_hasta).slice(0, 10) < new Date().toISOString().slice(0, 10);
  return false;
}
