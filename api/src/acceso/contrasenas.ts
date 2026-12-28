import { BadRequestException } from '@nestjs/common';
import argon2 from 'argon2';
import bcrypt from 'bcryptjs';

// Contraseñas: Argon2id, entre 12 y 128 caracteres (nivel de seguridad alta).
export const LARGO_MINIMO = 12;
export const LARGO_MAXIMO = 128;

// Parámetros de Argon2id recomendados por OWASP: 19 MiB de memoria, 2 pasadas, 1 hilo
const OPCIONES = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function validarContrasena(contrasena: string) {
  if (typeof contrasena !== 'string' || contrasena.length < LARGO_MINIMO || contrasena.length > LARGO_MAXIMO) {
    throw new BadRequestException(`La contraseña debe tener entre ${LARGO_MINIMO} y ${LARGO_MAXIMO} caracteres`);
  }
}

export function cifrarContrasena(contrasena: string) {
  return argon2.hash(contrasena, OPCIONES);
}

// Devuelve si es correcta y si el hash hay que regenerarlo (bcrypt antiguo o parámetros viejos)
export async function comprobarContrasena(hash: string, contrasena: string): Promise<{ correcta: boolean; renovar: boolean }> {
  if (hash.startsWith('$argon2')) {
    const correcta = await argon2.verify(hash, contrasena).catch(() => false);
    return { correcta, renovar: correcta && argon2.needsRehash(hash, OPCIONES) };
  }
  const correcta = await bcrypt.compare(contrasena, hash);
  return { correcta, renovar: correcta };
}

// Hash falso para gastar el mismo tiempo cuando el email no existe (no delata qué emails están dados de alta)
let hashFalso: Promise<string> | undefined;
export async function gastarTiempo(contrasena: string) {
  hashFalso ??= cifrarContrasena('contrasena-falsa-para-igualar-tiempos');
  await argon2.verify(await hashFalso, contrasena).catch(() => false);
}
