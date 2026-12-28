import { Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Cifrado AES-256-GCM con rotación de claves.
 *
 * CLAVES_CIFRADO = "1:<base64 de 32 bytes>,2:<base64 de 32 bytes>"
 * La última de la lista cifra; todas sirven para descifrar. Para rotar: añade una clave nueva al final
 * y vuelve a cifrar lo antiguo con `recifrar()`. Formato guardado: v1.<idClave>.<iv>.<etiqueta>.<datos> (base64url).
 */
@Injectable()
export class Cifrado {
  private readonly claves = new Map<string, Buffer>();
  private readonly actual: string;

  constructor() {
    const crudo = process.env.CLAVES_CIFRADO ?? '';
    for (const trozo of crudo.split(',').map((s) => s.trim()).filter(Boolean)) {
      const [id, b64] = trozo.split(':');
      const clave = Buffer.from(b64 ?? '', 'base64');
      if (!id || clave.length !== 32) throw new Error('CLAVES_CIFRADO: cada clave debe ser "id:base64" de 32 bytes');
      this.claves.set(id, clave);
    }
    if (!this.claves.size) {
      // Solo en pruebas se permite derivar una clave del JWT_SECRET; en producción es obligatoria
      if (process.env.NODE_ENV === 'production') throw new Error('Falta CLAVES_CIFRADO (openssl rand -base64 32)');
      this.claves.set('dev', createHash('sha256').update('jornix-dev|' + (process.env.JWT_SECRET ?? '')).digest());
    }
    this.actual = [...this.claves.keys()].at(-1)!;
  }

  cifrar(datos: Buffer | string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.claves.get(this.actual)!, iv);
    const cifrado = Buffer.concat([c.update(datos), c.final()]);
    return ['v1', this.actual, iv.toString('base64url'), c.getAuthTag().toString('base64url'), cifrado.toString('base64url')].join('.');
  }

  descifrar(texto: string): Buffer {
    const [v, id, iv, etiqueta, datos] = texto.split('.');
    const clave = this.claves.get(id ?? '');
    if (v !== 'v1' || !clave) throw new Error('Dato cifrado con una clave desconocida');
    const d = createDecipheriv('aes-256-gcm', clave, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(etiqueta, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(datos, 'base64url')), d.final()]);
  }

  descifrarTexto(texto: string) {
    return this.descifrar(texto).toString('utf8');
  }

  /** ¿Está cifrado con la clave vigente? */
  esVigente(texto: string) {
    return texto.split('.')[1] === this.actual;
  }
}
