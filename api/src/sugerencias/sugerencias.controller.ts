import { Body, Controller, Get, Post } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { BaseDatos } from '../bd.service.js';
import { type UsuarioSesion, SiempreEscribible, UsuarioActual } from '../acceso/acceso.guard.js';
import { anotarFallo, comprobarBloqueo } from '../acceso/bloqueo.js';
import { Avisos } from '../avisos/avisos.service.js';

class SugerenciaDto {
  @IsIn(['mejora', 'error', 'idea']) tipo: 'mejora' | 'error' | 'idea';
  @IsString() @Length(3, 120, { message: 'El título debe tener entre 3 y 120 caracteres' }) titulo: string;
  @IsString() @Length(3, 4000, { message: 'Cuéntanos algo más en la descripción' }) descripcion: string;
  /** Pantalla desde la que se envía (se rellena sola). */
  @IsOptional() @IsString() @MaxLength(60) pantalla?: string;
}

const MAX_POR_HORA = 5;

/** Botón «💡 Sugerir una mejora» de la cabecera. */
@Controller('sugerencias')
export class SugerenciasController {
  constructor(private readonly baseDatos: BaseDatos, private readonly avisos: Avisos) {}

  @Post()
  @SiempreEscribible()
  async crear(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: SugerenciaDto) {
    // Antispam: 5 por hora y persona
    const limite = [{ clave: `sugerencia:${sesionUsuario.id}`, limite: MAX_POR_HORA }];
    await comprobarBloqueo(this.baseDatos, limite.map((limite) => limite.clave));
    await anotarFallo(this.baseDatos, limite, 60);
    const sugerencia = await this.baseDatos.una(
      `insert into sugerencias (empresa_id, usuario_id, tipo, titulo, descripcion, pantalla) values ($1,$2,$3,$4,$5,$6) returning id, tipo, titulo, estado, creado_en`,
      [sesionUsuario.empresaId, sesionUsuario.id, dto.tipo, dto.titulo.trim(), dto.descripcion.trim(), dto.pantalla ?? null]);
    await this.avisos.aSuperadmins({ tipo: 'sugerencia_nueva', titulo: `Sugerencia nueva: ${sugerencia.titulo}`, enlace: 'sugerencias', email: true });
    return sugerencia;
  }

  @Get('mias')
  mias(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    return this.baseDatos.consulta('select id, tipo, titulo, descripcion, estado, respuesta, creado_en, actualizado_en from sugerencias where usuario_id = $1 order by creado_en desc limit 100', [sesionUsuario.id]);
  }
}
