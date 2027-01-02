import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe,
  Post, Res, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type { PoolClient } from 'pg';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { BaseDatos } from '../bd.service.js';
import { SoloAdmin, type UsuarioSesion, UsuarioActual } from '../acceso/acceso.guard.js';

const TAMANO_MAXIMO = 10 * 1024 * 1024;
const TIPOS_PERMITIDOS = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const CATEGORIAS = ['Contrato', 'Certificado', 'Justificante', 'Formación', 'Política interna', 'Otros'];
const subida = FileInterceptor('archivo', { limits: { fileSize: TAMANO_MAXIMO } });

// Los campos multipart llegan como texto
class NominaDto {
  @Matches(/^[0-9a-f-]{36}$/i, { message: 'Empleado no válido' }) usuario_id: string;
  @Matches(/^\d{4}-\d{2}$/, { message: 'Mes no válido (AAAA-MM)' }) mes: string;
  @IsOptional() @Matches(/^$|^\d+([.,]\d{1,2})?$/, { message: 'Importe no válido' }) bruto?: string;
  @IsOptional() @Matches(/^$|^\d+([.,]\d{1,2})?$/, { message: 'Importe no válido' }) neto?: string;
}

class DocumentoDto {
  @IsOptional() @IsString() usuario_id?: string; // vacío = toda la empresa (solo admin)
  @IsString() @MaxLength(120) titulo: string;
  @IsOptional() @IsIn(CATEGORIAS) categoria?: string;
  @IsOptional() @Matches(/^$|^\d{4}-\d{2}-\d{2}$/) fecha_documento?: string;
}

const importe = (texto?: string) => (texto ? Number(texto.replace(',', '.')) : null);

@Controller()
export class ArchivosController {
  constructor(private readonly baseDatos: BaseDatos) {}

  private comprobarArchivo(archivo?: Express.Multer.File) {
    if (!archivo) throw new BadRequestException('Falta el archivo');
    if (!TIPOS_PERMITIDOS.includes(archivo.mimetype)) throw new BadRequestException('Solo se admiten PDF o imágenes');
  }

  private async guardarArchivo(conexion: PoolClient, empresaId: string, archivo: Express.Multer.File): Promise<string> {
    const resultado = await conexion.query('insert into archivos(empresa_id, nombre_archivo, tipo_mime, tamano, contenido) values ($1,$2,$3,$4,$5) returning id',
      [empresaId, archivo.originalname.slice(-150), archivo.mimetype, archivo.size, archivo.buffer]);
    return resultado.rows[0].id;
  }

  private async enviar(res: Response, archivoId: string, empresaId: string) {
    const archivo = await this.baseDatos.una('select nombre_archivo, tipo_mime, contenido from archivos where id = $1 and empresa_id = $2', [archivoId, empresaId]);
    if (!archivo) throw new NotFoundException('Archivo no encontrado');
    res.set({
      'Content-Type': archivo.tipo_mime,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(archivo.nombre_archivo)}`,
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(archivo.contenido);
  }

  // ───── Nóminas ─────
  @Get('nominas')
  nominas(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    const esAdmin = sesionUsuario.rol === 'admin';
    return this.baseDatos.consulta(
      `select id, usuario_id, periodo, bruto, neto, creado_en, visto_en from nominas where empresa_id = $1 ${esAdmin ? '' : 'and usuario_id = $2'}
        order by periodo desc, creado_en desc`,
      esAdmin ? [sesionUsuario.empresaId] : [sesionUsuario.empresaId, sesionUsuario.id]);
  }

  @Post('nominas')
  @SoloAdmin()
  @UseInterceptors(subida)
  async subirNomina(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: NominaDto, @UploadedFile() archivo: Express.Multer.File) {
    this.comprobarArchivo(archivo);
    const existe = await this.baseDatos.una('select 1 from usuarios where id = $1 and empresa_id = $2', [dto.usuario_id, sesionUsuario.empresaId]);
    if (!existe) throw new NotFoundException('Empleado no encontrado');
    return this.baseDatos.transaccion(sesionUsuario.id, async (conexion) => {
      const archivoId = await this.guardarArchivo(conexion, sesionUsuario.empresaId, archivo);
      const resultado = await conexion.query(
        `insert into nominas(empresa_id, usuario_id, periodo, bruto, neto, archivo_id, subido_por) values ($1,$2,$3,$4,$5,$6,$7)
         returning id, usuario_id, periodo, bruto, neto, creado_en, visto_en`,
        [sesionUsuario.empresaId, dto.usuario_id, `${dto.mes}-01`, importe(dto.bruto), importe(dto.neto), archivoId, sesionUsuario.id]);
      return resultado.rows[0];
    });
  }

  @Get('nominas/:id/archivo')
  async archivoNomina(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const nomina = await this.baseDatos.una('select usuario_id, archivo_id from nominas where id = $1 and empresa_id = $2', [id, sesionUsuario.empresaId]);
    if (!nomina || (sesionUsuario.rol !== 'admin' && nomina.usuario_id !== sesionUsuario.id)) throw new NotFoundException('Nómina no encontrada');
    // Queda constancia de cuándo la abrió el propio empleado
    if (nomina.usuario_id === sesionUsuario.id) await this.baseDatos.consulta('update nominas set visto_en = coalesce(visto_en, now()) where id = $1', [id]);
    return this.enviar(res, nomina.archivo_id, sesionUsuario.empresaId);
  }

  @Delete('nominas/:id')
  @SoloAdmin()
  async borrarNomina(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string) {
    await this.baseDatos.transaccion(sesionUsuario.id, async (conexion) => {
      const resultado = await conexion.query('delete from nominas where id = $1 and empresa_id = $2 returning archivo_id', [id, sesionUsuario.empresaId]);
      if (!resultado.rowCount) throw new NotFoundException('Nómina no encontrada');
      await conexion.query('delete from archivos where id = $1', [resultado.rows[0].archivo_id]);
    });
    return { ok: true };
  }

  // ───── Documentos ─────
  @Get('documentos')
  documentos(@UsuarioActual() sesionUsuario: UsuarioSesion) {
    const esAdmin = sesionUsuario.rol === 'admin';
    return this.baseDatos.consulta(
      `select d.id, d.usuario_id, d.titulo, d.categoria, d.fecha_documento, d.subido_por, d.creado_en, a.tipo_mime, a.tamano
         from documentos d join archivos a on a.id = d.archivo_id
        where d.empresa_id = $1 ${esAdmin ? '' : 'and (d.usuario_id is null or d.usuario_id = $2)'} order by d.creado_en desc`,
      esAdmin ? [sesionUsuario.empresaId] : [sesionUsuario.empresaId, sesionUsuario.id]);
  }

  @Post('documentos')
  @UseInterceptors(subida)
  async subirDocumento(@UsuarioActual() sesionUsuario: UsuarioSesion, @Body() dto: DocumentoDto, @UploadedFile() archivo: Express.Multer.File) {
    this.comprobarArchivo(archivo);
    let usuarioId: string | null = sesionUsuario.id; // un empleado solo sube documentos propios (justificantes…)
    if (sesionUsuario.rol === 'admin') {
      usuarioId = dto.usuario_id || null;
      if (usuarioId) {
        const existe = await this.baseDatos.una('select 1 from usuarios where id = $1 and empresa_id = $2', [usuarioId, sesionUsuario.empresaId]);
        if (!existe) throw new NotFoundException('Empleado no encontrado');
      }
    }
    return this.baseDatos.transaccion(sesionUsuario.id, async (conexion) => {
      const archivoId = await this.guardarArchivo(conexion, sesionUsuario.empresaId, archivo);
      const resultado = await conexion.query(
        `insert into documentos(empresa_id, usuario_id, titulo, categoria, fecha_documento, archivo_id, subido_por) values ($1,$2,$3,$4,$5,$6,$7)
         returning id, usuario_id, titulo, categoria, fecha_documento, subido_por, creado_en`,
        [sesionUsuario.empresaId, usuarioId, dto.titulo.trim(), dto.categoria ?? 'Otros', dto.fecha_documento || null, archivoId, sesionUsuario.id]);
      return resultado.rows[0];
    });
  }

  @Get('documentos/:id/archivo')
  async archivoDocumento(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const documento = await this.baseDatos.una('select usuario_id, archivo_id from documentos where id = $1 and empresa_id = $2', [id, sesionUsuario.empresaId]);
    if (!documento || (sesionUsuario.rol !== 'admin' && documento.usuario_id && documento.usuario_id !== sesionUsuario.id)) throw new NotFoundException('Documento no encontrado');
    return this.enviar(res, documento.archivo_id, sesionUsuario.empresaId);
  }

  @Delete('documentos/:id')
  async borrarDocumento(@UsuarioActual() sesionUsuario: UsuarioSesion, @Param('id', ParseUUIDPipe) id: string) {
    const documento = await this.baseDatos.una('select usuario_id, subido_por, archivo_id from documentos where id = $1 and empresa_id = $2', [id, sesionUsuario.empresaId]);
    if (!documento || (sesionUsuario.rol !== 'admin' && documento.usuario_id && documento.usuario_id !== sesionUsuario.id)) throw new NotFoundException('Documento no encontrado');
    if (sesionUsuario.rol !== 'admin' && documento.subido_por !== sesionUsuario.id) throw new ForbiddenException('Solo puedes borrar documentos que hayas subido tú');
    await this.baseDatos.transaccion(sesionUsuario.id, async (conexion) => {
      await conexion.query('delete from documentos where id = $1', [id]);
      await conexion.query('delete from archivos where id = $1', [documento.archivo_id]);
    });
    return { ok: true };
  }
}
