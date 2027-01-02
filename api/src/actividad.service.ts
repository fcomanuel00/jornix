import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { BaseDatos } from './bd.service.js';

export interface EventoActividad {
  tipo: string;
  empresaId?: string | null;
  usuarioId?: string | null;
  suplantadorId?: string | null;
  detalle?: Record<string, unknown>;
  ip?: string;
}

/** Registro de actividad de solo inserción (la base de datos impide editarlo o borrarlo). */
@Injectable()
export class Actividad {
  constructor(private readonly baseDatos: BaseDatos) {}

  async registrar(evento: EventoActividad) {
    await this.baseDatos.consulta(
      'insert into actividad (tipo, empresa_id, usuario_id, suplantador_id, detalle, ip) values ($1,$2,$3,$4,$5,$6)',
      [evento.tipo, evento.empresaId ?? null, evento.usuarioId ?? null, evento.suplantadorId ?? null, JSON.stringify(evento.detalle ?? {}), evento.ip ?? null]);
  }

  /** Atajo para registrar desde una petición con sesión. */
  deSesion(req: Request & { usuario?: { id: string; empresaId: string; suplantadorId?: string } }, tipo: string, detalle: Record<string, unknown> = {}) {
    return this.registrar({ tipo, empresaId: req.usuario?.empresaId, usuarioId: req.usuario?.id, suplantadorId: req.usuario?.suplantadorId, detalle, ip: req.ip });
  }
}
