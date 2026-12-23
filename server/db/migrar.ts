import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';

export const PASTA_MIGRACOES = path.resolve(process.cwd(), 'server/db/migrations');

export async function migrar(pool: pg.Pool): Promise<void> {
  await migrate(drizzle(pool), { migrationsFolder: PASTA_MIGRACOES });
}
