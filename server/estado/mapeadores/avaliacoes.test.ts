import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEED_EPISODIOS_UHD, SEED_EQUIPAS, SEED_RECUSAS } from '../../../src/data/seedAmadoraSintra';
import { SEED_AVALIACOES_UHD_INICIAIS, normalizarRegistoRecusa } from '../../../src/engine/uhdAssessment';
import type { Db } from '../../db/cliente';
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

test('avaliações: CHECK exigem campos de admissão, limites de texto e motivos existentes', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    const base = SEED_AVALIACOES_UHD_INICIAIS[0];
    const nova = (o: Partial<typeof base>, id: string) => ({ ...base, ...o, id });

    // admissão 'sim' sem data de transferência
    await rejeitaComCodigo(
      gravarAvaliacao(bd.db, undefined, nova({ dataTransferenciaPrevista: '' }, 'a1'), ctx),
      '23514'
    );
    // 'sim' sem cada um dos 9 obrigatórios
    for (const campo of [
      'condicoesHabitabilidade', 'ruaAvTravessa', 'numeroAndar', 'freguesiaLocalidadeCP',
      'terapeuticaDisponivel', 'mcdtsProgramados', 'articulacaoOutrasEspecialidades',
      'dispositivosMedicosDisponiveis', 'estabilidadeClinica',
    ] as const) {
      await rejeitaComCodigo(gravarAvaliacao(bd.db, undefined, nova({ [campo]: '' }, `b-${campo}`), ctx), '23514');
    }
    // 'nao' dispensa-os
    await gravarAvaliacao(
      bd.db,
      undefined,
      nova(
        {
          admissaoUHD: 'nao', condicoesHabitabilidade: '', ruaAvTravessa: '', numeroAndar: '',
          freguesiaLocalidadeCP: '', terapeuticaDisponivel: '', mcdtsProgramados: '',
          articulacaoOutrasEspecialidades: '', dispositivosMedicosDisponiveis: '', estabilidadeClinica: '',
          dataTransferenciaPrevista: '', tipoTransporte: '', motivosIncumprimento: ['sem_vaga_uhd'],
        },
        'nao-ok'
      ),
      ctx
    );
    // 'outro' transporte sem especificação
    await rejeitaComCodigo(
      gravarAvaliacao(bd.db, undefined, nova({ tipoTransporte: 'outro', outroTipoTransporte: '' }, 'c1'), ctx),
      '23514'
    );
    await gravarAvaliacao(bd.db, undefined, nova({ tipoTransporte: 'outro', outroTipoTransporte: 'Táxi' }, 'c2'), ctx);
    // limites de texto
    await rejeitaComCodigo(
      gravarAvaliacao(bd.db, undefined, nova({ terapeuticaJustificacao: 'x'.repeat(1501) }, 'd1'), ctx),
      '23514'
    );
    await gravarAvaliacao(bd.db, undefined, nova({ terapeuticaJustificacao: 'x'.repeat(1500) }, 'd2'), ctx);
    await rejeitaComCodigo(
      gravarAvaliacao(bd.db, undefined, nova({ observacoes: 'x'.repeat(2001) }, 'd3'), ctx),
      '23514'
    );
    await gravarAvaliacao(bd.db, undefined, nova({ observacoes: 'x'.repeat(2000) }, 'd4'), ctx);
    // motivo inexistente
    await rejeitaComCodigo(
      gravarAvaliacao(
        bd.db,
        undefined,
        nova({ admissaoUHD: 'nao', dataTransferenciaPrevista: '', tipoTransporte: '', motivosIncumprimento: ['inexistente' as never] }, 'e1'),
        ctx
      ),
      '23503'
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
