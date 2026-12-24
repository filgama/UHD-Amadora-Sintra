import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEED_EPISODIOS_UHD, SEED_EQUIPAS } from '../../../src/data/seedAmadoraSintra';
import type { Db } from '../../db/cliente';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE, semVersao } from '../testeUtil';
import { carregarEpisodios, gravarEpisodio } from './episodios';
import { dataLisboa, somarDias } from '../datas';
import type { VisitaTardia } from '../../../src/types/uhd';
import { gravarEquipa } from './equipas';
import { gravarUtilizadores } from './utilizadores';
import { ctxTeste } from '../../../src/dominio/comandos/testeUtil';
import { criarNota } from '../../../src/dominio/notas';
import { PERFIS_PILOTO } from '../../../src/engine/policyPermissions';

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
    await gravarEpisodio(bd.db, v, { ...v, notasEvolucao: [...v.notasEvolucao, { texto: 'depois' }] }, ctx);
    assert.equal(await contar(bd, 'notas_evolucao'), 2);
    v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v, { ...v, notasEvolucao: [{ texto: '09:05 · à frente' }, ...v.notasEvolucao] }, ctx);
    assert.equal(await contar(bd, 'notas_evolucao'), 3);
    v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(v.notasEvolucao, [{ texto: '09:05 · à frente' }, SEED_EPISODIOS_UHD[0].notasEvolucao[0], { texto: 'depois' }]);
    // regravar sem alterações não acrescenta
    await gravarEpisodio(bd.db, v, { ...v, diagnostico: 'Outro' }, ctx);
    assert.equal(await contar(bd, 'notas_evolucao'), 3);
    // não se removem nem se editam notas
    await assert.rejects(gravarEpisodio(bd.db, (await carregarEpisodios(bd.db, AGORA_TESTE))[0], { ...v, versao: 3, notasEvolucao: [{ texto: 'só uma' }] }, ctx), /notas/i);
  } finally {
    await bd.terminar();
  }
});

test('episodios: nota nova guarda e relê autor, perfil e hora; linha antiga só tem texto', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarUtilizadores(bd.db, PERFIS_PILOTO);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    let v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    const antiga = SEED_EPISODIOS_UHD[0].notasEvolucao[0];
    assert.deepEqual(v.notasEvolucao, [{ texto: antiga.texto }]);
    const nota = criarNota('Penso trocado', ctxTeste('medico_uhd', { agora: new Date('2026-12-11T07:15:30.123Z') }));
    await gravarEpisodio(bd.db, v, { ...v, notasEvolucao: [nota, ...v.notasEvolucao] }, ctx);
    v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(v.notasEvolucao, [nota, antiga]);
    const r = await bd.pool.query(`select criado_em from notas_evolucao where texto = 'Penso trocado'`);
    assert.equal(r.rows[0].criado_em.toISOString(), nota.criadaEm);
  } finally {
    await bd.terminar();
  }
});

test('episodios: notas de texto igual e autores diferentes ficam duas linhas', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarUtilizadores(bd.db, PERFIS_PILOTO);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    let v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    const med = criarNota('Estável', ctxTeste('medico_uhd'));
    await gravarEpisodio(bd.db, v, { ...v, notasEvolucao: [med, ...v.notasEvolucao] }, ctx);
    v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    const enf = criarNota('Estável', ctxTeste('enfermeiro_uhd'));
    await gravarEpisodio(bd.db, v, { ...v, notasEvolucao: [enf, ...v.notasEvolucao] }, ctx);
    v = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(v.notasEvolucao.slice(0, 2), [enf, med]);
    assert.equal(await contar(bd, 'notas_evolucao', `texto = 'Estável'`), 2);
    // trocar o autor conta como retirar uma nota
    await assert.rejects(
      gravarEpisodio(bd.db, v, { ...v, notasEvolucao: [enf, enf, ...v.notasEvolucao.slice(2)] }, ctx),
      /notas/i
    );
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

test('episodios: medidoEm grava em medido_em, só é carregado quando existe e conta como nova leitura', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.ok(!('medidoEm' in v1.sinaisVitaisAtuais));
    const medidos = { ...v1.sinaisVitaisAtuais, medidoEm: '2026-12-11T00:00:00.000Z' };
    await gravarEpisodio(bd.db, v1, { ...v1, sinaisVitaisAtuais: medidos }, ctx);
    const v2 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(v2.sinaisVitaisAtuais, medidos);
    const r = await bd.pool.query('select medido_em, registado_em from sinais_vitais order by ordem_insercao');
    assert.equal(r.rows.length, 2);
    assert.equal(r.rows[0].medido_em, null);
    assert.equal(r.rows[1].medido_em.toISOString(), '2026-12-11T00:00:00.000Z');
    assert.equal(r.rows[1].registado_em.toISOString(), AGORA_TESTE.toISOString());
  } finally {
    await bd.terminar();
  }
});

test('episodios: uma leitura tardia fica no histórico e não passa a atual', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    const recente = { ...v1.sinaisVitaisAtuais, spo2: 86, medidoEm: '2026-12-11T08:30:00.000Z' };
    await gravarEpisodio(bd.db, v1, { ...v1, sinaisVitaisAtuais: recente }, ctx);
    const v2 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    const tardia = { ...recente, spo2: 97, medidoEm: '2026-12-11T07:30:00.000Z' };
    await gravarEpisodio(bd.db, v2, { ...v2, leiturasTardias: [tardia] }, { ...ctx, agora: new Date('2026-12-11T10:00:00Z') });
    const v3 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(v3.sinaisVitaisAtuais, recente);
    assert.ok(!('leiturasTardias' in v3));
    assert.equal(await contar(bd, 'sinais_vitais'), 3);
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

async function dataAlta(bd: { pool: { query: (q: string) => Promise<{ rows: { data_alta: string | null }[] }> } }, id: string) {
  return (await bd.pool.query(`select data_alta::text data_alta from episodios_uhd where id = '${id}'`)).rows[0].data_alta;
}

test('episodios: grava data_alta (dia de Lisboa de agora) quando o estado passa a alta_concluida', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.equal(await dataAlta(bd, v1.id), null);
    const agora = new Date('2026-03-31T23:30:00Z'); // 2026-04-01 em Lisboa (WEST)
    await gravarEpisodio(bd.db, v1, { ...v1, estado: 'alta_concluida' }, { utilizadorId: null, agora });
    assert.equal(await dataAlta(bd, v1.id), '2026-04-01');
  } finally {
    await bd.terminar();
  }
});

test('episodios: insert de episódio já em alta_concluida grava data_alta', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    const agora = new Date('2026-03-31T23:30:00Z');
    await gravarEpisodio(bd.db, undefined, { ...SEED_EPISODIOS_UHD[0], estado: 'alta_concluida' }, { utilizadorId: null, agora });
    assert.equal(await dataAlta(bd, SEED_EPISODIOS_UHD[0].id), '2026-04-01');
  } finally {
    await bd.terminar();
  }
});

test('episodios: limpa data_alta quando o episódio sai de alta_concluida', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v1, { ...v1, estado: 'alta_concluida' }, ctx);
    assert.notEqual(await dataAlta(bd, v1.id), null);
    const v2 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v2, { ...v2, estado: 'ativo' }, ctx);
    assert.equal(await dataAlta(bd, v1.id), null);
  } finally {
    await bd.terminar();
  }
});

test('episodios: não altera data_alta numa gravação que não muda o estado', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v1, { ...v1, estado: 'alta_concluida' }, ctx);
    const v2 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    const outroDia = new Date('2026-05-10T10:00:00Z');
    await gravarEpisodio(bd.db, v2, { ...v2, diagnostico: 'Outro' }, { utilizadorId: null, agora: outroDia });
    assert.equal(await dataAlta(bd, v1.id), dataLisboaTeste());
  } finally {
    await bd.terminar();
  }
});

function dataLisboaTeste() {
  return dataLisboa(AGORA_TESTE);
}

const COLUNAS_ALTA =
  'data_alta::text data_alta, tipo_fecho, destino_alta, origem_alta, alta_registada_por_id, alta_registada_por, alta_registada_em, observacao_alta';

async function linhaAlta(bd: { pool: { query: (q: string) => Promise<{ rows: Record<string, unknown>[] }> } }, id: string) {
  return (await bd.pool.query(`select ${COLUNAS_ALTA} from episodios_uhd where id = '${id}'`)).rows[0];
}

const altaTeste = {
  data: '2000-01-02',
  tipoFecho: 'alta_clinica',
  destino: 'ecci',
  observacao: 'Entregue à ECCI.',
  origem: 'manual',
  registadaPor: 'Enf. Teste',
  registadaEm: '2000-01-03T10:15:30.000Z',
} as const;

test('episodios: grava e relê a alta; data_alta é a data indicada; anular limpa tudo', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    await gravarEpisodio(bd.db, v1, { ...v1, estado: 'alta_concluida', alta: altaTeste }, ctx);
    const v2 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(v2.alta, altaTeste);
    assert.equal(await dataAlta(bd, v1.id), '2000-01-02');

    // outra alteração mais tarde não mexe no registo
    const outroDia = new Date('2026-05-10T10:00:00Z');
    await gravarEpisodio(bd.db, v2, { ...v2, diagnostico: 'Outro' }, { utilizadorId: null, agora: outroDia });
    const v3 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(v3.alta, altaTeste);
    assert.equal(await dataAlta(bd, v1.id), '2000-01-02');

    const { alta: _alta, ...semAlta } = v3;
    await gravarEpisodio(bd.db, v3, { ...semAlta, estado: 'ativo' }, ctx);
    assert.ok(Object.values(await linhaAlta(bd, v1.id)).every((v) => v === null));
    assert.equal('alta' in (await carregarEpisodios(bd.db, AGORA_TESTE))[0], false);
  } finally {
    await bd.terminar();
  }
});

test('episodios: alta antiga sem registo carrega sem `alta` e mantém data_alta ao gravar', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    await bd.pool.query("update episodios_uhd set estado = 'alta_concluida', data_alta = '2000-01-02'");
    const v1 = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
    assert.equal(v1.estado, 'alta_concluida');
    assert.equal('alta' in v1, false);
    await gravarEpisodio(bd.db, v1, { ...v1, diagnostico: 'Outro' }, ctx);
    assert.equal(await dataAlta(bd, v1.id), '2000-01-02');
    assert.equal((await linhaAlta(bd, v1.id)).tipo_fecho, null);
  } finally {
    await bd.terminar();
  }
});

test('episodios: um registo de outro dia vai para a linha desse dia e não apaga o que lá está', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararEquipas(bd.db);
    await gravarEpisodio(bd.db, undefined, SEED_EPISODIOS_UHD[0], ctx);
    const linhas = async () =>
      (
        await bd.pool.query(
          `select data::text, concluida, check_in_at, check_in_modo, check_out_at, atraso_acumulado_min as atraso
           from visitas where episodio_id = 'ep-1' order by data`,
        )
      ).rows;
    const [hoje] = await linhas();
    const gravar = async (v: VisitaTardia) => {
      const atual = (await carregarEpisodios(bd.db, AGORA_TESTE))[0];
      await gravarEpisodio(bd.db, atual, { ...atual, visitasTardias: [v] }, ctx);
    };
    const data = somarDias(dataLisboa(AGORA_TESTE), -1);

    // Sem linha desse dia: é criada só com o que o registo traz.
    await gravar({ data, checkInAt: '10:00', checkInModo: 'gps_geofence' });
    await gravar({ data, atrasoMin: 15 });
    await gravar({ data, concluida: true, checkOutAt: '11:00' });
    await gravar({ data, atrasoMin: 30 });
    // Uma chegada anterior à já gravada não a substitui; uma posterior sim.
    await gravar({ data, checkInAt: '09:00', checkInModo: 'manual_override' });
    const esperada = {
      data,
      concluida: true,
      check_in_at: '10:00:00',
      check_in_modo: 'gps_geofence',
      check_out_at: '11:00:00',
      atraso: 45,
    };
    assert.deepEqual(await linhas(), [esperada, hoje]);
    await gravar({ data, checkInAt: '12:00', checkInModo: 'manual_override' });
    assert.deepEqual(await linhas(), [{ ...esperada, check_in_at: '12:00:00', check_in_modo: 'manual_override' }, hoje]);
    assert.ok(!('visitasTardias' in (await carregarEpisodios(bd.db, AGORA_TESTE))[0]));
  } finally {
    await bd.terminar();
  }
});
