import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import paquetePg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// numeric → número y date → 'AAAA-MM-DD' (sin desfases de zona horaria)
paquetePg.types.setTypeParser(1700, (valor) => (valor === null ? null : Number(valor)));
paquetePg.types.setTypeParser(1082, (valor) => valor);

const CARPETA_MIGRACIONES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'migraciones');

/** Acceso a PostgreSQL: consultas parametrizadas, transacciones y migraciones al arrancar. */
@Injectable()
export class BaseDatos implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Bd');
  readonly pool = new paquetePg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.BD_MAX_CONEXIONES ?? 10),
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });

  async onModuleInit() {
    await this.migrar();
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  async consulta<T = any>(sql: string, parametros: unknown[] = []): Promise<T[]> {
    const resultado = await this.pool.query(sql, parametros);
    return resultado.rows as T[];
  }

  async una<T = any>(sql: string, parametros: unknown[] = []): Promise<T | undefined> {
    return (await this.consulta<T>(sql, parametros))[0];
  }

  /** Transacción; fija app.usuario_id para que la auditoría sepa quién hace el cambio. */
  async transaccion<T>(usuarioId: string | null, trabajo: (conexion: paquetePg.PoolClient) => Promise<T>): Promise<T> {
    const conexionTransaccion = await this.pool.connect();
    try {
      await conexionTransaccion.query('begin');
      if (usuarioId) await conexionTransaccion.query(`select set_config('app.usuario_id', $1, true)`, [usuarioId]);
      const resultado = await trabajo(conexionTransaccion);
      await conexionTransaccion.query('commit');
      return resultado;
    } catch (error) {
      await conexionTransaccion.query('rollback').catch(() => {});
      throw error;
    } finally {
      conexionTransaccion.release();
    }
  }

  /** Aplica en orden los .sql de /migraciones que aún no se hayan aplicado. */
  private async migrar() {
    await this.pool.query(`create table if not exists migraciones_aplicadas (nombre text primary key, aplicada_en timestamptz not null default now())`);
    const hechas = new Set((await this.consulta<{ nombre: string }>('select nombre from migraciones_aplicadas')).map((resultado) => resultado.nombre));
    const archivos = (await readdir(CARPETA_MIGRACIONES)).filter((nombreArchivo) => nombreArchivo.endsWith('.sql')).sort();
    for (const archivo of archivos) {
      if (hechas.has(archivo)) continue;
      const sql = await readFile(join(CARPETA_MIGRACIONES, archivo), 'utf8');
      await this.transaccion(null, async (conexion) => {
        await conexion.query(sql);
        await conexion.query('insert into migraciones_aplicadas(nombre) values ($1)', [archivo]);
      });
      this.log.log(`Migración aplicada: ${archivo}`);
    }
  }
}
