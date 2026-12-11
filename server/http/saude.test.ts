import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import type pg from 'pg';
import { criarApp } from '../app';
import { lerConfig } from '../config';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

describe('GET /api/saude', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste();
  });
  after(async () => {
    await s.terminar();
  });

  it('responde 200 {ok:true} sem sessão quando a base responde', async () => {
    const r = await fetch(`${s.url}/api/saude`);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
  });

  it('responde 503 {ok:false} quando a base está em baixo', async () => {
    const poolAvariado = { query: async () => Promise.reject(new Error('sem ligação')) } as unknown as pg.Pool;
    const config = lerConfig({ DATABASE_URL: 'postgres://x', NODE_ENV: 'test' });
    const app = criarApp({ db: s.base.db, pool: poolAvariado, config, registo: () => {} });
    const servidor = await new Promise<import('node:http').Server>((ok) => {
      const srv = app.listen(0, '127.0.0.1', () => ok(srv));
    });
    try {
      const r = await fetch(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/saude`);
      assert.equal(r.status, 503);
      assert.deepEqual(await r.json(), { ok: false });
    } finally {
      await new Promise<void>((ok) => servidor.close(() => ok()));
    }
  });
});
