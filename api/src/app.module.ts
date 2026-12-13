import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Bd } from './bd.service.js';
import { GuardAcceso } from './acceso/acceso.guard.js';
import { AccesoController } from './acceso/acceso.controller.js';
import { EmpresaController } from './empresa/empresa.controller.js';
import { JornadaController } from './jornada/jornada.controller.js';
import { AusenciasController } from './ausencias/ausencias.controller.js';
import { ArchivosController } from './archivos/archivos.controller.js';
import { SaludController } from './salud.controller.js';

@Module({
  imports: [
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: '30d' },
    }),
  ],
  controllers: [SaludController, AccesoController, EmpresaController, JornadaController, AusenciasController, ArchivosController],
  providers: [Bd, { provide: APP_GUARD, useClass: GuardAcceso }],
})
export class AppModule {}
