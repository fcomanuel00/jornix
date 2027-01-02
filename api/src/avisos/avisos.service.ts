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

  async crear(aviso: NuevoAviso) {
    await this.baseDatos.consulta('insert into avisos (usuario_id, tipo, titulo, texto, enlace) values ($1,$2,$3,$4,$5)', [aviso.usuarioId, aviso.tipo, aviso.titulo, aviso.texto ?? '', aviso.enlace ?? null]);
    if (aviso.email) {
      const usuario = await this.baseDatos.una('select email from usuarios where id = $1 and activo', [aviso.usuarioId]);
      if (usuario) await this.correos.enviar({ para: usuario.email, asunto: aviso.titulo, texto: `${aviso.titulo}\n\nEntra en Jornix para verlo: ${urlWeb()}/\n` });
    }
  }

  /** Avisa a los administradores de una empresa. */
  async aAdmins(empresaId: string, aviso: Omit<NuevoAviso, 'usuarioId'>, excepto?: string) {
    const admins = await this.baseDatos.consulta(`select id from usuarios where empresa_id = $1 and rol = 'admin' and activo and ($2::uuid is null or id <> $2)`, [empresaId, excepto ?? null]);
    for (const usuario of admins) await this.crear({ ...aviso, usuarioId: usuario.id });
  }

  /** Avisa al superadmin (o superadmins) de la plataforma. */
  async aSuperadmins(aviso: Omit<NuevoAviso, 'usuarioId'>) {
    const superadmins = await this.baseDatos.consulta(`select id from usuarios where rol = 'superadmin' and activo`);
    for (const usuario of superadmins) await this.crear({ ...aviso, usuarioId: usuario.id });
  }
}
