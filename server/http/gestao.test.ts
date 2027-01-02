import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ResultadoGestao } from '../../shared/gestao';
import { iniciarServidorTeste } from './testeApp';

test('GET /api/gestao: conta sobre toda a base, recusas da mais recente para a mais antiga; IT não vê', async () => {
  const s = await iniciarServidorTeste();
  try {
    assert.equal((await s.pedir('/api/gestao')).status, 401);
    await s.pedir('/api/sessao', { method: 'POST', json: { identificador: '30914', palavraPasse: 'abcd' } });
    const r = await s.pedir('/api/gestao');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const g = (await r.json()) as ResultadoGestao;
    const estado = await (await s.pedir('/api/estado')).json();
    const contar = async (tabela: string) => (await s.base.pool.query(`select count(*)::int n from ${tabela}`)).rows[0].n;
    assert.equal(g.monitorizacao.totalRegistos, await contar('monitorizacoes_visita'));
    assert.ok(g.monitorizacao.totalRegistos > estado.monitorizacoes.length, 'inclui o que o estado já não traz');
    assert.equal(g.recusasRecentes.length, 8);
    const recentes = estado.recusas.slice(0, 8).map((x: { id: string }) => x.id);
    assert.ok(recentes.length > 0);
    assert.deepEqual(g.recusasRecentes.map((x) => x.id).slice(0, recentes.length), recentes);
    await s.pedir('/api/sessao', { method: 'DELETE' });
    await s.pedir('/api/sessao', { method: 'POST', json: { identificador: '50211', palavraPasse: 'abcd' } });
    assert.equal((await s.pedir('/api/gestao')).status, 403);
  } finally {
    await s.terminar();
  }
});
