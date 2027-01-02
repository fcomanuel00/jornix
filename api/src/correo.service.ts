import { Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';

export interface Correo {
  para: string;
  asunto: string;
  texto: string;
}

/**
 * Envío de correo por SMTP (vale cualquier proveedor).
 * Variables: SMTP_HOST, SMTP_PUERTO (587), SMTP_SEGURO (true para 465), SMTP_USUARIO, SMTP_CLAVE, SMTP_DESDE.
 * Sin SMTP_HOST no se envía nada: en pruebas se guarda en `bandeja`; en desarrollo se escribe en el log.
 */
@Injectable()
export class Correos {
  private readonly log = new Logger('Correo');
  /** Solo para pruebas: correos "enviados". */
  readonly bandeja: Correo[] = [];
  private readonly transporte = process.env.SMTP_HOST
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PUERTO ?? 587),
        secure: process.env.SMTP_SEGURO === 'true',
        auth: process.env.SMTP_USUARIO ? { user: process.env.SMTP_USUARIO, pass: process.env.SMTP_CLAVE } : undefined,
      })
    : undefined;

  async enviar(correo: Correo) {
    if (process.env.NODE_ENV === 'test') { this.bandeja.push(correo); return; }
    if (!this.transporte) {
      this.log.warn(`SMTP sin configurar: no se envía "${correo.asunto}" a ${correo.para}`);
      if (process.env.NODE_ENV !== 'production') this.log.warn(correo.texto);
      return;
    }
    try {
      await this.transporte.sendMail({ from: process.env.SMTP_DESDE ?? 'Jornix <no-responder@localhost>', to: correo.para, subject: correo.asunto, text: correo.texto });
    } catch (error) {
      // Un fallo de correo no debe revelar nada al usuario ni tumbar la petición
      this.log.error(`No se pudo enviar "${correo.asunto}": ${(error as Error).message}`);
    }
  }
}

/** URL pública de la web para los enlaces de los correos. */
export const urlWeb = () => (process.env.URL_WEB ?? 'http://localhost:3000').replace(/\/$/, '');
