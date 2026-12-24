import { bigint, boolean, check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { ESTADOS_ALERGIAS, ESTADOS_LIMITES, ESTADOS_TRANSPORTE, RESPOSTAS_REGRESSO } from '../../../shared/ficha';
import { utilizadores } from './acesso';
import { chavePrimaria, colunasAuditoria } from './comum';
import { doentes } from './doentes';
import { destinoAlta, episodiosUhd, tipoTransporteAdmissao } from './episodios';
import { equipas } from './equipas';

export const estadoAlergias = pgEnum('estado_alergias', ESTADOS_ALERGIAS);
export const estadoLimites = pgEnum('estado_limites', ESTADOS_LIMITES);
export const respostaRegresso = pgEnum('resposta_regresso', RESPOSTAS_REGRESSO);
export const estadoTransporte = pgEnum('estado_transporte', ESTADOS_TRANSPORTE);

const autoria = () => ({
  autorId: text('autor_id').references(() => utilizadores.id, { onDelete: 'set null' }),
  autorNome: text('autor_nome').notNull(),
  criadoEm: timestamp('criado_em', { withTimezone: true }).notNull(),
});
const doEpisodio = () =>
  text('episodio_id')
    .notNull()
    .references(() => episodiosUhd.id, { onDelete: 'cascade' });

/** Histórico (só acrescenta): vale a linha de maior `versao`. É do doente e passa para o internamento seguinte. */
export const alergiasDoente = pgTable(
  'alergias_doente',
  {
    id: chavePrimaria(),
    doenteId: text('doente_id')
      .notNull()
      .references(() => doentes.id, { onDelete: 'cascade' }),
    versao: integer('versao').notNull(),
    estado: estadoAlergias('estado').notNull(),
    itens: jsonb('itens').notNull().$type<{ substancia: string; reacao: string }[]>(),
    ...autoria(),
  },
  (t) => [
    unique('alergias_doente_versao').on(t.doenteId, t.versao),
    check('alergias_doente_itens', sql`(${t.estado} = 'com_alergias') = (jsonb_array_length(${t.itens}) > 0)`),
  ]
);

/** Histórico (só acrescenta): vale a linha de maior `versao`. */
export const planosCuidados = pgTable(
  'planos_cuidados',
  {
    id: chavePrimaria(),
    episodioId: doEpisodio(),
    versao: integer('versao').notNull(),
    problemas: text('problemas').notNull(),
    objetivos: text('objetivos').notNull(),
    criteriosAlta: text('criterios_alta').notNull(),
    destinoPrevisto: destinoAlta('destino_previsto'),
    previsaoAlta: date('previsao_alta'),
    ...autoria(),
  },
  (t) => [unique('planos_cuidados_versao').on(t.episodioId, t.versao)]
);

/** Plano se piorar. Histórico (só acrescenta): vale a linha de maior `versao`. */
export const planosEscalada = pgTable(
  'planos_escalada',
  {
    id: chavePrimaria(),
    episodioId: doEpisodio(),
    versao: integer('versao').notNull(),
    sinaisAlarme: text('sinais_alarme').notNull(),
    oQueFazer: text('o_que_fazer').notNull(),
    contacto: text('contacto').notNull(),
    desejos: text('desejos').notNull(),
    aceitaRegresso: respostaRegresso('aceita_regresso').notNull(),
    limites: estadoLimites('limites').notNull(),
    limitesTexto: text('limites_texto').notNull(),
    limitesPor: text('limites_por'),
    limitesEm: timestamp('limites_em', { withTimezone: true }),
    ...autoria(),
  },
  (t) => [
    unique('planos_escalada_versao').on(t.episodioId, t.versao),
    check('planos_escalada_limites_autor', sql`${t.limites} = 'por_definir' or (${t.limitesPor} is not null and ${t.limitesEm} is not null)`),
  ]
);

/** Uma por dia. Depois de fechada não muda. */
export const reunioes = pgTable('reunioes', {
  id: chavePrimaria(),
  data: date('data').notNull().unique(),
  presentes: text('presentes').notNull(),
  iniciadaPor: text('iniciada_por').notNull(),
  iniciadaEm: timestamp('iniciada_em', { withTimezone: true }).notNull(),
  fechadaPor: text('fechada_por'),
  fechadaEm: timestamp('fechada_em', { withTimezone: true }),
  semDecisao: jsonb('sem_decisao').notNull().$type<string[]>(),
  ...colunasAuditoria(() => utilizadores.id),
});

/** Só acrescenta: a decisão de um dia é a última linha desse dia. */
export const reuniaoDecisoes = pgTable(
  'reuniao_decisoes',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    reuniaoId: text('reuniao_id')
      .notNull()
      .references(() => reunioes.id),
    episodioId: doEpisodio(),
    data: date('data').notNull(),
    visita: boolean('visita').notNull(),
    motivo: text('motivo'),
    emAlerta: boolean('em_alerta').notNull(),
    equipaId: text('equipa_id').references(() => equipas.id),
    previsaoAlta: date('previsao_alta'),
    nota: text('nota'),
    depoisDeFechada: boolean('depois_de_fechada').notNull(),
    ...autoria(),
  },
  (t) => [
    check('reuniao_decisoes_motivo', sql`${t.visita} or ${t.motivo} is not null`),
    index('reuniao_decisoes_episodio').on(t.episodioId, t.data),
  ]
);

export const tarefas = pgTable(
  'tarefas',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    episodioId: text('episodio_id').references(() => episodiosUhd.id, { onDelete: 'cascade' }),
    texto: text('texto').notNull(),
    responsavel: text('responsavel').notNull(),
    prazo: date('prazo'),
    autorId: text('autor_id').references(() => utilizadores.id, { onDelete: 'set null' }),
    autorNome: text('autor_nome').notNull(),
    concluidaPor: text('concluida_por'),
    concluidaEm: timestamp('concluida_em', { withTimezone: true }),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('tarefas_conclusao', sql`(${t.concluidaPor} is null) = (${t.concluidaEm} is null)`),
    index('tarefas_episodio').on(t.episodioId),
  ]
);

export const pedidosTransporte = pgTable(
  'pedidos_transporte',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    episodioId: doEpisodio(),
    motivo: text('motivo').notNull(),
    destino: text('destino').notNull(),
    tipo: tipoTransporteAdmissao('tipo').notNull(),
    urgente: boolean('urgente').notNull(),
    estado: estadoTransporte('estado').notNull(),
    /** Quem mudou o estado e quando, do primeiro para o último. */
    passos: jsonb('passos').notNull().$type<{ estado: (typeof ESTADOS_TRANSPORTE)[number]; por: string; em: string }[]>(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [index('pedidos_transporte_episodio').on(t.episodioId)]
);

/** Idas não programadas à urgência. Só acrescenta; a volta a casa preenche-se uma vez. */
export const idasSu = pgTable(
  'idas_su',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    episodioId: doEpisodio(),
    /** Hora de saída de casa. */
    saiuEm: timestamp('saiu_em', { withTimezone: true }).notNull(),
    causa: text('causa').notNull(),
    voltouEm: timestamp('voltou_em', { withTimezone: true }),
    voltouPor: text('voltou_por'),
    ...autoria(),
  },
  (t) => [
    check('idas_su_volta', sql`(${t.voltouEm} is null) = (${t.voltouPor} is null)`),
    index('idas_su_episodio').on(t.episodioId),
  ]
);

/** Só acrescenta: vale o último. */
export const rastreiosNutricionais = pgTable(
  'rastreios_nutricionais',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    episodioId: doEpisodio(),
    emRisco: boolean('em_risco').notNull(),
    ...autoria(),
  },
  (t) => [index('rastreios_nutricionais_episodio').on(t.episodioId)]
);

/** Anónima de propósito: sem doente, sem autor e sem dia, só o mês. */
export const respostasSatisfacao = pgTable(
  'respostas_satisfacao',
  {
    id: chavePrimaria(),
    mes: date('mes').notNull(),
    respondente: text('respondente', { enum: ['doente', 'cuidador'] }).notNull(),
    nota: integer('nota').notNull(),
  },
  (t) => [
    check('respostas_satisfacao_mes', sql`extract(day from ${t.mes}) = 1`),
    check('respostas_satisfacao_respondente', sql`${t.respondente} in ('doente', 'cuidador')`),
    check('respostas_satisfacao_nota', sql`${t.nota} between 1 and 5`),
  ]
);
