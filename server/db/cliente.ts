import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as esquema from './esquema/index';

export type Db = NodePgDatabase<typeof esquema>;
/** Aceite pelos mapeadores: a `Db` ou uma transação Drizzle (ambas estendem `PgDatabase`). */
export type Tx = PgDatabase<NodePgQueryResultHKT, typeof esquema>;

export function criarPool(url: string): pg.Pool {
  return new pg.Pool({ connectionString: url });
}

export function criarDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema: esquema });
}
