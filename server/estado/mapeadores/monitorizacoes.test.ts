import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ZodError } from 'zod';
import { SEED_EPISODIOS_UHD, SEED_EQUIPAS } from '../../../src/data/seedAmadoraSintra';
import { SEED_MONITORIZACOES_INICIAIS } from '../../../src/engine/visitMonitoring';
import type { PedidoVisitaNaoProgramada, RegistoMonitorizacaoVisita } from '../../../src/types/uhd';
import type { Db } from '../../db/cliente';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE, semVersao } from '../testeUtil';
import { gravarEpisodio } from './episodios';
import { gravarEquipa } from './equipas';
import {
  carregarMonitorizacoes,
  carregarPedidosNaoProgramados,
  gravarMonitorizacao,
  gravarPedidoNaoProgramado,
} from './monitorizacoes';

const ctx = { utilizadorId: null, agora: AGORA_TESTE };

async function preparar(db: Db) {
  for (const e of SEED_EQUIPAS) await gravarEquipa(db, undefined, e, ctx);
  for (const e of SEED_EPISODIOS_UHD) await gravarEpisodio(db, undefined, e, ctx);
}

const codigoPg = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } };
  return x.code ?? x.cause?.code;
};

test('monitorizações: seed grava e carrega sem perdas, na ordem do seed', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    for (const m of SEED_MONITORIZACOES_INICIAIS) await gravarMonitorizacao(bd.db, undefined, m, ctx);
    const carregadas = await carregarMonitorizacoes(bd.db, AGORA_TESTE);
    assert.ok(carregadas.every((m) => m.versao === 1));
    assert.deepEqual(semVersao(carregadas), SEED_MONITORIZACOES_INICIAIS);
  } finally {
    await bd.terminar();
  }
});

test('monitorizações: update com versao antiga lança ConflitoVersaoError; apagar remove', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    await gravarMonitorizacao(bd.db, undefined, SEED_MONITORIZACOES_INICIAIS[1], ctx);
    const v1 = (await carregarMonitorizacoes(bd.db, AGORA_TESTE))[0];
    const novo: RegistoMonitorizacaoVisita = {
      ...v1,
      observacoes: 'novo',
      telefonica: { ...v1.telefonica!, nivelPrevencao: '' },
    };
    await gravarMonitorizacao(bd.db, v1, novo, ctx);
    const v2 = (await carregarMonitorizacoes(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.deepEqual(semVersao(v2), semVersao(novo));
    const col = await bd.pool.query('select nivel_prevencao from monitorizacoes_visita');
    assert.equal(col.rows[0].nivel_prevencao, null);
    await assert.rejects(gravarMonitorizacao(bd.db, v1, { ...v1, observacoes: 'y' }, ctx), ConflitoVersaoError);
    await gravarMonitorizacao(bd.db, v2, undefined, ctx);
    assert.equal((await carregarMonitorizacoes(bd.db, AGORA_TESTE)).length, 0);
  } finally {
    await bd.terminar();
  }
});

test('monitorizações: dados inválidos → erro de validação e nada gravado', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    const base = SEED_MONITORIZACOES_INICIAIS[0];
    const mau = { ...base, presencial: { ...base.presencial!, tipoEquipa: 'xpto' as never } };
    await assert.rejects(gravarMonitorizacao(bd.db, undefined, mau, ctx), (e) => e instanceof ZodError);
    const mau2 = { ...base, observacoes: 5 as never };
    await assert.rejects(gravarMonitorizacao(bd.db, undefined, mau2, ctx), (e) => e instanceof ZodError);
    assert.equal((await carregarMonitorizacoes(bd.db, AGORA_TESTE)).length, 0);
  } finally {
    await bd.terminar();
  }
});

test('monitorizações: data/hora fora do formato (10/12/2026, 25:99, 30 de fevereiro) → erro de validação e nada gravado', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    const base = SEED_MONITORIZACOES_INICIAIS[0];
    const com = (campo: string, valor: string) => ({ ...base, presencial: { ...base.presencial!, [campo]: valor } });
    for (const [campo, valor] of [
      ['chegadaData', '10/12/2026'],
      ['saidaData', '2026-02-30'],
      ['chegadaHora', '25:99'],
      ['saidaHora', '9:5'],
    ]) {
      await assert.rejects(gravarMonitorizacao(bd.db, undefined, com(campo, valor), ctx), (e) => e instanceof ZodError);
    }
    const tel = SEED_MONITORIZACOES_INICIAIS[1];
    await assert.rejects(
      gravarMonitorizacao(bd.db, undefined, { ...tel, telefonica: { ...tel.telefonica!, horaAvaliacao: '24:00' } }, ctx),
      (e) => e instanceof ZodError
    );
    assert.equal((await carregarMonitorizacoes(bd.db, AGORA_TESTE)).length, 0);
  } finally {
    await bd.terminar();
  }
});

test('monitorizações: dados corrompidos na base → carregar lança; dados = [] → 23514; episódio inexistente → 23503', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    await gravarMonitorizacao(bd.db, undefined, SEED_MONITORIZACOES_INICIAIS[0], ctx);
    await bd.pool.query(`update monitorizacoes_visita set dados = '{"x":1}'::jsonb`);
    await assert.rejects(carregarMonitorizacoes(bd.db, AGORA_TESTE), (e) => e instanceof ZodError);
    const ins = (dados: string, ep: string) =>
      bd.pool.query(
        `insert into monitorizacoes_visita (episodio_id, contexto_origem, autor_nome, autor_numero_mecanografico,
           registado_em_rotulo, criado_offline, sincronizado, inclui_presencial, inclui_telefonica, dados)
         values ($1, 'terreno', 'a', '1', 'r', false, true, false, false, $2::jsonb)`,
        [ep, dados]
      );
    await assert.rejects(ins('[]', 'ep-1'), (e) => codigoPg(e) === '23514');
    await assert.rejects(ins('{}', 'nao-existe'), (e) => codigoPg(e) === '23503');
  } finally {
    await bd.terminar();
  }
});

test('monitorizações: v_monitorizacoes devolve as linhas do seed com observações e nível de prevenção', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    for (const m of SEED_MONITORIZACOES_INICIAIS) await gravarMonitorizacao(bd.db, undefined, m, ctx);
    const r = await bd.pool.query(
      `select id, nome_doente, observacoes, nivel_prevencao::text as nivel, presencial_chegada_data::text as chegada,
              presencial_escalao_deslocacao as escalao, presencial_tipo_equipa as tipo_p, telefonica_origem,
              presencial_medico_1_nome, presencial_enf_1_numero_mecanografico, telefonica_enf_1_nome
         from v_monitorizacoes order by ordem_insercao`
    );
    assert.equal(r.rows.length, SEED_MONITORIZACOES_INICIAIS.length);
    assert.deepEqual(
      r.rows.map((x) => [x.id, x.nome_doente, x.observacoes, x.nivel, x.chegada, x.escalao, x.tipo_p, x.telefonica_origem]),
      SEED_MONITORIZACOES_INICIAIS.map((m) => [
        m.id,
        m.nomeDoente,
        m.observacoes,
        m.telefonica?.nivelPrevencao || null,
        m.presencial?.chegadaData ?? null,
        m.presencial?.duracaoDeslocacao ?? null,
        m.presencial?.tipoEquipa ?? null,
        m.telefonica?.origem ?? null,
      ])
    );
    assert.equal(r.rows[0].presencial_medico_1_nome, 'Dr. Tiago Mendes');
    assert.equal(r.rows[0].presencial_enf_1_numero_mecanografico, '41820');
    assert.equal(r.rows[1].telefonica_enf_1_nome, 'Enf.ª Sofia Antunes');
  } finally {
    await bd.terminar();
  }
});

test('pedidos não programados: round-trip, conflito de versão e FKs', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    for (const m of SEED_MONITORIZACOES_INICIAIS) await gravarMonitorizacao(bd.db, undefined, m, ctx);
    const ep = SEED_EPISODIOS_UHD.find((e) => e.id === 'ep-6')!;
    const equipa = SEED_EQUIPAS[0];
    const mon = SEED_MONITORIZACOES_INICIAIS[6];
    const base = {
      episodioId: ep.id,
      nomeDoente: mon.nomeDoente,
      freguesia: ep.moradaInternamento.freguesia,
      monitorizacaoId: mon.id,
      nivelPrevencao: 'P2' as const,
      competenciaRequerida: 'enfermeiro_especialista' as const,
      equipaSugeridaId: equipa.id,
      equipaSugeridaNome: equipa.nome,
      tempoDeslocacaoEstMin: 12,
      motivoResumo: 'Alarme da bomba infusora',
      criadoEm: mon.registadoEm,
    };
    const pedidos: PedidoVisitaNaoProgramada[] = [
      { id: 'ped-1', ...base, estado: 'pendente' },
      { id: 'ped-2', ...base, nivelPrevencao: 'P4', estado: 'resolvida' },
    ];
    for (const p of pedidos) await gravarPedidoNaoProgramado(bd.db, undefined, p, ctx);
    const carregados = await carregarPedidosNaoProgramados(bd.db, AGORA_TESTE);
    assert.ok(carregados.every((p) => p.versao === 1));
    assert.deepEqual(semVersao(carregados), pedidos);

    const v1 = carregados[0];
    await gravarPedidoNaoProgramado(bd.db, v1, { ...v1, estado: 'agendada_rota' }, ctx);
    const v2 = (await carregarPedidosNaoProgramados(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.equal(v2.estado, 'agendada_rota');
    await assert.rejects(
      gravarPedidoNaoProgramado(bd.db, v1, { ...v1, estado: 'resolvida' }, ctx),
      ConflitoVersaoError
    );
    await assert.rejects(
      gravarPedidoNaoProgramado(bd.db, undefined, { ...pedidos[0], id: 'ped-x', monitorizacaoId: 'nao-existe' }, ctx),
      (e) => codigoPg(e) === '23503'
    );
    await gravarPedidoNaoProgramado(bd.db, v2, undefined, ctx);
    assert.equal((await carregarPedidosNaoProgramados(bd.db, AGORA_TESTE)).length, 1);
  } finally {
    await bd.terminar();
  }
});
