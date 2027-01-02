import { Injectable } from '@nestjs/common';
import { BaseDatos } from '../bd.service.js';
import { Correos, urlWeb } from '../correo.service.js';

export interface NuevoAviso {
  usuarioId: string;
  tipo: string;
  titulo: string;
  texto?: string;
  /** Vista de la app a la que lleva el aviso (p. ej. "ausencias"). */
  enlace?: string;
  /** También por email (sin datos sensibles dentro: solo el título y un enlace). */
  email?: boolean;
}

/** Avisos de la campana, con email opcional. */
@Injectable()
export class Avisos {
  constructor(private readonly baseDatos: BaseDatos, private readonly correos: Correos) {}

  async crear(a: NuevoAviso) {
    await this.baseDatos.consulta('insert into avisos (usuario_id, tipo, titulo, texto, enlace) values ($1,$2,$3,$4,$5)', [a.usuarioId, a.tipo, a.titulo, a.texto ?? '', a.enlace ?? null]);
    if (a.email) {
      const u = await this.baseDatos.una('select email from usuarios where id = $1 and activo', [a.usuarioId]);
      if (u) await this.correos.enviar({ para: u.email, asunto: a.titulo, texto: `${a.titulo}\n\nEntra en Jornix para verlo: ${urlWeb()}/\n` });
    }
  }

  /** Avisa a los administradores de una empresa. */
  async aAdmins(empresaId: string, a: Omit<NuevoAviso, 'usuarioId'>, excepto?: string) {
    const admins = await this.baseDatos.consulta(`select id from usuarios where empresa_id = $1 and rol = 'admin' and activo and ($2::uuid is null or id <> $2)`, [empresaId, excepto ?? null]);
    for (const u of admins) await this.crear({ ...a, usuarioId: u.id });
  }

  /** Avisa al superadmin (o superadmins) de la plataforma. */
  async aSuperadmins(a: Omit<NuevoAviso, 'usuarioId'>) {
    const s = await this.baseDatos.consulta(`select id from usuarios where rol = 'superadmin' and activo`);
    for (const u of s) await this.crear({ ...a, usuarioId: u.id });
  }
}
