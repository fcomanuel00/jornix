import { Controller, Get } from '@nestjs/common';
import { BaseDatos } from './bd.service.js';
import { Publica } from './acceso/acceso.guard.js';

/** Endpoint para monitores externos (Uptime Kuma / UptimeRobot). */
@Controller('salud')
export class SaludController {
  constructor(private readonly baseDatos: BaseDatos) {}

  @Publica()
  @Get()
  async salud() {
    await this.baseDatos.consulta('select 1');
    return { ok: true, nombre: 'Jornix API', hora: new Date().toISOString() };
  }
}
