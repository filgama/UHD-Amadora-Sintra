import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as esquema from './esquema/index';

export type Db = NodePgDatabase<typeof esquema>;
/** Aceite pelos mapeadores: a `Db` ou uma transação Drizzle (ambas estendem `PgDatabase`). */
export type Tx = PgDatabase<NodePgQueryResultHKT, typeof esquema>;

export function criarPool(url: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: url, max: 20, connectionTimeoutMillis: 10_000 });
  // Uma ligação parada que cai (ex.: a base reiniciou) sai do pool e a seguinte é nova. Sem ouvinte, o Node
  // terminava o servidor inteiro.
  pool.on('error', (e) => console.warn(`Ligação à base de dados perdida: ${e.message}`));
  return pool;
}

export function criarDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema: esquema });
}
