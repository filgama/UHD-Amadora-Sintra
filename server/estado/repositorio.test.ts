import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { construirEstadoSeed } from '../../src/dominio/estadoInicial';
import { normalizarRegistoRecusa } from '../../src/engine/uhdAssessment';
import { criarBaseTeste } from '../test/bdTeste';
import { episodiosUhd } from '../db/esquema';
import { ConflitoVersaoError } from './erros';
import { carregarEstado, comTransacao, estadoVazio, persistirDiferencas, prepararBase, reporEstadoDemo, seedDemoSeVazia } from './repositorio';
import { AGORA_TESTE, contarHistorico, semHistoricoMetricas, semVersaoEstado } from './testeUtil';
import { carregarRecusas } from './mapeadores/avaliacoes';
import { carregarEpisodios } from './mapeadores/episodios';
import { carregarUtilizadores } from './mapeadores/utilizadores';
import { submeterAvaliacaoUHD } from '../../src/dominio/comandos/triagem';
import { avaliarCandidatoDGS, POLITICA_DGS_BASE } from '../../src/engine/dgsRules';
import { PERFIS_PILOTO } from '../../src/engine/policyPermissions';
import { gerarRascunhoAvaliacaoUHD } from '../../src/engine/uhdAssessment';
import type { CandidatoSU, RascunhoAvaliacaoUHD } from '../../src/types/uhd';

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
    assert.deepEqual(semHistoricoMetricas(semVersaoEstado(estado)), seedEsperado());
    assert.equal(contarHistorico(await carregarEpisodios(bd.db, AGORA_TESTE)), 40);
    assert.ok(estado.episodios.filter((e) => e.id.startsWith('hist-')).every((e) => e.estado === 'alta_concluida'));
    assert.ok(contarHistorico(await carregarRecusas(bd.db, AGORA_TESTE)) > 6);
    const n = await contarEpisodios(bd.db);
    assert.ok(n > 0);
    assert.equal(await seedDemoSeVazia(bd.db, AGORA_TESTE), false);
    assert.equal(await contarEpisodios(bd.db), n);
    assert.ok((await carregarUtilizadores(bd.db)).length > 0);
  } finally {
    await bd.terminar();
  }
});

test('seed demo: o histórico fica abaixo do seed nas listas (primeiro candidato e primeira recusa não são hist-)', async () => {
  const bd = await criarBaseTeste();
  try {
    await seedDemoSeVazia(bd.db, AGORA_TESTE);
    const estado = await carregarEstado(bd.db, AGORA_TESTE);
    assert.ok(estado.candidatos.length > 0 && estado.recusas.length > 0);
    assert.ok(!estado.candidatos[0]!.id.startsWith('hist-'), estado.candidatos[0]!.id);
    assert.ok(!estado.recusas[0]!.id.startsWith('hist-'), estado.recusas[0]!.id);
    assert.ok(!estado.episodios[0]!.id.startsWith('hist-'));
    assert.ok(!estado.avaliacoesUHD[0]!.id.startsWith('hist-'));
    assert.ok(!estado.monitorizacoes[0]!.id.startsWith('hist-'));
  } finally {
    await bd.terminar();
  }
});

test('prepararBase sem demo: utilizadores, configuração IT e política base, sem dados clínicos; idempotente; demo depois carrega o seed', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararBase(bd.db, AGORA_TESTE, { seedDemo: false });
    await prepararBase(bd.db, AGORA_TESTE, { seedDemo: false });
    const contar = async (t: string) => (await bd.pool.query(`select count(*)::int n from ${t}`)).rows[0].n as number;
    assert.ok((await carregarUtilizadores(bd.db)).length > 0);
    assert.equal(await contar('configuracao_it'), 1);
    assert.equal(await contar('politicas_elegibilidade where ativa'), 1);
    const estado = await carregarEstado(bd.db, AGORA_TESTE);
    assert.equal(estado.episodios.length + estado.candidatos.length + estado.equipas.length, 0);
    assert.equal(estado.politicaElegibilidade.policyId, seedEsperado().politicaElegibilidade.policyId);

    await prepararBase(bd.db, AGORA_TESTE, { seedDemo: true });
    assert.deepEqual(semHistoricoMetricas(semVersaoEstado(await carregarEstado(bd.db, AGORA_TESTE))), seedEsperado());
    assert.equal(await contar('politicas_elegibilidade'), 1);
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
    assert.deepEqual(semHistoricoMetricas(semVersaoEstado(await carregarEstado(bd.db, AGORA_TESTE))), seedEsperado());
    assert.equal((await carregarUtilizadores(bd.db)).length, nUtil);
    // doentes e moradas são dados de domínio: apagados e recriados pelo seed, sem sobras.
    assert.deepEqual(await contagens(), contagensSeed);
    assert.equal((await bd.db.execute<{ n: number }>(sql`select count(*)::int as n from doentes`)).rows[0].n > 0, true);
  } finally {
    await bd.terminar();
  }
});

function rascunhoAdmissao(c: CandidatoSU): RascunhoAvaliacaoUHD {
  const base = gerarRascunhoAvaliacaoUHD({ candidato: c, decisaoDGS: avaliarCandidatoDGS(c, POLITICA_DGS_BASE), perfilAtivo: PERFIS_PILOTO[1] } as never);
  return {
    ...base,
    tipoAvaliacao: 'primeira_avaliacao',
    admissaoUHD: 'sim',
    dataConsentimentoInformado: '2026-12-11',
    contactoDoente: '912345678',
    cuidadorNaoAplicavelAutonomo: true,
    condicoesHabitabilidade: 'sim',
    ruaAvTravessa: 'Rua Teste',
    numeroAndar: '12 2º Esq',
    freguesiaLocalidadeCP: 'Amadora, 2700-001',
    terapeuticaDisponivel: 'sim',
    mcdtsProgramados: 'sim',
    articulacaoOutrasEspecialidades: 'sim',
    dispositivosMedicosDisponiveis: 'sim',
    estabilidadeClinica: 'sim',
    dataTransferenciaPrevista: '2026-12-12',
    tipoTransporte: 'ambulancia_sentado',
    motivosIncumprimento: [],
  };
}

test('admitir candidato: o episódio fica no mesmo doente; número de processo UHD visível no episódio', async () => {
  const bd = await criarBaseTeste();
  try {
    await seedDemoSeVazia(bd.db, AGORA_TESTE);
    const antes = await carregarEstado(bd.db, AGORA_TESTE);
    const c = antes.candidatos.find((x) => x.estadoTriagem === 'pendente')!;
    const doentesAntes = (await bd.pool.query('select count(*)::int n from doentes')).rows[0].n;
    const r = submeterAvaliacaoUHD.executar(antes, { candidatoId: c.id, rascunho: rascunhoAdmissao(c) }, {
      perfil: PERFIS_PILOTO[1], agora: AGORA_TESTE, modoDemo: false,
    });
    await persistirDiferencas(bd.db, antes, r.estado, ctx);
    const episodioId = (r.dados as { episodioId: string }).episodioId;

    assert.equal((await bd.pool.query('select count(*)::int n from doentes')).rows[0].n, doentesAntes);
    const { rows: [ids] } = await bd.pool.query(
      `select c.doente_id cand, e.doente_id ep from candidatos_su c, episodios_uhd e where c.id = $1 and e.id = $2`, [c.id, episodioId]);
    assert.equal(ids.ep, ids.cand);
    const { rows: [d] } = await bd.pool.query('select count(*)::int n from doentes where processo = $1 or nome = $2', [c.processo, c.nome]);
    assert.equal(d.n, 1);
    const { rows: sinais } = await bd.pool.query(
      'select distinct doente_id from sinais_vitais where candidato_id = $1 or episodio_id = $2', [c.id, episodioId]);
    assert.deepEqual(sinais.map((x) => x.doente_id), [ids.cand]);

    const depois = await carregarEstado(bd.db, AGORA_TESTE);
    const ep = depois.episodios.find((e) => e.id === episodioId)!;
    assert.equal(ep.processo, c.processo.replace('HFF', 'UHD'));
    assert.equal(ep.nome, c.nome);
    assert.equal(depois.candidatos.find((x) => x.id === c.id)!.processo, c.processo);

    // Editar o episódio depois da admissão não cria outro doente.
    await persistirDiferencas(bd.db, depois, { ...depois, episodios: depois.episodios.map((e) => (e.id === episodioId ? { ...e, diagnostico: 'Outro' } : e)) }, ctx);
    assert.equal((await bd.pool.query('select count(*)::int n from doentes')).rows[0].n, doentesAntes);
  } finally {
    await bd.terminar();
  }
});
