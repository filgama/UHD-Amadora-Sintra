import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as esquema from './esquema/index';

export type Db = NodePgDatabase<typeof esquema>;

export function criarPool(url: string): pg.Pool {
  return new pg.Pool({ connectionString: url });
}

export function criarDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema: esquema });
}
