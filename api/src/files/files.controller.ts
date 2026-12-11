import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe,
  Post, Res, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Db } from '../db.service.js';
import { AdminOnly, type AuthUser, CurrentUser } from '../auth/auth.guard.js';

const MAX = 10 * 1024 * 1024;
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const CATEGORIES = ['Contrato', 'Certificado', 'Justificante', 'Formación', 'Política interna', 'Otros'];
const upload = FileInterceptor('file', { limits: { fileSize: MAX } });

// Los campos multipart llegan como texto
class PayslipDto {
  @Matches(/^[0-9a-f-]{36}$/i, { message: 'Empleado no válido' }) user_id: string;
  @Matches(/^\d{4}-\d{2}$/, { message: 'Mes no válido (AAAA-MM)' }) month: string;
  @IsOptional() @Matches(/^$|^\d+([.,]\d{1,2})?$/, { message: 'Importe no válido' }) gross?: string;
  @IsOptional() @Matches(/^$|^\d+([.,]\d{1,2})?$/, { message: 'Importe no válido' }) net?: string;
}

class DocumentDto {
  @IsOptional() @IsString() user_id?: string; // vacío = toda la empresa (solo admin)
  @IsString() @MaxLength(120) title: string;
  @IsOptional() @IsIn(CATEGORIES) category?: string;
  @IsOptional() @Matches(/^$|^\d{4}-\d{2}-\d{2}$/) doc_date?: string;
}

const money = (v?: string) => (v ? Number(v.replace(',', '.')) : null);

@Controller()
export class FilesController {
  constructor(private readonly db: Db) {}

  private checkFile(f?: Express.Multer.File) {
    if (!f) throw new BadRequestException('Falta el archivo');
    if (!ALLOWED.includes(f.mimetype)) throw new BadRequestException('Solo se admiten PDF o imágenes');
  }

  private async saveFile(c: any, companyId: string, f: Express.Multer.File): Promise<string> {
    const r = await c.query('insert into files(company_id, filename, mime, size, data) values ($1,$2,$3,$4,$5) returning id',
      [companyId, f.originalname.slice(-150), f.mimetype, f.size, f.buffer]);
    return r.rows[0].id;
  }

  private async send(res: Response, fileId: string, companyId: string) {
    const f = await this.db.one('select filename, mime, data from files where id = $1 and company_id = $2', [fileId, companyId]);
    if (!f) throw new NotFoundException('Archivo no encontrado');
    res.set({
      'Content-Type': f.mime,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(f.data);
  }

  // ───── Nóminas ─────
  @Get('payslips')
  payslips(@CurrentUser() cu: AuthUser) {
    const own = cu.role === 'admin' ? '' : 'and user_id = $2';
    return this.db.query(
      `select id, user_id, period, gross, net, created_at, viewed_at from payslips where company_id = $1 ${own} order by period desc, created_at desc`,
      cu.role === 'admin' ? [cu.companyId] : [cu.companyId, cu.id]);
  }

  @Post('payslips')
  @AdminOnly()
  @UseInterceptors(upload)
  async addPayslip(@CurrentUser() cu: AuthUser, @Body() dto: PayslipDto, @UploadedFile() file: Express.Multer.File) {
    this.checkFile(file);
    const u = await this.db.one('select 1 from users where id = $1 and company_id = $2', [dto.user_id, cu.companyId]);
    if (!u) throw new NotFoundException('Empleado no encontrado');
    return this.db.tx(cu.id, async (c) => {
      const fileId = await this.saveFile(c, cu.companyId, file);
      const r = await c.query(
        `insert into payslips(company_id, user_id, period, gross, net, file_id, uploaded_by) values ($1,$2,$3,$4,$5,$6,$7)
         returning id, user_id, period, gross, net, created_at, viewed_at`,
        [cu.companyId, dto.user_id, `${dto.month}-01`, money(dto.gross), money(dto.net), fileId, cu.id]);
      return r.rows[0];
    });
  }

  @Get('payslips/:id/file')
  async payslipFile(@CurrentUser() cu: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const p = await this.db.one('select user_id, file_id from payslips where id = $1 and company_id = $2', [id, cu.companyId]);
    if (!p || (cu.role !== 'admin' && p.user_id !== cu.id)) throw new NotFoundException('Nómina no encontrada');
    if (p.user_id === cu.id) await this.db.query('update payslips set viewed_at = coalesce(viewed_at, now()) where id = $1', [id]);
    return this.send(res, p.file_id, cu.companyId);
  }

  @Delete('payslips/:id')
  @AdminOnly()
  async delPayslip(@CurrentUser() cu: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.db.tx(cu.id, async (c) => {
      const r = await c.query('delete from payslips where id = $1 and company_id = $2 returning file_id', [id, cu.companyId]);
      if (!r.rowCount) throw new NotFoundException('Nómina no encontrada');
      await c.query('delete from files where id = $1', [r.rows[0].file_id]);
    });
    return { ok: true };
  }

  // ───── Documentos ─────
  @Get('documents')
  documents(@CurrentUser() cu: AuthUser) {
    const scope = cu.role === 'admin' ? '' : 'and (user_id is null or user_id = $2)';
    return this.db.query(
      `select d.id, d.user_id, d.title, d.category, d.doc_date, d.uploaded_by, d.created_at, f.mime, f.size
         from documents d join files f on f.id = d.file_id where d.company_id = $1 ${scope} order by d.created_at desc`,
      cu.role === 'admin' ? [cu.companyId] : [cu.companyId, cu.id]);
  }

  @Post('documents')
  @UseInterceptors(upload)
  async addDocument(@CurrentUser() cu: AuthUser, @Body() dto: DocumentDto, @UploadedFile() file: Express.Multer.File) {
    this.checkFile(file);
    let userId: string | null = cu.id; // un empleado solo sube documentos propios (justificantes…)
    if (cu.role === 'admin') {
      userId = dto.user_id || null;
      if (userId) {
        const u = await this.db.one('select 1 from users where id = $1 and company_id = $2', [userId, cu.companyId]);
        if (!u) throw new NotFoundException('Empleado no encontrado');
      }
    }
    return this.db.tx(cu.id, async (c) => {
      const fileId = await this.saveFile(c, cu.companyId, file);
      const r = await c.query(
        `insert into documents(company_id, user_id, title, category, doc_date, file_id, uploaded_by) values ($1,$2,$3,$4,$5,$6,$7)
         returning id, user_id, title, category, doc_date, uploaded_by, created_at`,
        [cu.companyId, userId, dto.title.trim(), dto.category ?? 'Otros', dto.doc_date || null, fileId, cu.id]);
      return r.rows[0];
    });
  }

  @Get('documents/:id/file')
  async documentFile(@CurrentUser() cu: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const d = await this.db.one('select user_id, file_id from documents where id = $1 and company_id = $2', [id, cu.companyId]);
    if (!d || (cu.role !== 'admin' && d.user_id && d.user_id !== cu.id)) throw new NotFoundException('Documento no encontrado');
    return this.send(res, d.file_id, cu.companyId);
  }

  @Delete('documents/:id')
  async delDocument(@CurrentUser() cu: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const d = await this.db.one('select user_id, uploaded_by, file_id from documents where id = $1 and company_id = $2', [id, cu.companyId]);
    if (!d) throw new NotFoundException('Documento no encontrado');
    if (cu.role !== 'admin' && d.uploaded_by !== cu.id) throw new ForbiddenException('Solo puedes borrar documentos que hayas subido tú');
    await this.db.tx(cu.id, async (c) => {
      await c.query('delete from documents where id = $1', [id]);
      await c.query('delete from files where id = $1', [d.file_id]);
    });
    return { ok: true };
  }
}
