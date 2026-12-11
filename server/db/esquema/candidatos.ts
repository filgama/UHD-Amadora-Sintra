import { bigint, boolean, check, doublePrecision, index, integer, pgEnum, pgTable, primaryKey, text, time, timestamp } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { motivosIncumprimento, tiposProcedimento } from './catalogos';
import { chavePrimaria, colunasAuditoria, competenciaClinica } from './comum';
import { doentes, moradasInternamento } from './doentes';

export const estadoTriagem = pgEnum('estado_triagem', ['pendente', 'admitido', 'recusado']);
export const tipoHl7 = pgEnum('tipo_hl7', ['ADT^A04', 'ADT^A08', 'ORU^R01']);

export const candidatosSu = pgTable(
  'candidatos_su',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    doenteId: text('doente_id')
      .notNull()
      .references(() => doentes.id),
    moradaId: text('morada_id')
      .notNull()
      .references(() => moradasInternamento.id),
    diagnostico: text('diagnostico').notNull(),
    codigoDiagnostico: text('codigo_diagnostico').notNull(),
    criterioExclusaoAbsoluta: text('criterio_exclusao_absoluta'),
    janelaInicio: time('janela_inicio').notNull(),
    janelaFim: time('janela_fim').notNull(),
    competenciaNecessaria: competenciaClinica('competencia_necessaria').notNull(),
    duracaoVisitaMin: integer('duracao_visita_min').notNull(),
    estadoTriagem: estadoTriagem('estado_triagem').notNull(),
    motivoRecusa: text('motivo_recusa').references(() => motivosIncumprimento.codigo),
    // Validação humana
    cuidador24h: boolean('cuidador_24h').notNull(),
    condicoesHabitacao: boolean('condicoes_habitacao').notNull(),
    consentimentoInformado: boolean('consentimento_informado').notNull(),
    contactoValidado: boolean('contacto_validado').notNull(),
    telefoneContacto: text('telefone_contacto').notNull(),
    observacoesValidacao: text('observacoes_validacao').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('candidatos_su_duracao', sql`${t.duracaoVisitaMin} > 0`),
    index('candidatos_su_doente').on(t.doenteId),
  ]
);

export const candidatoProcedimentos = pgTable(
  'candidato_procedimentos',
  {
    candidatoId: text('candidato_id')
      .notNull()
      .references(() => candidatosSu.id, { onDelete: 'cascade' }),
    procedimento: text('procedimento')
      .notNull()
      .references(() => tiposProcedimento.codigo),
    ordem: integer('ordem').notNull(),
  },
  (t) => [primaryKey({ columns: [t.candidatoId, t.procedimento] })]
);

export const candidatoValidacoesPersonalizadas = pgTable(
  'candidato_validacoes_personalizadas',
  {
    candidatoId: text('candidato_id')
      .notNull()
      .references(() => candidatosSu.id, { onDelete: 'cascade' }),
    chave: text('chave').notNull(),
    ordem: integer('ordem').notNull(),
    valor: boolean('valor').notNull(),
  },
  (t) => [primaryKey({ columns: [t.candidatoId, t.chave] })]
);

export const mensagensHl7 = pgTable('mensagens_hl7', {
  id: chavePrimaria(),
  candidatoId: text('candidato_id')
    .notNull()
    .unique()
    .references(() => candidatosSu.id, { onDelete: 'cascade' }),
  tipo: tipoHl7('tipo').notNull(),
  hora: time('hora').notNull(),
  bruto: text('bruto').notNull(),
});

/**
 * Histórico (só acrescenta). `registado_em_rotulo` é o texto do domínio (ex. "08:12", "Hoje 09:30");
 * `registado_em` é o instante de gravação, usado para ordenar. Os sinais atuais são a última linha.
 * `episodio_id` ganha a FK para `episodios_uhd` na Task 5.
 */
export const sinaisVitais = pgTable(
  'sinais_vitais',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    doenteId: text('doente_id')
      .notNull()
      .references(() => doentes.id),
    candidatoId: text('candidato_id').references(() => candidatosSu.id, { onDelete: 'set null' }),
    episodioId: text('episodio_id'),
    pas: integer('pas').notNull(),
    pad: integer('pad').notNull(),
    fc: integer('fc').notNull(),
    spo2: integer('spo2').notNull(),
    temp: doublePrecision('temp').notNull(),
    lactato: doublePrecision('lactato'),
    pcr: doublePrecision('pcr'),
    registadoEmRotulo: text('registado_em_rotulo').notNull(),
    registadoEm: timestamp('registado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('sinais_vitais_pas', sql`${t.pas} between 40 and 300`),
    check('sinais_vitais_pad', sql`${t.pad} between 20 and 200`),
    check('sinais_vitais_fc', sql`${t.fc} between 20 and 250`),
    check('sinais_vitais_spo2', sql`${t.spo2} between 50 and 100`),
    check('sinais_vitais_temp', sql`${t.temp} between 30 and 45`),
    index('sinais_vitais_doente').on(t.doenteId, t.registadoEm),
    index('sinais_vitais_candidato').on(t.candidatoId, t.registadoEm),
    index('sinais_vitais_episodio').on(t.episodioId, t.registadoEm),
  ]
);
