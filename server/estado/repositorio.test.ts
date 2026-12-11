import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { construirEstadoSeed } from '../../src/dominio/estadoInicial';
import { normalizarRegistoRecusa } from '../../src/engine/uhdAssessment';
import { criarBaseTeste } from '../test/bdTeste';
import { episodiosUhd } from '../db/esquema';
import { ConflitoVersaoError } from './erros';
import { carregarEstado, comTransacao, estadoVazio, persistirDiferencas, reporEstadoDemo, seedDemoSeVazia } from './repositorio';
import { AGORA_TESTE, semVersaoEstado } from './testeUtil';
import { carregarUtilizadores } from './mapeadores/utilizadores';

const ctx = { utilizadorId: null, agora: AGORA_TESTE };

function seedEsperado() {
  const s = construirEstadoSeed();
  return { ...s, recusas: s.recusas.map(normalizarRegistoRecusa) };
}

const contarEpisodios = async (db: { select: Function }) =>
  (await (db as any).select().from(episodiosUhd)).length as number;

test('estadoVazio: coleções vazias, política e configuração base', () => {
  const v = estadoVazio();
  assert.deepEqual(v.episodios, []);
  assert.deepEqual(v.malaCheckedIds, {});
  assert.equal(v.politicaElegibilidade.policyId, construirEstadoSeed().politicaElegibilidade.policyId);
});

test('seedDemoSeVazia: carregarEstado devolve o seed; segunda chamada não faz nada', async () => {
  const bd = await criarBaseTeste();
  try {
    assert.equal(await seedDemoSeVazia(bd.db, AGORA_TESTE), true);
    const estado = await carregarEstado(bd.db, AGORA_TESTE);
    assert.deepEqual(semVersaoEstado(estado), seedEsperado());
    const n = await contarEpisodios(bd.db);
    assert.ok(n > 0);
    assert.equal(await seedDemoSeVazia(bd.db, AGORA_TESTE), false);
    assert.equal(await contarEpisodios(bd.db), n);
    assert.ok((await carregarUtilizadores(bd.db)).length > 0);
  } finally {
    await bd.terminar();
  }
});

test('persistirDiferencas: devolve só o id do episódio alterado; novos itens mantêm a ordem (mais recente primeiro)', async () => {
  const bd = await criarBaseTeste();
  try {
    await seedDemoSeVazia(bd.db, AGORA_TESTE);
    const antes = await carregarEstado(bd.db, AGORA_TESTE);
    const alvo = antes.episodios[0];
    const depois = { ...antes, episodios: antes.episodios.map((e) => (e.id === alvo.id ? { ...e, estado: 'alerta_clinico' as const } : e)) };
    assert.deepEqual(await persistirDiferencas(bd.db, antes, depois, ctx), [alvo.id]);
    assert.deepEqual(await persistirDiferencas(bd.db, depois, depois, ctx), []);

    const base = await carregarEstado(bd.db, AGORA_TESTE);
    const evento = (id: string) => ({
      id,
      episodioId: alvo.id,
      equipaId: base.equipas[0].id,
      tipo: 'nota_evolucao' as const,
      timestamp: 'Hoje 10:00',
      criadoOffline: false,
      sincronizado: true,
      basePrescricaoVersao: 1,
      payload: {},
      resumo: id,
    });
    const novo = { ...base, eventosLog: [evento('EV-B'), evento('EV-A'), ...base.eventosLog] };
    const ids = await persistirDiferencas(bd.db, base, novo, ctx);
    assert.deepEqual(ids.sort(), ['EV-A', 'EV-B']);
    const recarregado = await carregarEstado(bd.db, AGORA_TESTE);
    assert.deepEqual(semVersaoEstado(recarregado), semVersaoEstado(novo));

    const aud = (id: string) => ({ id, versao: 'DGS-HD-2025.2', autorNome: 'A', autorCargo: 'B', timestamp: 'Hoje', resumoAlteracao: id });
    const comAud = { ...recarregado, auditoriaPolitica: [aud('AUD-2'), aud('AUD-1'), ...recarregado.auditoriaPolitica] };
    await persistirDiferencas(bd.db, recarregado, comAud, ctx);
    const final = await carregarEstado(bd.db, AGORA_TESTE);
    assert.deepEqual(semVersaoEstado(final), semVersaoEstado(comAud));
    assert.equal(semVersaoEstado(final).auditoriaPolitica[0].versao, 'DGS-HD-2025.2');
  } finally {
    await bd.terminar();
  }
});

test('persistirDiferencas: duas transações concorrentes sobre o mesmo episódio → ConflitoVersaoError', async () => {
  const bd = await criarBaseTeste();
  try {
    await seedDemoSeVazia(bd.db, AGORA_TESTE);
    let libertar!: () => void;
    const primeiraCommitou = new Promise<void>((r) => (libertar = r));
    let ambasCarregaram!: () => void;
    const prontas = new Promise<void>((r) => (ambasCarregaram = r));
    let carregadas = 0;
    const alterar = async (estadoNovo: 'alerta_clinico' | 'ativo', esperar: boolean) =>
      comTransacao(bd.db, async (tx) => {
        const antes = await carregarEstado(tx, AGORA_TESTE);
        if (++carregadas === 2) ambasCarregaram();
        await prontas;
        const depois = { ...antes, episodios: antes.episodios.map((e, i) => (i === 0 ? { ...e, estado: estadoNovo } : e)) };
        if (esperar) await primeiraCommitou;
        return persistirDiferencas(tx, antes, depois, ctx);
      });
    const t1 = alterar('alerta_clinico', false).then((r) => {
      libertar();
      return r;
    });
    const t2 = alterar('ativo', true);
    await t1;
    await assert.rejects(t2, ConflitoVersaoError);
  } finally {
    await bd.terminar();
  }
});

test('persistirDiferencas: kmPoupadosHoje com valor anterior desatualizado → ConflitoVersaoError', async () => {
  const bd = await criarBaseTeste();
  try {
    await seedDemoSeVazia(bd.db, AGORA_TESTE);
    const e = await carregarEstado(bd.db, AGORA_TESTE);
    await persistirDiferencas(bd.db, e, { ...e, kmPoupadosHoje: e.kmPoupadosHoje + 1 }, ctx);
    await assert.rejects(persistirDiferencas(bd.db, e, { ...e, kmPoupadosHoje: e.kmPoupadosHoje + 2 }, ctx), ConflitoVersaoError);
    assert.equal((await carregarEstado(bd.db, AGORA_TESTE)).kmPoupadosHoje, e.kmPoupadosHoje + 1);
  } finally {
    await bd.terminar();
  }
});

test('reporEstadoDemo: depois de mutações, o estado volta ao seed; utilizadores mantêm-se', async () => {
  const bd = await criarBaseTeste();
  try {
    await seedDemoSeVazia(bd.db, AGORA_TESTE);
    const contagens = async () =>
      (
        await bd.db.execute<{ t: string; n: number }>(sql`
          select 'doentes' t, count(*)::int n from doentes
          union all select 'moradas', count(*)::int from moradas_internamento
          union all select 'sinais', count(*)::int from sinais_vitais
          union all select 'episodios', count(*)::int from episodios_uhd
          union all select 'candidatos', count(*)::int from candidatos_su
          order by 1`)
      ).rows;
    const contagensSeed = await contagens();
    const antes = await carregarEstado(bd.db, AGORA_TESTE);
    const depois = {
      ...antes,
      episodios: antes.episodios.map((e, i) => (i === 0 ? { ...e, estado: 'alerta_clinico' as const } : e)),
      kmPoupadosHoje: 99.9,
      malaCheckedIds: { x: true },
      auditoriaPolitica: [
        { id: 'AUD-1', versao: 'v2', autorNome: 'A', autorCargo: 'B', timestamp: 'Hoje', resumoAlteracao: 'x' },
        ...antes.auditoriaPolitica,
      ],
    };
    await persistirDiferencas(bd.db, antes, depois, ctx);
    const nUtil = (await carregarUtilizadores(bd.db)).length;
    await comTransacao(bd.db, (tx) => reporEstadoDemo(tx, AGORA_TESTE));
    assert.deepEqual(semVersaoEstado(await carregarEstado(bd.db, AGORA_TESTE)), seedEsperado());
    assert.equal((await carregarUtilizadores(bd.db)).length, nUtil);
    // doentes e moradas são dados de domínio: apagados e recriados pelo seed, sem sobras.
    assert.deepEqual(await contagens(), contagensSeed);
    assert.equal((await bd.db.execute<{ n: number }>(sql`select count(*)::int as n from doentes`)).rows[0].n > 0, true);
  } finally {
    await bd.terminar();
  }
});
