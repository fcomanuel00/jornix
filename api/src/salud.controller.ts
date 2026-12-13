import { Controller, Get } from '@nestjs/common';
import { Bd } from './bd.service.js';
import { Publica } from './acceso/acceso.guard.js';

/** Endpoint para monitores externos (Uptime Kuma / UptimeRobot). */
@Controller('salud')
export class SaludController {
  constructor(private readonly bd: Bd) {}

  @Publica()
  @Get()
  async salud() {
    await this.bd.consulta('select 1');
    return { ok: true, nombre: 'Jornix API', hora: new Date().toISOString() };
  }
}
