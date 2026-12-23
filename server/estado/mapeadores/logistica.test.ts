import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SEED_AMOSTRAS,
  SEED_EPISODIOS_UHD,
  SEED_EQUIPAMENTOS,
  SEED_EQUIPAS,
} from '../../../src/data/seedAmadoraSintra';
import type { Db } from '../../db/cliente';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE, semVersao } from '../testeUtil';
import { gravarEpisodio } from './episodios';
import { gravarEquipa } from './equipas';
import {
  carregarAmostras,
  carregarEquipamentos,
  carregarKmPoupados,
  carregarMala,
  gravarAmostra,
  gravarEquipamento,
  gravarKmPoupados,
  gravarMala,
} from './logistica';

const ctx = { utilizadorId: null, agora: AGORA_TESTE };
const OUTRO_DIA = { utilizadorId: null, agora: new Date('2026-12-12T09:00:00Z') };

async function preparar(db: Db) {
  for (const e of SEED_EQUIPAS) await gravarEquipa(db, undefined, e, ctx);
  for (const e of SEED_EPISODIOS_UHD) await gravarEpisodio(db, undefined, e, ctx);
}

test('amostras: seed grava e carrega sem perdas, na ordem do seed', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    for (const a of SEED_AMOSTRAS) await gravarAmostra(bd.db, undefined, a, ctx);
    const carregadas = await carregarAmostras(bd.db, AGORA_TESTE);
    assert.ok(carregadas.every((a) => a.versao === 1));
    assert.deepEqual(semVersao(carregadas), SEED_AMOSTRAS);
  } finally {
    await bd.terminar();
  }
});

test('amostras: update com versao antiga lança ConflitoVersaoError; entregueEm round-trip', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    await gravarAmostra(bd.db, undefined, SEED_AMOSTRAS[0], ctx);
    const v1 = (await carregarAmostras(bd.db, AGORA_TESTE))[0];
    await gravarAmostra(bd.db, v1, { ...v1, estado: 'entregue_laboratorio', entregueEm: '10:35' }, ctx);
    const v2 = (await carregarAmostras(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.equal(v2.entregueEm, '10:35');
    assert.equal(v2.estado, 'entregue_laboratorio');
    await assert.rejects(gravarAmostra(bd.db, v1, { ...v1, tipoAnalise: 'x' }, ctx), ConflitoVersaoError);
    await gravarAmostra(bd.db, v2, undefined, ctx);
    assert.equal((await carregarAmostras(bd.db, AGORA_TESTE)).length, 0);
  } finally {
    await bd.terminar();
  }
});

test('equipamentos: seed grava e carrega sem perdas, na ordem do seed', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    for (const e of SEED_EQUIPAMENTOS) await gravarEquipamento(bd.db, undefined, e, ctx);
    const carregados = await carregarEquipamentos(bd.db, AGORA_TESTE);
    assert.ok(carregados.every((e) => e.versao === 1));
    assert.deepEqual(semVersao(carregados), SEED_EQUIPAMENTOS);
  } finally {
    await bd.terminar();
  }
});

test('equipamentos: update com versao antiga lança ConflitoVersaoError; código de património único', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    await gravarEquipamento(bd.db, undefined, SEED_EQUIPAMENTOS[0], ctx);
    const v1 = (await carregarEquipamentos(bd.db, AGORA_TESTE))[0];
    await gravarEquipamento(bd.db, v1, { ...v1, estado: 'recolhido' }, ctx);
    assert.equal((await carregarEquipamentos(bd.db, AGORA_TESTE))[0].versao, 2);
    await assert.rejects(gravarEquipamento(bd.db, v1, { ...v1, estado: 'pronto' }, ctx), ConflitoVersaoError);
    await assert.rejects(
      gravarEquipamento(bd.db, undefined, { ...SEED_EQUIPAMENTOS[1], codigoPatrimonio: v1.codigoPatrimonio }, ctx)
    );
  } finally {
    await bd.terminar();
  }
});

test('mala: grava true e false explícito, apaga chaves removidas; outro dia não aparece', async () => {
  const bd = await criarBaseTeste();
  try {
    assert.deepEqual(await carregarMala(bd.db, AGORA_TESTE), {});
    const m1 = { 'eq-a::Luvas': true, 'eq-a::Seringas': true };
    await gravarMala(bd.db, {}, m1, ctx);
    assert.deepEqual(await carregarMala(bd.db, AGORA_TESTE), m1);
    const m2 = { 'eq-a::Luvas': false, 'eq-b::Gaze': true };
    await gravarMala(bd.db, m1, m2, ctx);
    assert.deepEqual(await carregarMala(bd.db, AGORA_TESTE), m2);
    assert.deepEqual(await carregarMala(bd.db, OUTRO_DIA.agora), {});
    await gravarMala(bd.db, m2, {}, ctx);
    assert.deepEqual(await carregarMala(bd.db, AGORA_TESTE), {});
  } finally {
    await bd.terminar();
  }
});

test('indicadores: kmPoupadosHoje = 14.6 grava/carrega e atualiza; outro dia começa a 0', async () => {
  const bd = await criarBaseTeste();
  try {
    assert.equal(await carregarKmPoupados(bd.db, AGORA_TESTE), 0);
    await gravarKmPoupados(bd.db, 0, 14.6, ctx);
    assert.equal(await carregarKmPoupados(bd.db, AGORA_TESTE), 14.6);
    await gravarKmPoupados(bd.db, 14.6, 17.3, ctx);
    await assert.rejects(gravarKmPoupados(bd.db, 14.6, 20, ctx), ConflitoVersaoError);
    await assert.rejects(gravarKmPoupados(bd.db, 0, 20, ctx), ConflitoVersaoError);
    assert.equal(await carregarKmPoupados(bd.db, AGORA_TESTE), 17.3);
    assert.equal(await carregarKmPoupados(bd.db, AGORA_TESTE), 17.3);
    assert.equal(await carregarKmPoupados(bd.db, OUTRO_DIA.agora), 0);
  } finally {
    await bd.terminar();
  }
});
