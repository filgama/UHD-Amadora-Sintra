import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEED_EPISODIOS_UHD, SEED_EQUIPAS } from '../../../src/data/seedAmadoraSintra';
import { sincronizarEventosOffline } from '../../../src/engine/clinicalOps';
import type { ConflitoSync, EpisodioUHD, EventoClinicoLog } from '../../../src/types/uhd';
import type { Db } from '../../db/cliente';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE, semVersao } from '../testeUtil';
import { carregarEpisodios, gravarEpisodio } from './episodios';
import { gravarEquipa } from './equipas';
import { carregarConflitos, carregarEventos, gravarConflito, gravarEvento } from './eventos';

const ctx = { utilizadorId: null, agora: AGORA_TESTE };
const codigoPg = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } };
  return x.code ?? x.cause?.code;
};

async function preparar(db: Db) {
  for (const e of SEED_EQUIPAS) await gravarEquipa(db, undefined, e, ctx);
  for (const e of SEED_EPISODIOS_UHD) await gravarEpisodio(db, undefined, e, ctx);
}

function eventosDoSeed(): EventoClinicoLog[] {
  const [e1, e2] = SEED_EPISODIOS_UHD;
  const base = (ep: EpisodioUHD) => ({
    episodioId: ep.id,
    equipaId: ep.equipaId,
    criadoOffline: true,
    sincronizado: false,
    basePrescricaoVersao: ep.prescricao.versao,
  });
  return [
    { id: 'ev-1', ...base(e1), tipo: 'check_in', timestamp: '09:02', payload: { modo: 'gps_geofence' }, resumo: 'Check-in' },
    {
      id: 'ev-2',
      ...base(e1),
      tipo: 'administracao_terapeutica',
      timestamp: '09:10',
      payload: { medicamento: 'Ceftriaxona', dose: { valor: 2, unidade: 'g' }, notas: null, lotes: ['A1', 'B2'] },
      resumo: 'Administração',
    },
    { id: 'ev-3', ...base(e2), tipo: 'nota_evolucao', timestamp: '09:20', payload: {}, resumo: 'Nota', sincronizado: true },
  ];
}

/** Prescrição do episódio sobe para a versão 2 e o evento ev-2 (base 1) é sincronizado → conflito. */
async function prepararConflito(db: Db) {
  await preparar(db);
  const eventos = eventosDoSeed();
  for (const ev of eventos) await gravarEvento(db, undefined, ev, ctx);
  const ep1 = (await carregarEpisodios(db, AGORA_TESTE)).find((e) => e.id === eventos[1].episodioId)!;
  const novo: EpisodioUHD = {
    ...ep1,
    prescricao: { ...ep1.prescricao, versao: 2, descricao: 'Ceftriaxona 1 g', atualizadoEm: 'Hoje 09:15' },
  };
  await gravarEpisodio(db, ep1, novo, ctx);
  const ep = (await carregarEpisodios(db, AGORA_TESTE)).find((e) => e.id === ep1.id)!;
  const res = sincronizarEventosOffline([eventos[1]], [ep]);
  assert.equal(res.novosConflitos.length, 1);
  return { eventos, ep, conflito: res.novosConflitos[0] };
}

test('eventos: seed grava e carrega sem perdas, na ordem de gravação', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    const eventos = eventosDoSeed();
    for (const ev of eventos) await gravarEvento(bd.db, undefined, ev, ctx);
    const carregados = await carregarEventos(bd.db, AGORA_TESTE);
    assert.ok(carregados.every((e) => e.versao === 1));
    assert.deepEqual(semVersao(carregados), eventos);
  } finally {
    await bd.terminar();
  }
});

test('eventos: só `sincronizado` pode mudar; outro campo lança; versão antiga → ConflitoVersaoError', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    await gravarEvento(bd.db, undefined, eventosDoSeed()[1], ctx);
    const v1 = (await carregarEventos(bd.db, AGORA_TESTE))[0];
    for (const mau of [
      { ...v1, resumo: 'outro' },
      { ...v1, payload: { x: 1 } },
      { ...v1, timestamp: '10:00' },
      { ...v1, tipo: 'check_out' as const },
      { ...v1, basePrescricaoVersao: 9 },
    ]) {
      await assert.rejects(gravarEvento(bd.db, v1, mau, ctx), /imutáve/);
    }
    await gravarEvento(bd.db, v1, { ...v1, sincronizado: true }, ctx);
    const v2 = (await carregarEventos(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.equal(v2.sincronizado, true);
    assert.deepEqual(semVersao(v2), { ...semVersao(v1), sincronizado: true });
    await assert.rejects(gravarEvento(bd.db, v1, { ...v1, sincronizado: true }, ctx), ConflitoVersaoError);
  } finally {
    await bd.terminar();
  }
});

test('eventos: payload não-objeto → 23514; payload omitido na base → {}; episódio ou equipa inexistentes → 23503', async () => {
  const bd = await criarBaseTeste();
  try {
    await preparar(bd.db);
    const ep = SEED_EPISODIOS_UHD[0];
    const ins = (payload: string | null, episodio = ep.id, equipa = ep.equipaId) =>
      bd.pool.query(
        `insert into eventos_clinicos (episodio_id, equipa_id, tipo, timestamp_rotulo, criado_offline, sincronizado,
           base_prescricao_versao, resumo ${payload === null ? '' : ', payload'})
         values ($1, $2, 'check_in', '09:00', false, true, 1, 'r' ${payload === null ? '' : ', $3::jsonb'})`,
        payload === null ? [episodio, equipa] : [episodio, equipa, payload]
      );
    await assert.rejects(ins('[]'), (e) => codigoPg(e) === '23514');
    await assert.rejects(ins('"x"'), (e) => codigoPg(e) === '23514');
    await assert.rejects(ins('{}', 'nao-existe'), (e) => codigoPg(e) === '23503');
    await assert.rejects(ins('{}', ep.id, 'nao-existe'), (e) => codigoPg(e) === '23503');
    await ins(null);
    assert.deepEqual((await carregarEventos(bd.db, AGORA_TESTE))[0].payload, {});
  } finally {
    await bd.terminar();
  }
});

test('conflitos: evento e conflito do seed carregam iguais (eventoLocal e prescricaoServidor reconstruídos)', async () => {
  const bd = await criarBaseTeste();
  try {
    const { conflito } = await prepararConflito(bd.db);
    await gravarConflito(bd.db, undefined, conflito, ctx);
    const carregados = await carregarConflitos(bd.db, AGORA_TESTE);
    assert.equal(carregados.length, 1);
    assert.equal(carregados[0].versao, 1);
    assert.deepEqual(semVersao(carregados), [conflito]);
    assert.equal(carregados[0].eventoLocal.sincronizado, true);
    assert.equal(carregados[0].prescricaoServidor.versao, 2);
    // o evento guardado continua por sincronizar até ao app o marcar: o conflito reproduz a cópia sincronizada
    assert.equal((await carregarEventos(bd.db, AGORA_TESTE)).find((e) => e.id === 'ev-2')!.sincronizado, false);
  } finally {
    await bd.terminar();
  }
});

test('conflitos: resolver atualiza e versão antiga lança ConflitoVersaoError; ordem de gravação preservada', async () => {
  const bd = await criarBaseTeste();
  try {
    const { conflito } = await prepararConflito(bd.db);
    await gravarConflito(bd.db, undefined, conflito, ctx);
    const v1 = (await carregarConflitos(bd.db, AGORA_TESTE))[0];
    const res: ConflitoSync = { ...v1, resolvido: true, resolucao: 'validar_administracao_terreno' };
    await gravarConflito(bd.db, v1, res, ctx);
    const v2 = (await carregarConflitos(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.deepEqual(semVersao(v2), semVersao(res));
    await assert.rejects(gravarConflito(bd.db, v1, res, ctx), ConflitoVersaoError);
    await assert.rejects(gravarConflito(bd.db, v2, { ...v2, resolvido: false }, ctx), /resolução/);
    await assert.rejects(gravarConflito(bd.db, v2, { ...v2, episodioId: 'ep-2' }, ctx), /imutáve/);
    await gravarConflito(bd.db, v2, undefined, ctx);
    assert.equal((await carregarConflitos(bd.db, AGORA_TESTE)).length, 0);
  } finally {
    await bd.terminar();
  }
});

test('conflitos: versão de prescrição inexistente → 23503; evento de outro episódio → 23503; cópia divergente do evento lança', async () => {
  const bd = await criarBaseTeste();
  try {
    const { conflito } = await prepararConflito(bd.db);
    const semPresc = { ...conflito, prescricaoServidor: { ...conflito.prescricaoServidor, versao: 99 } };
    await assert.rejects(gravarConflito(bd.db, undefined, semPresc, ctx), (e) => codigoPg(e) === '23503');
    const outroEp = SEED_EPISODIOS_UHD[1];
    await assert.rejects(
      gravarConflito(bd.db, undefined, { ...conflito, episodioId: outroEp.id }, ctx),
      (e) => codigoPg(e) === '23503'
    );
    await assert.rejects(
      gravarConflito(
        bd.db,
        undefined,
        { ...conflito, eventoLocal: { ...conflito.eventoLocal, resumo: 'adulterado' } },
        ctx
      ),
      /eventoLocal/
    );
    await assert.rejects(
      gravarConflito(bd.db, undefined, { ...conflito, detetadoEm: 'ontem' }, ctx),
      /detetadoEm/
    );
    assert.equal((await carregarConflitos(bd.db, AGORA_TESTE)).length, 0);
  } finally {
    await bd.terminar();
  }
});
