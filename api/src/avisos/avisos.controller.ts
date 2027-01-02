import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsOptional, IsUUID } from 'class-validator';
import { BaseDatos } from '../bd.service.js';
import { type UsuarioSesion, UsuarioActual } from '../acceso/acceso.guard.js';

class LeerDto {
  /** Si no se indican, se marcan todos como leídos. */
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsUUID('4', { each: true }) ids?: string[];
}

/** La campana de la cabecera. Solo ve los suyos. */
@Controller('avisos')
export class AvisosController {
  constructor(private readonly baseDatos: BaseDatos) {}

  @Get()
  async lista(@UsuarioActual() sesionUsuario: UsuarioSesion, @Query('limite') limite = '30') {
    const lim = Math.min(Math.max(Number(limite) || 30, 1), 100);
    const avisos = await this.baseDatos.consulta('select id, tipo, titulo, texto, enlace, creado_en, leido_en from avisos where usuario_id = $1 order by creado_en desc limit $2', [sesionUsuario.id, lim]);
    const noLeidos = await this.baseDatos.una('select count(*)::int as n from avisos where usuario_id = $1 and leido_en is null', [sesionUsuario.id]);
    return { no_leidos: noLeidos.n, avisos };
  }

  @Get('contador')
  async contador(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    const noLeidos = await this.baseDatos.una('select count(*)::int as n from avisos where usuario_id = $1 and leido_en is null', [sesionUsuario.id]);
    return { no_leidos: noLeidos.n };
  }

  @Post('leer')
  @HttpCode(200)
  async leer(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: LeerDto) {
    const resultado = await this.baseDatos.consulta(
      'update avisos set leido_en = now() where usuario_id = $1 and leido_en is null and ($2::uuid[] is null or id = any($2)) returning id', [sesionUsuario.id, dto.ids ?? null]);
    return { marcados: resultado.length };
  }
}
