import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { eq } from 'drizzle-orm';
import { auditoriaAcessos } from '../db/esquema';
import { estadoSeedDemo } from '../estado/seed';
import { semHistoricoMetricas } from '../estado/testeUtil';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

describe('GET /api/estado', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste();
  });
  after(async () => {
    await s.terminar();
  });

  it('sem cookie devolve 401', async () => {
    const r = await s.pedir('/api/estado');
    assert.equal(r.status, 401);
    assert.deepEqual(await r.json(), { erro: 'sessao_expirada' });
  });

  it('com sessão devolve o estado e regista leitura_estado', async () => {
    const login = await s.pedir('/api/sessao', { method: 'POST', json: { identificador: '41820', palavraPasse: 'abcd' } });
    const { perfil } = await login.json();
    const r = await s.pedir('/api/estado');
    assert.equal(r.status, 200);
    const estado = await r.json();
    assert.equal(estado.episodios.length, estadoSeedDemo().episodios.length + 40); // + histórico de métricas
    assert.equal(semHistoricoMetricas(estado).episodios.length, estadoSeedDemo().episodios.length);
    const linhas = await s.base.db.select().from(auditoriaAcessos).where(eq(auditoriaAcessos.acao, 'leitura_estado'));
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0]!.utilizadorId, perfil.id);
    assert.ok(linhas[0]!.ip);
  });

  it('a Informática não recebe dados de doentes', async () => {
    await s.pedir('/api/sessao', { method: 'POST', json: { identificador: '50211', palavraPasse: 'abcd' } });
    const texto = await (await s.pedir('/api/estado')).text();
    const estado = JSON.parse(texto);
    assert.ok(estado.equipas.length > 0 && estado.configuracaoIT);
    for (const [chave, valor] of Object.entries(estado)) {
      if (Array.isArray(valor) && !['equipas', 'auditoriaPolitica'].includes(chave)) assert.equal(valor.length, 0, chave);
    }
    for (const e of estadoSeedDemo().episodios) assert.ok(!texto.includes(e.nome), e.nome);
  });

  it('depois de DELETE /api/sessao o estado volta a dar 401', async () => {
    assert.equal((await s.pedir('/api/sessao', { method: 'DELETE' })).status, 204);
    assert.equal((await s.pedir('/api/estado')).status, 401);
  });
});
