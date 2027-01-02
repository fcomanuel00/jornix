import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BaseDatos } from './bd.service.js';
import { GuardAcceso } from './acceso/acceso.guard.js';
import { AccesoController } from './acceso/acceso.controller.js';
import { SeguridadController } from './acceso/seguridad.controller.js';
import { Sesiones } from './acceso/sesiones.service.js';
import { Cifrado } from './cifrado.service.js';
import { Correos } from './correo.service.js';
import { Actividad } from './actividad.service.js';
import { Avisos } from './avisos/avisos.service.js';
import { AvisosController } from './avisos/avisos.controller.js';
import { SugerenciasController } from './sugerencias/sugerencias.controller.js';
import { PlataformaController } from './plataforma/plataforma.controller.js';
import { EmpresaController } from './empresa/empresa.controller.js';
import { JornadaController } from './jornada/jornada.controller.js';
import { AusenciasController } from './ausencias/ausencias.controller.js';
import { ArchivosController } from './archivos/archivos.controller.js';
import { SaludController } from './salud.controller.js';

@Module({
  controllers: [SaludController, AccesoController, SeguridadController, PlataformaController, AvisosController, SugerenciasController, EmpresaController, JornadaController, AusenciasController, ArchivosController],
  providers: [BaseDatos, Actividad, Avisos, Sesiones, Cifrado, Correos, { provide: APP_GUARD, useClass: GuardAcceso }],
})
export class AppModule {}
