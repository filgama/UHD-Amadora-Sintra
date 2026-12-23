import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { criarDb, criarPool, type Db } from '../db/cliente';
import { migrar } from '../db/migrar';

export interface BaseTeste {
  pool: pg.Pool;
  db: Db;
  terminar(): Promise<void>;
}

const URL_PADRAO = 'postgres://uhd:uhd@localhost:5433/postgres';

/** Cria uma base `uhd_teste_<aleatório>`, migra-a e apaga-a em `terminar()`. */
export async function criarBaseTeste(): Promise<BaseTeste> {
  const urlAdmin = process.env.TEST_DATABASE_URL ?? URL_PADRAO;
  const nome = `uhd_teste_${randomBytes(6).toString('hex')}`;
  const admin = criarPool(urlAdmin);
  try {
    await admin.query(`create database ${nome}`);
  } finally {
    await admin.end();
  }
  const url = new URL(urlAdmin);
  url.pathname = `/${nome}`;
  const pool = criarPool(url.toString());
  try {
    await migrar(pool);
  } catch (e) {
    await pool.end();
    await apagarBase(urlAdmin, nome);
    throw e;
  }
  return {
    pool,
    db: criarDb(pool),
    async terminar() {
      await pool.end();
      await apagarBase(urlAdmin, nome);
    },
  };
}

async function apagarBase(urlAdmin: string, nome: string): Promise<void> {
  const admin = criarPool(urlAdmin);
  try {
    await admin.query(`drop database if exists ${nome} with (force)`);
  } finally {
    await admin.end();
  }
}
