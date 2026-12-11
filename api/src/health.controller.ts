import { Controller, Get } from '@nestjs/common';
import { Db } from './db.service.js';
import { Public } from './auth/auth.guard.js';

@Controller('health')
export class HealthController {
  constructor(private readonly db: Db) {}

  @Public()
  @Get()
  async health() {
    await this.db.query('select 1');
    return { ok: true, name: 'Jornix API', time: new Date().toISOString() };
  }
}
