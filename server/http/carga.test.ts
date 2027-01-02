import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { EstadoDominio } from '../../shared/estado';
import { baseIndisponivel } from '../db/erros';
import { limparTexto } from './comandos';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

describe('muitas pessoas ao mesmo tempo e quedas da base', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste();
    await s.pedir('/api/sessao', { method: 'POST', json: { identificador: '41820', palavraPasse: 'abcd' } });
  });
  after(async () => {
    await s.terminar();
  });
  const nota = (texto: string, idComando: string = randomUUID()) =>
    s.pedir('/api/comandos/adicionarNota', { method: 'POST', json: { idComando, entrada: { episodioId: 'ep-3', texto } } });
  const notas = (e: EstadoDominio) => JSON.stringify(e.episodios.find((x) => x.id === 'ep-3'));

  it('40 notas ao mesmo tempo: cada resposta já traz a sua e nenhuma se perde', async () => {
    const textos = Array.from({ length: 40 }, (_, i) => `nota simultânea ${i}#`);
    await Promise.all(
      textos.map(async (t) => {
        const r = await nota(t);
        assert.equal(r.status, 200);
        assert.ok(notas((await r.json()).estado).includes(t), t);
      }),
    );
    const final = notas(await (await s.pedir('/api/estado')).json());
    for (const t of textos) assert.equal(final.split(t).length, 2, t);
  });

  it('caracteres que o PostgreSQL não guarda saem do texto e a nota fica gravada', async () => {
    const r = await nota('colado do\u0000 Word \ud83d fim');
    assert.equal(r.status, 200);
    assert.ok(notas((await r.json()).estado).includes('colado do Word \ufffd fim'));
    assert.deepEqual(limparTexto({ a: ['x\u0000'], n: 1, v: null }), { a: ['x'], n: 1, v: null });
  });

  it('cair a ligação à base não deita o servidor abaixo; o pedido seguinte funciona', async () => {
    await s.base.pool.query('select 1');
    await s.base.pool
      .query('select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()')
      .catch(() => undefined);
    await new Promise((ok) => setTimeout(ok, 100));
    const id = randomUUID();
    let r = await nota('depois da queda#', id);
    if (r.status === 503) r = await nota('depois da queda#', id);
    assert.equal(r.status, 200);
  });

  it('baseIndisponivel: reconhece quedas e espera esgotada, não os outros erros', () => {
    assert.equal(baseIndisponivel(new Error('x', { cause: Object.assign(new Error('y'), { code: 'ECONNREFUSED' }) })), true);
    assert.equal(baseIndisponivel(new Error('timeout exceeded when trying to connect')), true);
    assert.equal(baseIndisponivel(Object.assign(new Error('z'), { code: '57P01' })), true);
    assert.equal(baseIndisponivel(Object.assign(new Error('z'), { code: '23505' })), false);
  });
});
