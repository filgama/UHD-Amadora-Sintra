import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as esquema from './esquema/index';

export type Db = NodePgDatabase<typeof esquema>;
/** Aceite pelos mapeadores: a `Db` ou uma transação Drizzle (ambas estendem `PgDatabase`). */
export type Tx = PgDatabase<NodePgQueryResultHKT, typeof esquema>;

export function criarPool(url: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: url });
  // Uma ligação parada que a base de dados corta emite 'error'; sem isto o processo terminava.
  pool.on('error', (e) => console.error(`Ligação à base de dados perdida: ${e.name}`));
  return pool;
}

export function criarDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema: esquema });
}
