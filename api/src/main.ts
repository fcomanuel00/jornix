import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppModule } from './app.module.js';

export async function crearApp() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres');
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
  app.set('trust proxy', 1);
  app.setGlobalPrefix('api');
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  const origenes = (process.env.CORS_ORIGINS ?? '').split(',').map((origen) => origen.trim()).filter(Boolean);
  app.enableCors({ origin: origenes.length ? origenes : true, exposedHeaders: ['Content-Disposition'] });
  // Campos no previstos (rol, empresa_id…) dan error
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  // Si existe, sirve también la web (PWA) desde la misma URL: un solo despliegue
  const carpetaWeb = resolve(process.env.WEB_DIR ?? '../app/www');
  if (existsSync(carpetaWeb)) app.useStaticAssets(carpetaWeb, { index: 'index.html' });
  return app;
}

if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
  const app = await crearApp();
  const puerto = Number(process.env.PORT ?? 3000);
  await app.listen(puerto, '0.0.0.0');
  Logger.log(`Jornix API escuchando en http://localhost:${puerto}/api`, 'Arranque');
}
