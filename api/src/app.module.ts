import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Bd } from './bd.service.js';
import { GuardAcceso } from './acceso/acceso.guard.js';
import { AccesoController } from './acceso/acceso.controller.js';
import { SeguridadController } from './acceso/seguridad.controller.js';
import { Sesiones } from './acceso/sesiones.service.js';
import { Cifrado } from './cifrado.service.js';
import { Correos } from './correo.service.js';
import { EmpresaController } from './empresa/empresa.controller.js';
import { JornadaController } from './jornada/jornada.controller.js';
import { AusenciasController } from './ausencias/ausencias.controller.js';
import { ArchivosController } from './archivos/archivos.controller.js';
import { SaludController } from './salud.controller.js';

@Module({
  controllers: [SaludController, AccesoController, SeguridadController, EmpresaController, JornadaController, AusenciasController, ArchivosController],
  providers: [Bd, Sesiones, Cifrado, Correos, { provide: APP_GUARD, useClass: GuardAcceso }],
})
export class AppModule {}
