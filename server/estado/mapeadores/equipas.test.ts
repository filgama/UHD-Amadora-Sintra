import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEED_EQUIPAS } from '../../../src/data/seedAmadoraSintra';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE, semVersao } from '../testeUtil';
import { carregarEquipas, gravarEquipa } from './equipas';

const ctx = { utilizadorId: null, agora: AGORA_TESTE };

test('equipas: seed grava e carrega sem perdas (ordem dos profissionais preservada)', async () => {
  const bd = await criarBaseTeste();
  try {
    for (const e of SEED_EQUIPAS) await gravarEquipa(bd.db, undefined, e, ctx);
    const carregadas = await carregarEquipas(bd.db, AGORA_TESTE);
    assert.ok(carregadas.every((e) => e.versao === 1));
    const porId = new Map(carregadas.map((e) => [e.id, e]));
    assert.deepEqual(
      semVersao(SEED_EQUIPAS.map((e) => porId.get(e.id))),
      SEED_EQUIPAS
    );
  } finally {
    await bd.terminar();
  }
});

test('equipas: update reescreve filhos e incrementa versão; versão antiga lança ConflitoVersaoError', async () => {
  const bd = await criarBaseTeste();
  try {
    const seed = SEED_EQUIPAS[0];
    await gravarEquipa(bd.db, undefined, seed, ctx);
    const v1 = (await carregarEquipas(bd.db, AGORA_TESTE))[0];
    const alterada = {
      ...v1,
      ativa: false,
      profissionais: [...v1.profissionais].reverse(),
      competencias: ['assistente_social' as const],
    };
    await gravarEquipa(bd.db, v1, alterada, ctx);
    const v2 = (await carregarEquipas(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.equal(v2.ativa, false);
    assert.deepEqual(v2.profissionais, [...seed.profissionais].reverse());
    assert.deepEqual(v2.competencias, ['assistente_social']);
    await assert.rejects(gravarEquipa(bd.db, v1, { ...v1, ativa: true }, ctx), ConflitoVersaoError);
    assert.equal((await carregarEquipas(bd.db, AGORA_TESTE))[0].ativa, false);
  } finally {
    await bd.terminar();
  }
});

test('equipas: apagar remove equipa e filhos', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarEquipa(bd.db, undefined, SEED_EQUIPAS[0], ctx);
    const v1 = (await carregarEquipas(bd.db, AGORA_TESTE))[0];
    await gravarEquipa(bd.db, v1, undefined, ctx);
    assert.deepEqual(await carregarEquipas(bd.db, AGORA_TESTE), []);
    const r = await bd.pool.query('select (select count(*) from equipa_membros) m, (select count(*) from equipa_competencias) c');
    assert.deepEqual([r.rows[0].m, r.rows[0].c], ['0', '0']);
  } finally {
    await bd.terminar();
  }
});
