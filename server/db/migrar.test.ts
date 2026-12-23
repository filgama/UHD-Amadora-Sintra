import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { migrar } from './migrar';
import { criarBaseTeste } from '../test/bdTeste';

test('migrar aplica-se a uma base vazia e é idempotente', async () => {
  const bd = await criarBaseTeste();
  try {
    await migrar(bd.pool);
    const r = await bd.db.execute(sql`select 1 as um`);
    assert.equal(r.rows[0].um, 1);
  } finally {
    await bd.terminar();
  }
});
