import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEED_EPISODIOS_UHD, SEED_EQUIPAS, SEED_RECUSAS } from '../../../src/data/seedAmadoraSintra';
import { SEED_AVALIACOES_UHD_INICIAIS, normalizarRegistoRecusa } from '../../../src/engine/uhdAssessment';
import type { Db } from '../../db/cliente';
import { ZodError } from 'zod';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE, semVersao } from '../testeUtil';
import { carregarAvaliacoes, carregarRecusas, gravarAvaliacao, gravarRecusa } from './avaliacoes';
import { gravarEpisodio } from './episodios';
import { gravarEquipa } from './equipas';

const ctx = { utilizadorId: null, agora: AGORA_TESTE };
const RECUSAS = SEED_RECUSAS.map(normalizarRegistoRecusa);

async function preparar(db: Db) {
  for (const e of SEED_EQUIPAS) await gravarEquipa(db, undefined, e, ctx);
  for (const e of SEED_EPISODIOS_UHD) await gravarEpisodio(db, undefined, e, ctx);
}

const codigoPg = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } };
  return x.code ?? x.cause?.code;
};

async function rejeitaComCodigo(p: Promise<unknown>, codigo: string) {
  await assert.rejects(p, (e) => codigoPg(e) === codigo);
}

test('avaliações: seed grava e carrega sem perdas, na ordem do seed', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    for (const a of SEED_AVALIACOES_UHD_INICIAIS) await gravarAvaliacao(bd.db, undefined, a, ctx);
    const carregadas = await carregarAvaliacoes(bd.db, AGORA_TESTE);
    assert.ok(carregadas.every((a) => a.versao === 1));
    assert.deepEqual(semVersao(carregadas), SEED_AVALIACOES_UHD_INICIAIS);
  } finally {
    await bd.terminar();
  }
});

test('avaliações: update com versao antiga lança ConflitoVersaoError; motivos reescritos por ordem', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    await gravarAvaliacao(bd.db, undefined, SEED_AVALIACOES_UHD_INICIAIS[0], ctx);
    const v1 = (await carregarAvaliacoes(bd.db, AGORA_TESTE))[0];
    const nao = {
      ...v1,
      admissaoUHD: 'nao' as const,
      dataTransferenciaPrevista: '',
      tipoTransporte: '' as const,
      motivosIncumprimento: ['sem_vaga_uhd' as const, 'criterios_sociais' as const, 'outros' as const],
      outrosMotivosTexto: 'Sem cuidador',
    };
    await gravarAvaliacao(bd.db, v1, nao, ctx);
    const v2 = (await carregarAvaliacoes(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.deepEqual(semVersao(v2), semVersao(nao));
    await assert.rejects(gravarAvaliacao(bd.db, v1, { ...v1, observacoes: 'x' }, ctx), ConflitoVersaoError);
    await gravarAvaliacao(bd.db, v2, undefined, ctx);
    assert.equal((await carregarAvaliacoes(bd.db, AGORA_TESTE)).length, 0);
  } finally {
    await bd.terminar();
  }
});

test('avaliações: dados com campo de tipo errado → erro de validação e nada gravado', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    const mau = { ...SEED_AVALIACOES_UHD_INICIAIS[0], cuidadorNaoAplicavelAutonomo: 'sim' as never };
    await assert.rejects(gravarAvaliacao(bd.db, undefined, mau, ctx), (e) => e instanceof ZodError);
    assert.equal((await carregarAvaliacoes(bd.db, AGORA_TESTE)).length, 0);
  } finally {
    await bd.terminar();
  }
});

test('avaliações: dataConsentimentoInformado inválida → erro de validação e nada gravado', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    const mau = { ...SEED_AVALIACOES_UHD_INICIAIS[0], dataConsentimentoInformado: '10/12/2026' };
    await assert.rejects(gravarAvaliacao(bd.db, undefined, mau, ctx), (e) => e instanceof ZodError);
    assert.equal((await carregarAvaliacoes(bd.db, AGORA_TESTE)).length, 0);
  } finally {
    await bd.terminar();
  }
});

test('avaliações: dados corrompidos na base → carregarAvaliacoes lança erro explícito', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    await gravarAvaliacao(bd.db, undefined, SEED_AVALIACOES_UHD_INICIAIS[0], ctx);
    await bd.pool.query(`update avaliacoes_uhd set dados = '{"x":1}'::jsonb`);
    await assert.rejects(carregarAvaliacoes(bd.db, AGORA_TESTE), (e) => e instanceof ZodError);
  } finally {
    await bd.terminar();
  }
});

test('avaliações: insert direto com dados = [] → 23514; motivo/episódio inexistente → 23503', async () => {
  const bd = await criarBaseTeste();
  try {
    const ins = (dados: string, episodio: string | null = null) =>
      bd.pool.query(
        `insert into avaliacoes_uhd (candidato_id, episodio_id, processo, nome_doente, diagnostico, registado_em_rotulo,
           registado_por_nome, registado_por_mecanografico, tipo_avaliacao, admissao_uhd, dados)
         values ('c', $1, 'p','n','d','r','x','1','primeira_avaliacao','nao', $2::jsonb)`,
        [episodio, dados]
      );
    await rejeitaComCodigo(ins('[]'), '23514');
    await rejeitaComCodigo(ins('{}', 'nao-existe'), '23503');
    await rejeitaComCodigo(
      gravarRecusa(bd.db, undefined, { ...RECUSAS[0], id: 'r-z', motivo: 'inexistente' as never }, ctx),
      '23503'
    );
  } finally {
    await bd.terminar();
  }
});

test('avaliações: v_avaliacoes_uhd devolve uma linha por avaliação com campos de dados', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    for (const a of SEED_AVALIACOES_UHD_INICIAIS) await gravarAvaliacao(bd.db, undefined, a, ctx);
    const r = await bd.pool.query(
      'select id, cuidador_nome, motivos_incumprimento, data_consentimento_informado::text as dc, cuidador_nao_aplicavel_autonomo from v_avaliacoes_uhd order by ordem_insercao'
    );
    assert.equal(r.rows.length, 2);
    assert.deepEqual(
      r.rows.map((x) => [x.id, x.cuidador_nome, x.motivos_incumprimento, x.dc, x.cuidador_nao_aplicavel_autonomo]),
      SEED_AVALIACOES_UHD_INICIAIS.map((a) => [
        a.id, a.cuidadorNome, a.motivosIncumprimento.join('; '), a.dataConsentimentoInformado, a.cuidadorNaoAplicavelAutonomo,
      ])
    );
  } finally {
    await bd.terminar();
  }
});

test('recusas: seed (normalizado) grava e carrega sem perdas, na ordem do seed', async () => {
  const bd = await criarBaseTeste();
  try {
    for (const r of RECUSAS) await gravarRecusa(bd.db, undefined, r, ctx);
    const carregadas = await carregarRecusas(bd.db, AGORA_TESTE);
    assert.ok(carregadas.every((r) => r.versao === 1));
    assert.deepEqual(semVersao(carregadas), RECUSAS);
  } finally {
    await bd.terminar();
  }
});

test('recusas: update com versao antiga lança ConflitoVersaoError; motivo inexistente → 23503', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarRecusa(bd.db, undefined, RECUSAS[1], ctx);
    const v1 = (await carregarRecusas(bd.db, AGORA_TESTE))[0];
    const novo = { ...v1, motivos: ['sem_vaga_uhd' as const, 'outros' as const], outroMotivoTexto: 'Outra razão' };
    await gravarRecusa(bd.db, v1, novo, ctx);
    const v2 = (await carregarRecusas(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.deepEqual(semVersao(v2), semVersao(novo));
    await assert.rejects(gravarRecusa(bd.db, v1, { ...v1, data: 'x' }, ctx), ConflitoVersaoError);
    await rejeitaComCodigo(gravarRecusa(bd.db, undefined, { ...RECUSAS[0], id: 'r-x', motivo: 'inexistente' as never }, ctx), '23503');
    await rejeitaComCodigo(
      gravarRecusa(bd.db, undefined, { ...RECUSAS[0], id: 'r-y', motivos: ['inexistente' as never] }, ctx),
      '23503'
    );
  } finally {
    await bd.terminar();
  }
});
