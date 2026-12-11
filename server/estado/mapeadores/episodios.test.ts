import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEED_EPISODIOS_UHD, SEED_EQUIPAS } from '../../../src/data/seedAmadoraSintra';
import type { Db } from '../../db/cliente';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE } from '../testeUtil';
import { carregarEpisodios, gravarEpisodio } from './episodios';
import { gravarEquipa } from './equipas';

/** Retira só a `versao` do registo (a de `prescricao.versao` é dado do domínio e fica). */
const semVersao = <T extends { versao?: number }>(x: T | T[]) =>
  Array.isArray(x) ? x.map(({ versao: _v, ...r }) => r) : (({ versao: _v, ...r }) => r)(x);

const ctx = { utilizadorId: null, agora: AGORA_TESTE };

async function prepararEquipas(db: Db) {
  for (const e of SEED_EQUIPAS) await gravarEquipa(db, undefined, e, ctx);
}

async function contar(bd: { pool: { query: (q: string) => Promise<{ rows: { n: number }[] }> } }, tabela: string, where = 'true') {
  return (await bd.pool.query(`select count(*)::int n from ${tabela} where ${where}`)).rows[0].n;
}

test('episodios: seed grava e carrega sem perdas, na ordem do seed', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    for (const e of SEED_EPISODIOS_UHD) await gravarEpisodio(bd.db, undefined, e, ctx);
    const carregados = await carregarEpisodios(bd.db, AGORA_TESTE);
    assert.ok(carregados.every((e) => e.versao === 1));
    assert.deepEqual(semVersao(carregados), SEED_EPISODIOS_UHD);
  } finally {
    await bd.terminar();
  }
});

test('episodios: update com versao antiga lança ConflitoVersaoError', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v1, { ...v1, estado: 'alerta_clinico' }, ctx);
    const v2 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.equal(v2.estado, 'alerta_clinico');
    await assert.rejects(gravarEpisodio(bd.db, v1, { ...v1, estado: 'ativo' }, ctx), ConflitoVersaoError);
    assert.equal((await carregarEpisodios(bd.db, AGORA_TESTE))[0].estado, 'alerta_clinico');
  } finally {
    await bd.terminar();
  }
});

test('episodios: nova versão da prescrição acrescenta linha e mantém a anterior', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    const nova = { ...v1.prescricao, versao: 2, descricao: 'Ceftriaxona 2g EV (dose ajustada)', atualizadoEm: 'Hoje 09:10' };
    await gravarEpisodio(bd.db, v1, { ...v1, prescricao: nova }, ctx);
    const v2 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(v2.prescricao, nova);
    const r = await bd.pool.query('select versao, descricao from prescricoes order by versao');
    assert.deepEqual(r.rows, [
      { versao: 1, descricao: v1.prescricao.descricao },
      { versao: 2, descricao: nova.descricao },
    ]);
    // sem alteração da prescrição, não acrescenta
    await gravarEpisodio(bd.db, v2, { ...v2, diagnostico: 'Outro' }, ctx);
    assert.equal(await contar(bd, 'prescricoes'), 2);
  } finally {
    await bd.terminar();
  }
});

test('episodios: alterar o conteúdo da prescrição sem mudar a versão lança erro', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await assert.rejects(
      gravarEpisodio(bd.db, v1, { ...v1, prescricao: { ...v1.prescricao, descricao: 'X' } }, ctx),
      /prescri/i
    );
    assert.equal((await carregarEpisodios(bd.db, AGORA_TESTE))[0].versao, 1);
  } finally {
    await bd.terminar();
  }
});

test('episodios: acrescentar nota insere 1 linha; notas à frente mantêm a ordem do domínio', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    assert.equal(await contar(bd, 'notas_evolucao'), 1);
    let v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v, { ...v, notasEvolucao: [...v.notasEvolucao, 'depois'] }, ctx);
    assert.equal(await contar(bd, 'notas_evolucao'), 2);
    v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v, { ...v, notasEvolucao: ['09:05 · à frente', ...v.notasEvolucao] }, ctx);
    assert.equal(await contar(bd, 'notas_evolucao'), 3);
    v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(v.notasEvolucao, ['09:05 · à frente', SEED_EPISODIOS_UHD[0].notasEvolucao[0], 'depois']);
    // regravar sem alterações não acrescenta
    await gravarEpisodio(bd.db, v, { ...v, diagnostico: 'Outro' }, ctx);
    assert.equal(await contar(bd, 'notas_evolucao'), 3);
    // não se removem nem se editam notas
    await assert.rejects(gravarEpisodio(bd.db, (await carregarEpisodios(bd.db, AGORA_TESTE))[0], { ...v, versao: 3, notasEvolucao: ['só uma'] }, ctx), /notas/i);
  } finally {
    await bd.terminar();
  }
});

test('episodios: derivados seguem o dia de agora em Europe/Lisbon', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    const ep2 = SEED_EPISODIOS_UHD[1]; // dia 5, alta hoje
    await gravarEpisodio(bd.db, undefined, ep2, ctx);
    const r = await bd.pool.query('select data_admissao::text a, data_alta_prevista::text p from episodios_uhd');
    assert.deepEqual(r.rows, [{ a: '2026-12-07', p: '2026-12-11' }]);
    const amanha = new Date('2026-12-12T09:00:00Z');
    const e = (await carregarEpisodios(bd.db, amanha))[0];
    assert.equal(e.diaInternamento, 6);
    assert.equal(e.previsaoAltaDias, -1);
    assert.equal(e.altaHoje, false);
    // 23:30 UTC de verão já é o dia seguinte em Lisboa
    const verao = new Date('2026-07-10T23:30:00Z');
    await gravarEpisodio(bd.db, undefined, { ...SEED_EPISODIOS_UHD[2], id: 'ep-x', processo: 'UHD-X', moradaInternamento: SEED_EPISODIOS_UHD[2].moradaInternamento }, { ...ctx, agora: verao });
    const x = (await carregarEpisodios(bd.db, verao)).find((c) => c.id === 'ep-x')!;
    assert.equal(x.diaInternamento, SEED_EPISODIOS_UHD[2].diaInternamento);
    const dx = await bd.pool.query(`select data_admissao::text a from episodios_uhd where id = 'ep-x'`);
    assert.equal(dx.rows[0].a, '2026-07-10'); // hoje em Lisboa é 11 de julho; dia 2 → admitido a 10
  } finally {
    await bd.terminar();
  }
});

test('episodios: campos de rota vêm da visita do dia; outro dia não vê a visita', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    assert.equal(await contar(bd, 'visitas'), 1);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    const feito = {
      ...v1,
      visitaConcluidaHoje: true,
      checkInAt: '08:40',
      checkInModo: 'gps_geofence' as const,
      checkOutAt: '09:15',
      atrasoAcumuladoMin: 5,
      loneWorkerOverdue: false,
    };
    await gravarEpisodio(bd.db, v1, feito, ctx);
    assert.equal(await contar(bd, 'visitas'), 1);
    const v2 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(semVersao(v2), semVersao(feito));
    const amanha = (await carregarEpisodios(bd.db, new Date('2026-12-12T09:00:00Z')))[0];
    assert.equal(amanha.visitaConcluidaHoje, false);
    assert.ok(!('checkInAt' in amanha) && !('checkOutAt' in amanha) && !('loneWorkerOverdue' in amanha));
    assert.equal(amanha.atrasoAcumuladoMin, 0);
    assert.equal(amanha.ordemNaRota, v1.ordemNaRota);
  } finally {
    await bd.terminar();
  }
});

test('episodios: sinais vitais são histórico por episódio', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    assert.equal(await contar(bd, 'sinais_vitais', `episodio_id = 'ep-1'`), 1);
    let v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v, { ...v, diagnostico: 'Outro' }, ctx);
    assert.equal(await contar(bd, 'sinais_vitais'), 1);
    v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    const novos = { ...v.sinaisVitaisAtuais, fc: 88, registadoEm: '09:30', pcr: undefined };
    await gravarEpisodio(bd.db, v, { ...v, sinaisVitaisAtuais: novos }, { ...ctx, agora: new Date('2026-12-11T09:30:00Z') });
    assert.equal(await contar(bd, 'sinais_vitais'), 2);
    const atual = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(atual.sinaisVitaisAtuais, { pas: 112, pad: 68, fc: 88, spo2: 94, temp: 37.9, registadoEm: '09:30' });
    assert.ok(!('pcr' in atual.sinaisVitaisAtuais));
  } finally {
    await bd.terminar();
  }
});

test('episodios: identidade vem de doentes; mesmo processo partilha doente', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    const a = SEED_EPISODIOS_UHD[0];
    const b = { ...SEED_EPISODIOS_UHD[1], processo: a.processo, nome: a.nome, idade: a.idade, sexo: a.sexo, moradaFiscalHL7: a.moradaFiscalHL7 };
    await gravarEpisodio(bd.db, undefined, a, ctx);
    await gravarEpisodio(bd.db, undefined, b, ctx);
    assert.equal(await contar(bd, 'doentes'), 1);
    const c = await carregarEpisodios(bd.db, AGORA_TESTE);
    assert.ok(c.every((x) => x.nome === a.nome && x.processo === a.processo));
  } finally {
    await bd.terminar();
  }
});

test('episodios: risco fora de 1–4 viola o CHECK (23514)', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await assert.rejects(
      gravarEpisodio(bd.db, undefined, { ...SEED_EPISODIOS_UHD[0], riscoPrioridade: 5 as unknown as 1 }, ctx),
      (e: unknown) => (e as { cause?: { code?: string }; code?: string }).cause?.code === '23514' || (e as { code?: string }).code === '23514'
    );
  } finally {
    await bd.terminar();
  }
});

test('episodios: apagar remove episódio, morada e filhos; sinais ficam com episodio_id nulo; doente fica', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v1, undefined, ctx);
    assert.deepEqual(await carregarEpisodios(bd.db, AGORA_TESTE), []);
    for (const t of ['moradas_internamento', 'fichas_sobrevivencia', 'episodio_procedimentos', 'prescricoes', 'notas_evolucao', 'visitas']) {
      assert.equal(await contar(bd, t), 0, t);
    }
    assert.equal(await contar(bd, 'sinais_vitais', 'episodio_id is null'), 1);
    assert.equal(await contar(bd, 'doentes'), 1);
  } finally {
    await bd.terminar();
  }
});
