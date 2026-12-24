import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DESTINOS_ALTA, LABELS_DESTINO_ALTA, LABELS_TIPO_FECHO, TIPOS_FECHO, type DestinoAlta, type TipoFecho } from '../../shared/alta';
import { CAPACIDADE_MAX_CAMAS } from '../../shared/constantes';
import type { LinhaIndicador, SeccaoMetricas } from '../../shared/metricas';
import { criarBaseTeste, type BaseTeste } from '../test/bdTeste';
import {
  candidatosSu,
  doentes,
  episodiosUhd,
  idasSu,
  rastreiosNutricionais,
  respostasSatisfacao,
  equipas,
  indicadoresDiarios,
  monitorizacoesVisita,
  moradasInternamento,
  pedidosVisitaNaoProgramada,
  recusaMotivos,
  registosRecusa,
  visitas,
} from '../db/esquema';
import { prepararBase } from '../estado/repositorio';
import { dataLisboa } from '../estado/datas';
import { calcularSeccoes } from './indicadores';

const AGORA = new Date('2027-02-15T12:00:00Z'); // 2026 completo no passado
let seq = 0;

async function baseVazia(): Promise<BaseTeste> {
  const bd = await criarBaseTeste();
  await prepararBase(bd.db, AGORA, { seedDemo: false });
  return bd;
}

async function criarEquipa(bd: BaseTeste): Promise<string> {
  const [e] = await bd.db
    .insert(equipas)
    .values({
      nome: `Equipa ${++seq}`, viatura: 'V', turno: 'Manha', horaSaida: '08:00', horaFimTurno: '16:00', ativa: true,
      telefone: '1', ultimaLat: 38.7, ultimaLon: -9.2,
    })
    .returning({ id: equipas.id });
  return e.id;
}

interface OpcoesEp {
  admissao: string;
  alta?: string | null;
  concelho?: 'Amadora' | 'Sintra' | 'Outro';
  competencia?: 'medico' | 'enfermeiro_especialista' | 'assistente_social';
  doenteId?: string;
  tipoFecho?: TipoFecho;
  destino?: DestinoAlta;
  registadaEm?: Date;
}

async function criarEpisodio(bd: BaseTeste, equipaId: string, o: OpcoesEp): Promise<{ id: string; doenteId: string }> {
  const n = ++seq;
  let doenteId = o.doenteId;
  if (!doenteId) {
    const [d] = await bd.db
      .insert(doentes)
      .values({ processo: `P${n}`, nome: `Doente ${n}`, dataNascimento: '1950-01-01', sexo: 'F', moradaFiscalHl7: 'x' })
      .returning({ id: doentes.id });
    doenteId = d.id;
  }
  const [m] = await bd.db
    .insert(moradasInternamento)
    .values({
      texto: 'Rua', codigoPostal: '2700-000', freguesia: 'F', concelho: o.concelho ?? 'Amadora', lat: 38.7, lon: -9.2,
      confiancaGeocoder: 'alta', pinConfirmadoManualmente: false,
    })
    .returning({ id: moradasInternamento.id });
  const [e] = await bd.db
    .insert(episodiosUhd)
    .values({
      doenteId, moradaId: m.id, equipaId, diagnostico: 'd', dataAdmissao: o.admissao, dataAltaPrevista: o.alta ?? o.admissao,
      dataAlta: o.alta ?? null,
      tipoFecho: o.tipoFecho,
      destinoAlta: o.destino,
      altaRegistadaEm: o.registadaEm, estado: o.alta ? 'alta_concluida' : 'ativo', riscoPrioridade: 1,
      competenciaNecessaria: o.competencia ?? 'enfermeiro_especialista', duracaoVisitaMin: 30,
    })
    .returning({ id: episodiosUhd.id });
  return { id: e.id, doenteId };
}

async function criarCandidato(bd: BaseTeste, criadoEm: Date): Promise<string> {
  const n = ++seq;
  const [d] = await bd.db
    .insert(doentes)
    .values({ processo: `C${n}`, nome: `Cand ${n}`, dataNascimento: '1950-01-01', sexo: 'M', moradaFiscalHl7: 'x' })
    .returning({ id: doentes.id });
  const [m] = await bd.db
    .insert(moradasInternamento)
    .values({
      texto: 'Rua', codigoPostal: '2700-000', freguesia: 'F', concelho: 'Amadora', lat: 38.7, lon: -9.2,
      confiancaGeocoder: 'alta', pinConfirmadoManualmente: false,
    })
    .returning({ id: moradasInternamento.id });
  const [c] = await bd.db
    .insert(candidatosSu)
    .values({
      doenteId: d.id, moradaId: m.id, diagnostico: 'd', codigoDiagnostico: 'X', janelaInicio: '09:00', janelaFim: '12:00',
      competenciaNecessaria: 'medico', duracaoVisitaMin: 30, estadoTriagem: 'pendente', cuidador24h: true, condicoesHabitacao: true,
      consentimentoInformado: true, contactoValidado: true, telefoneContacto: '1', observacoesValidacao: '', criadoEm,
    })
    .returning({ id: candidatosSu.id });
  return c.id;
}

async function codigosMotivos(bd: BaseTeste): Promise<{ codigo: string; descricao: string }[]> {
  const r = await bd.pool.query('select codigo, descricao from motivos_incumprimento order by ordem');
  return r.rows;
}

const linha = (seccoes: SeccaoMetricas[], chave: string): LinhaIndicador => {
  for (const s of seccoes) {
    const l = s.linhas.find((x) => x.chave === chave);
    if (l) return l;
  }
  throw new Error(`linha ${chave} não encontrada`);
};

test('episódio de 2026-01-30 a 2026-02-03 conta 2 dias em janeiro e 2 em fevereiro', async () => {
  const bd = await baseVazia();
  try {
    await criarEpisodio(bd, await criarEquipa(bd), { admissao: '2026-01-30', alta: '2026-02-03' });
    const s = await calcularSeccoes(bd.db, 2026, 2, AGORA);
    const l = linha(s, 'dias_internamento');
    assert.equal(l.valor.serie[0], 2);
    assert.equal(l.valor.serie[1], 2);
    assert.equal(l.valor.mes, 2);
    assert.equal(l.valor.acumulado, 4);
    assert.equal(linha(s, 'demora_media').valor.mes, 4);
    assert.equal(linha(s, 'altas').valor.mes, 1);
    assert.equal(linha(s, 'altas').valor.serie[0], 0);
  } finally {
    await bd.terminar();
  }
});

test('soma da série jan–dez de dias_internamento = acumulado de dezembro', async () => {
  const bd = await baseVazia();
  try {
    const eq = await criarEquipa(bd);
    await criarEpisodio(bd, eq, { admissao: '2026-01-30', alta: '2026-03-03' });
    await criarEpisodio(bd, eq, { admissao: '2026-06-10', alta: '2026-12-31' });
    await criarEpisodio(bd, eq, { admissao: '2026-11-20', alta: '2027-01-10' });
    await criarEpisodio(bd, eq, { admissao: '2025-12-20' });
    const s = await calcularSeccoes(bd.db, 2026, 12, AGORA);
    const l = linha(s, 'dias_internamento');
    const soma = l.valor.serie.reduce<number>((a, v) => a + (v ?? 0), 0);
    assert.equal(soma, l.valor.acumulado);
    assert.ok(soma > 365);
  } finally {
    await bd.terminar();
  }
});

test('admissão e alta no mesmo dia: 0 dias, demora 0, admitido e alta', async () => {
  const bd = await baseVazia();
  try {
    await criarEpisodio(bd, await criarEquipa(bd), { admissao: '2026-05-10', alta: '2026-05-10' });
    const s = await calcularSeccoes(bd.db, 2026, 5, AGORA);
    assert.equal(linha(s, 'dias_internamento').valor.mes, 0);
    assert.equal(linha(s, 'demora_media').valor.mes, 0);
    assert.equal(linha(s, 'admitidos').valor.mes, 1);
    assert.equal(linha(s, 'altas').valor.mes, 1);
    assert.equal(linha(s, 'doentes_tratados').valor.mes, 1);
    assert.equal(linha(s, 'internados_fim').valor.mes, 0);
  } finally {
    await bd.terminar();
  }
});

test('candidato criado 2026-03-31T23:30Z conta em abril', async () => {
  const bd = await baseVazia();
  try {
    await criarCandidato(bd, new Date('2026-03-31T23:30:00Z'));
    const s = await calcularSeccoes(bd.db, 2026, 4, AGORA);
    const l = linha(s, 'referenciados');
    assert.equal(l.valor.mes, 1);
    assert.equal(l.valor.serie[2], 0);
    assert.equal(l.valor.serie[3], 1);
  } finally {
    await bd.terminar();
  }
});

test('recusa com dois motivos conta 1 em nao_admitidos e 1 em cada motivo', async () => {
  const bd = await baseVazia();
  try {
    const motivos = await codigosMotivos(bd);
    assert.ok(motivos.length >= 2);
    const inserir = async () => {
      const [r] = await bd.db
        .insert(registosRecusa)
        .values({
          candidatoNome: 'A. S.', diagnostico: 'd', freguesia: 'f', motivo: motivos[0].codigo, dataRotulo: 'x',
          criadoEm: new Date('2026-07-10T10:00:00Z'),
        })
        .returning({ id: registosRecusa.id });
      return r.id;
    };
    const a = await inserir();
    await bd.db.insert(recusaMotivos).values([
      { recusaId: a, motivo: motivos[0].codigo, ordem: 0 },
      { recusaId: a, motivo: motivos[1].codigo, ordem: 1 },
    ]);
    await inserir(); // sem recusa_motivos: conta uma vez no motivo da própria recusa (motivos[0])
    const s = await calcularSeccoes(bd.db, 2026, 7, AGORA);
    assert.equal(linha(s, 'nao_admitidos').valor.mes, 2);
    assert.equal(linha(s, `motivo:${motivos[0].codigo}`).valor.mes, 2);
    assert.equal(linha(s, `motivo:${motivos[1].codigo}`).valor.mes, 1);
    assert.equal(linha(s, `motivo:${motivos[1].codigo}`).nivel, 1);
    assert.equal(linha(s, `motivo:${motivos[1].codigo}`).rotulo, motivos[1].descricao);
    assert.equal(linha(s, 'motivo:sem_motivo').valor.mes, 0);
    assert.match(linha(s, `motivo:${motivos[0].codigo}`).nota ?? '', /vários motivos/);
    const ordem = s[0].linhas.map((x) => x.chave).filter((c) => c.startsWith('motivo:') && c !== 'motivo:sem_motivo');
    assert.deepEqual(ordem, motivos.map((m) => `motivo:${m.codigo}`));
    // 0 admitidos / (0 + 2) = 0%
    assert.equal(linha(s, 'taxa_admissao').valor.mes, 0);
  } finally {
    await bd.terminar();
  }
});

test('recusa sem recusa_motivos conta no motivo da própria recusa', async () => {
  const bd = await baseVazia();
  try {
    await bd.db.insert(registosRecusa).values({
      candidatoNome: 'A. S.', diagnostico: 'd', freguesia: 'f', motivo: 'criterios_sociais', dataRotulo: 'x',
      criadoEm: new Date('2026-07-10T10:00:00Z'),
    });
    const s = await calcularSeccoes(bd.db, 2026, 7, AGORA);
    assert.equal(linha(s, 'nao_admitidos').valor.mes, 1);
    assert.equal(linha(s, 'motivo:criterios_sociais').valor.mes, 1);
    assert.equal(linha(s, 'motivo:sem_motivo').valor.mes, 0);
  } finally {
    await bd.terminar();
  }
});

test('mês sem dados: contagens 0 e taxas null', async () => {
  const bd = await baseVazia();
  try {
    const s = await calcularSeccoes(bd.db, 2026, 3, AGORA);
    for (const ch of ['referenciados', 'admitidos', 'nao_admitidos', 'altas', 'doentes_tratados', 'dias_internamento', 'internados_fim', 'visitas_realizadas', 'km_poupados']) {
      assert.equal(linha(s, ch).valor.mes, 0, ch);
      assert.equal(linha(s, ch).valor.acumulado, 0, ch);
    }
    assert.equal(linha(s, 'taxa_admissao').valor.mes, null);
    assert.equal(linha(s, 'demora_media').valor.mes, null);
    assert.equal(linha(s, 'taxa_admissao').valor.serie.every((v) => v === null), true);
    assert.equal(linha(s, 'taxa_ocupacao').valor.mes, 0);
    assert.deepEqual(s.map((x) => x.chave), ['referenciacao', 'producao', 'visitas', 'norma']);
    assert.deepEqual(s.map((x) => x.titulo), ['Referenciação', 'Produção', 'Visitas e monitorização', 'Indicadores da Norma DGS 020/2018']);
    assert.equal(linha(s, 'norma:reinternamento_30').valor.mes, null);
  } finally {
    await bd.terminar();
  }
});

test('mês futuro: série com null nos meses futuros', async () => {
  const bd = await baseVazia();
  try {
    await criarEpisodio(bd, await criarEquipa(bd), { admissao: '2026-12-01' });
    const agora = new Date('2026-12-12T12:00:00Z');
    const s = await calcularSeccoes(bd.db, 2026, 12, agora);
    const l = linha(s, 'admitidos');
    assert.equal(l.valor.serie.length, 12);
    assert.equal(l.valor.serie[11], 1);
    assert.equal(l.valor.mes, 1);
    // mês em curso: ocupação sobre 12 dias
    assert.equal(linha(s, 'dias_internamento').valor.mes, 12);
    assert.equal(linha(s, 'taxa_ocupacao').valor.mes, Math.round((12 / (CAPACIDADE_MAX_CAMAS * 12)) * 1000) / 10);

    const s2 = await calcularSeccoes(bd.db, 2026, 10, new Date('2026-10-05T12:00:00Z'));
    const l2 = linha(s2, 'admitidos');
    assert.equal(l2.valor.serie[9], 0);
    assert.deepEqual(l2.valor.serie.slice(10), [null, null]);
    assert.equal(l2.valor.serie[0], 0);

    const s3 = await calcularSeccoes(bd.db, 2027, 3, agora);
    const l3 = linha(s3, 'admitidos');
    assert.equal(l3.valor.mes, null);
    assert.equal(l3.valor.acumulado, null);
    assert.equal(l3.valor.serie.every((v) => v === null), true);
  } finally {
    await bd.terminar();
  }
});

test('taxa_ocupacao com 1 doente todo o mês de abril = 100 / CAPACIDADE_MAX_CAMAS', async () => {
  const bd = await baseVazia();
  try {
    await criarEpisodio(bd, await criarEquipa(bd), { admissao: '2026-03-20', alta: '2026-05-05' });
    const s = await calcularSeccoes(bd.db, 2026, 4, AGORA);
    assert.equal(linha(s, 'dias_internamento').valor.mes, 30);
    assert.equal(linha(s, 'taxa_ocupacao').valor.mes, Math.round((100 / CAPACIDADE_MAX_CAMAS) * 10) / 10);
    assert.equal(linha(s, 'internados_fim').valor.mes, 1);
    assert.equal(linha(s, 'internados_fim').valor.acumulado, 1);
    assert.equal(linha(s, 'internados_fim').valor.serie[4], 0); // fim de maio: já teve alta
  } finally {
    await bd.terminar();
  }
});

test('concelho, visitas, não programadas, monitorizações e km', async () => {
  const bd = await baseVazia();
  try {
    const eq = await criarEquipa(bd);
    const e1 = await criarEpisodio(bd, eq, { admissao: '2026-04-02', alta: '2026-04-20', concelho: 'Sintra', competencia: 'medico' });
    const e2 = await criarEpisodio(bd, eq, { admissao: '2026-04-05', concelho: 'Amadora', competencia: 'assistente_social' });
    await bd.db.insert(visitas).values([
      { episodioId: e1.id, data: '2026-04-03', ordemNaRota: 0, tempoPrevistoMin: 30, concluida: true, atrasoAcumuladoMin: 0 },
      { episodioId: e1.id, data: '2026-04-04', ordemNaRota: 0, tempoPrevistoMin: 30, concluida: false, atrasoAcumuladoMin: 0 },
      { episodioId: e2.id, data: '2026-04-06', ordemNaRota: 0, tempoPrevistoMin: 30, concluida: true, atrasoAcumuladoMin: 0 },
    ]);
    const mk = (pres: boolean, tel: boolean, nivel: 'P1' | 'P2' | 'P4' | null) => ({
      episodioId: e1.id, contextoOrigem: 'terreno' as const, autorNome: 'a', autorNumeroMecanografico: '1', registadoEmRotulo: 'x',
      criadoOffline: false, sincronizado: true, incluiPresencial: pres, incluiTelefonica: tel, nivelPrevencao: nivel, dados: {},
      criadoEm: new Date('2026-04-10T10:00:00Z'),
    });
    const ms = await bd.db.insert(monitorizacoesVisita).values([mk(true, false, null), mk(false, true, 'P2'), mk(true, true, 'P4')]).returning({ id: monitorizacoesVisita.id });
    await bd.db.insert(pedidosVisitaNaoProgramada).values({
      episodioId: e1.id, monitorizacaoId: ms[1].id, nivelPrevencao: 'P2', competenciaRequerida: 'medico', equipaSugeridaId: eq,
      tempoDeslocacaoEstMin: 10, motivoResumo: 'm', criadoEmRotulo: 'x', estado: 'pendente', criadoEm: new Date('2026-04-10T10:00:00Z'),
    });
    await bd.db.insert(indicadoresDiarios).values([
      { data: '2026-04-01', kmPoupados: '10.5' },
      { data: '2026-04-30', kmPoupados: '4.0' },
      { data: '2026-05-01', kmPoupados: '99' },
    ]);
    const s = await calcularSeccoes(bd.db, 2026, 4, AGORA);
    assert.equal(linha(s, 'admitidos_concelho:Sintra').valor.mes, 1);
    assert.equal(linha(s, 'admitidos_concelho:Amadora').valor.mes, 1);
    assert.equal(linha(s, 'admitidos_concelho:Outro').valor.mes, 0);
    assert.equal(linha(s, 'altas_concelho:Sintra').valor.mes, 1);
    assert.equal(linha(s, 'altas_concelho:Amadora').valor.mes, 0);
    assert.equal(linha(s, 'visitas_realizadas').valor.mes, 2);
    assert.equal(linha(s, 'visitas_competencia:medico').valor.mes, 1);
    assert.equal(linha(s, 'visitas_competencia:assistente_social').valor.mes, 1);
    assert.equal(linha(s, 'visitas_competencia:enfermeiro_especialista').valor.mes, 0);
    assert.equal(linha(s, 'nao_programadas:P2').valor.mes, 1);
    assert.equal(linha(s, 'nao_programadas:P4').valor.mes, 0);
    assert.equal(linha(s, 'monitorizacoes_presenciais').valor.mes, 2);
    assert.equal(linha(s, 'monitorizacoes_telefonicas').valor.mes, 2);
    assert.equal(linha(s, 'prevencao:P2').valor.mes, 1);
    assert.equal(linha(s, 'prevencao:P4').valor.mes, 1);
    assert.equal(linha(s, 'prevencao:P1').valor.mes, 0);
    assert.equal(linha(s, 'km_poupados').valor.mes, 14.5);
    assert.equal(linha(s, 'km_poupados').unidade, 'km');
    assert.equal(linha(s, 'km_poupados').valor.serie[4], 99);
    assert.equal(linha(s, 'doentes_tratados').valor.mes, 2);
  } finally {
    await bd.terminar();
  }
});

const chavesFecho = [...TIPOS_FECHO.map((t) => `altas_fecho:${t}`), 'altas_fecho:sem_tipo'];
const chavesDestino = [...DESTINOS_ALTA.map((d) => `altas_destino:${d}`), 'altas_destino:sem_destino'];

test('altas por tipo de fecho e destino somam às altas no mês, no acumulado e na série', async () => {
  const bd = await baseVazia();
  try {
    const eq = await criarEquipa(bd);
    const ep = (alta: string, o: Partial<OpcoesEp> = {}) => criarEpisodio(bd, eq, { admissao: '2026-02-01', alta, ...o });
    await ep('2026-04-02', { tipoFecho: 'alta_clinica', destino: 'csp' });
    await ep('2026-04-03', { tipoFecho: 'alta_clinica' }); // clínica sem destino
    await ep('2026-04-04', { tipoFecho: 'transferencia_hospitalar' });
    await ep('2026-04-05', { tipoFecho: 'transferencia_outra' });
    await ep('2026-04-06', { tipoFecho: 'obito' });
    await ep('2026-04-07'); // anterior ao registo: sem tipo
    // registada em abril com data de março: conta em março
    await ep('2026-03-31', { tipoFecho: 'alta_clinica', destino: 'ecci', registadaEm: new Date('2026-04-01T10:00:00Z') });
    await criarEpisodio(bd, eq, { admissao: '2026-04-01' }); // ainda internado

    const s = await calcularSeccoes(bd.db, 2026, 4, AGORA);
    const mes = (c: string) => linha(s, c).valor.mes;
    assert.equal(mes('altas'), 6);
    assert.equal(mes('altas_fecho:alta_clinica'), 2);
    assert.equal(mes('altas_fecho:transferencia_hospitalar'), 1);
    assert.equal(mes('altas_fecho:transferencia_outra'), 1);
    assert.equal(mes('altas_fecho:obito'), 1);
    assert.equal(mes('altas_fecho:sem_tipo'), 1);
    assert.equal(mes('altas_destino:csp'), 1);
    assert.equal(mes('altas_destino:ecci'), 0);
    assert.equal(mes('altas_destino:sem_destino'), 1);
    assert.equal(linha(s, 'altas_fecho:alta_clinica').valor.serie[2], 1);
    assert.equal(linha(s, 'altas_destino:ecci').valor.serie[2], 1);
    assert.equal(linha(s, 'altas_destino:ecci').valor.acumulado, 1);

    const valores = (c: string) => {
      const v = linha(s, c).valor;
      return [v.mes, v.acumulado, ...v.serie];
    };
    const somar = (chaves: string[]) =>
      chaves.map(valores).reduce((a, b) => a.map((x, i) => (x === null ? null : x + Number(b[i]))));
    assert.deepEqual(somar(chavesFecho), valores('altas'));
    assert.deepEqual(somar(chavesDestino), valores('altas_fecho:alta_clinica'));

    const producao = s.find((x) => x.chave === 'producao')!.linhas;
    const i = producao.findIndex((l) => l.chave === 'altas');
    const novas = producao.slice(i + 1, i + 1 + chavesFecho.length + chavesDestino.length);
    assert.deepEqual(novas.map((l) => l.chave), [...chavesFecho, ...chavesDestino]);
    assert.ok(novas.every((l) => l.nivel === 1 && l.unidade === 'n'));
    assert.deepEqual(novas.map((l) => l.rotulo), [
      ...TIPOS_FECHO.map((t) => `Altas – ${LABELS_TIPO_FECHO[t]}`),
      'Altas – Sem tipo de fecho',
      ...DESTINOS_ALTA.map((d) => `Destino – ${LABELS_DESTINO_ALTA[d]}`),
      'Destino – Sem destino',
    ]);
  } finally {
    await bd.terminar();
  }
});

test('seed demo: as altas históricas têm registo completo, com todos os tipos e algumas sem tipo', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararBase(bd.db, AGORA, { seedDemo: true });
    const { rows } = await bd.pool.query(`select tipo_fecho, destino_alta, origem_alta, alta_registada_por, alta_registada_em
      from episodios_uhd where id like 'hist-%'`);
    const com = rows.filter((r) => r.tipo_fecho !== null);
    assert.ok(rows.length - com.length >= 1, 'pelo menos uma sem tipo');
    assert.deepEqual([...new Set(com.map((r) => r.tipo_fecho))].sort(), [...TIPOS_FECHO].sort());
    for (const r of com) {
      assert.equal(r.origem_alta, 'manual');
      assert.ok(r.alta_registada_por);
      assert.ok(r.alta_registada_em);
      assert.equal(r.destino_alta !== null, r.tipo_fecho === 'alta_clinica');
    }
    for (const r of rows.filter((x) => x.tipo_fecho === null)) assert.equal(r.destino_alta, null);
  } finally {
    await bd.terminar();
  }
});

test('com o seed demo, cada um dos últimos 12 meses tem admitidos > 0 e altas > 0', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararBase(bd.db, AGORA, { seedDemo: true });
    const hoje = dataLisboa(AGORA);
    const total = Number(hoje.slice(0, 4)) * 12 + Number(hoje.slice(5, 7)) - 1;
    const mesesCobertos: string[] = [];
    for (let k = 0; k < 12; k++) {
      const ano = Math.floor((total - k) / 12);
      const mes = ((total - k) % 12) + 1;
      const s = await calcularSeccoes(bd.db, ano, mes, AGORA);
      const rotulo = `${ano}-${String(mes).padStart(2, '0')}`;
      assert.ok(Number(linha(s, 'admitidos').valor.mes) > 0, `admitidos em ${rotulo}`);
      assert.ok(Number(linha(s, 'altas').valor.mes) > 0, `altas em ${rotulo}`);
      assert.ok(Number(linha(s, 'referenciados').valor.mes) > 0, `referenciados em ${rotulo}`);
      assert.ok(Number(linha(s, 'visitas_realizadas').valor.mes) > 0, `visitas em ${rotulo}`);
      mesesCobertos.push(rotulo);
    }
    assert.equal(new Set(mesesCobertos).size, 12);
  } finally {
    await bd.terminar();
  }
});

test('o seed demo carrega o histórico com episódios com alta, recusas e pedidos, sem nomes ou processos repetidos', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararBase(bd.db, AGORA, { seedDemo: true });
    const r = await bd.pool.query(`select
      (select count(*)::int from episodios_uhd where estado = 'alta_concluida' and data_alta is not null) as altas,
      (select count(*)::int from registos_recusa) as recusas,
      (select count(*)::int from pedidos_visita_nao_programada) as pedidos`);
    assert.ok(r.rows[0].altas >= 36 && r.rows[0].altas <= 44, `episódios com alta: ${r.rows[0].altas}`);
    assert.ok(r.rows[0].recusas > 6);
    assert.ok(r.rows[0].pedidos > 0);
    const nomes = (await bd.pool.query('select nome from doentes')).rows.map((x) => x.nome);
    assert.equal(new Set(nomes).size, nomes.length, 'nomes únicos');
    const proc = (await bd.pool.query('select processo from doentes')).rows.map((x) => x.processo);
    assert.equal(new Set(proc).size, proc.length, 'processos únicos');
  } finally {
    await bd.terminar();
  }
});

test('seed demo: o histórico não cai em hoje (visitas e admissões históricas ficam antes de hoje)', async () => {
  const bd = await criarBaseTeste();
  try {
    await prepararBase(bd.db, AGORA, { seedDemo: true });
    const hoje = dataLisboa(AGORA);
    const r = await bd.pool.query(
      `select
        (select count(*)::int from visitas where id like 'hist-%' and data >= $1) as visitas,
        (select count(*)::int from episodios_uhd where id like 'hist-%' and (data_admissao >= $1 or data_alta >= $1)) as episodios`,
      [hoje]
    );
    assert.equal(r.rows[0].visitas, 0);
    assert.equal(r.rows[0].episodios, 0);
  } finally {
    await bd.terminar();
  }
});

test('episódio de 2025-12-28 a 2026-01-03: dias repartidos pelos anos e o acumulado de 2026 só conta os de 2026', async () => {
  const bd = await baseVazia();
  try {
    await criarEpisodio(bd, await criarEquipa(bd), { admissao: '2025-12-28', alta: '2026-01-03' });
    const s26 = await calcularSeccoes(bd.db, 2026, 1, AGORA);
    const l26 = linha(s26, 'dias_internamento');
    assert.equal(l26.valor.mes, 2); // 1 e 2 de janeiro (a alta, dia 3, não conta)
    assert.equal(l26.valor.acumulado, 2);
    assert.equal(linha(s26, 'altas').valor.mes, 1);
    assert.equal(linha(s26, 'admitidos').valor.mes, 0);
    assert.equal(linha(s26, 'admitidos').valor.acumulado, 0);
    const s25 = await calcularSeccoes(bd.db, 2025, 12, AGORA);
    const l25 = linha(s25, 'dias_internamento');
    assert.equal(l25.valor.mes, 4); // 28 a 31 de dezembro
    assert.equal(l25.valor.acumulado, 4);
    assert.equal(linha(s25, 'admitidos').valor.mes, 1);
    assert.equal(linha(s25, 'altas').valor.acumulado, 0);
    assert.equal(linha(s25, 'internados_fim').valor.mes, 1);
  } finally {
    await bd.terminar();
  }
});

test('a série jan–dez soma o acumulado de dezembro (altas, referenciados, visitas_realizadas)', async () => {
  const bd = await baseVazia();
  try {
    const eq = await criarEquipa(bd);
    const e1 = await criarEpisodio(bd, eq, { admissao: '2026-01-10', alta: '2026-02-05' });
    const e2 = await criarEpisodio(bd, eq, { admissao: '2026-05-02', alta: '2026-05-20' });
    const e3 = await criarEpisodio(bd, eq, { admissao: '2026-11-25', alta: '2026-12-30' });
    await criarEpisodio(bd, eq, { admissao: '2026-08-01' }); // ainda internado: sem alta
    for (const d of ['2026-03-20T10:00:00Z', '2026-03-25T10:00:00Z', '2026-07-01T10:00:00Z', '2026-12-31T10:00:00Z']) {
      await criarCandidato(bd, new Date(d));
    }
    await bd.db.insert(visitas).values(
      [
        [e1.id, '2026-01-11'], [e1.id, '2026-01-12'], [e1.id, '2026-02-01'],
        [e2.id, '2026-05-03'], [e3.id, '2026-11-26'], [e3.id, '2026-12-05'], [e3.id, '2026-12-06'],
      ].map(([episodioId, data], n) => ({
        episodioId: episodioId!, data: data!, ordemNaRota: n, tempoPrevistoMin: 30, concluida: true, atrasoAcumuladoMin: 0,
      }))
    );
    const s = await calcularSeccoes(bd.db, 2026, 12, AGORA);
    for (const ch of ['altas', 'referenciados', 'visitas_realizadas']) {
      const l = linha(s, ch);
      const soma = l.valor.serie.reduce<number>((a, v) => a + (v ?? 0), 0);
      assert.ok(soma > 0, ch);
      assert.equal(soma, l.valor.acumulado, ch);
    }
    assert.equal(linha(s, 'altas').valor.acumulado, 3);
    assert.equal(linha(s, 'referenciados').valor.acumulado, 4);
    assert.equal(linha(s, 'visitas_realizadas').valor.acumulado, 7);
  } finally {
    await bd.terminar();
  }
});

test('indicadores da norma: contas feitas à mão num mês fictício', async () => {
  const bd = await baseVazia();
  try {
    const eq1 = await criarEquipa(bd);
    // Quatro altas em abril: uma reinternada aos 10 dias, uma aos 60, uma sem regresso e um óbito.
    const a = await criarEpisodio(bd, eq1, { admissao: '2026-04-01', alta: '2026-04-05', tipoFecho: 'alta_clinica', destino: 'csp' });
    await criarEpisodio(bd, eq1, { admissao: '2026-04-15', alta: null, doenteId: a.doenteId });
    const b = await criarEpisodio(bd, eq1, { admissao: '2026-04-02', alta: '2026-04-10', tipoFecho: 'alta_clinica', destino: 'csp' });
    await criarEpisodio(bd, eq1, { admissao: '2026-06-09', alta: null, doenteId: b.doenteId });
    const c = await criarEpisodio(bd, eq1, { admissao: '2026-04-03', alta: '2026-04-12', tipoFecho: 'transferencia_hospitalar' });
    await criarEpisodio(bd, eq1, { admissao: '2026-04-04', alta: '2026-04-20', tipoFecho: 'obito' });
    // Idas: 71 h depois das 0h de 3 de abril (Lisboa) e 73 h depois.
    const ida = { episodioId: c.id, causa: 'x', autorNome: 'y' };
    await bd.db.insert(idasSu).values([
      { ...ida, saiuEm: new Date('2026-04-05T22:00:00Z'), criadoEm: AGORA },
      { ...ida, saiuEm: new Date('2026-04-06T00:00:00Z'), criadoEm: AGORA },
      { ...ida, saiuEm: new Date('2026-05-02T00:00:00Z'), criadoEm: AGORA },
    ]);
    // Rastreio: um a tempo, outro às 25 h. Cinco admissões em abril.
    const r = { emRisco: false, autorNome: 'y' };
    await bd.db.insert(rastreiosNutricionais).values([
      { ...r, episodioId: a.id, criadoEm: new Date('2026-04-01T20:00:00Z') },
      { ...r, episodioId: b.id, criadoEm: new Date('2026-04-03T00:00:00Z') },
    ]);
    await bd.db.insert(respostasSatisfacao).values([
      ...[5, 4, 4, 5, 3].map((nota) => ({ mes: '2026-04-01', respondente: 'doente' as const, nota })),
      ...[1, 1, 1, 1].map((nota) => ({ mes: '2026-04-01', respondente: 'cuidador' as const, nota })),
    ]);
    const s = await bd.db.transaction((tx) => calcularSeccoes(tx, 2026, 4, AGORA));
    const v = (k: string) => linha(s, `norma:${k}`).valor.mes;
    assert.deepEqual([v('reinternamento_30'), v('reinternamento_30_n')], [33.3, 3]);
    assert.deepEqual([v('reinternamento_90'), v('reinternamento_180')], [66.7, 66.7]);
    assert.deepEqual([v('idas_su'), v('idas_su_antes72'), v('idas_su_depois72')], [2, 1, 1]);
    assert.deepEqual([v('obitos'), v('obitos_n')], [25, 4]);
    assert.deepEqual([v('nutricao'), v('nutricao_n')], [20, 5]);
    assert.deepEqual([v('satisfacao_doente'), v('satisfacao_doente_n')], [4.2, 5]);
    // Com quatro respostas não se mostra a média.
    assert.deepEqual([v('satisfacao_cuidador'), v('satisfacao_cuidador_n')], [null, 4]);
    // Sem altas, «sem dados» e não 0%.
    assert.equal(linha(s, 'norma:reinternamento_30').valor.serie[0], null);
    assert.equal(linha(s, 'norma:obitos').valor.serie[0], null);
    // A 20 de abril ainda não passaram 30 dias sobre nenhuma alta.
    const cedo = await bd.db.transaction((tx) => calcularSeccoes(tx, 2026, 4, new Date('2026-04-20T12:00:00Z')));
    assert.equal(linha(cedo, 'norma:reinternamento_30').valor.mes, null);
  } finally {
    await bd.terminar();
  }
});
