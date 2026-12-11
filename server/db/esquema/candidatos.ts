import { bigint, boolean, check, index, integer, pgEnum, pgTable, primaryKey, text, time } from 'drizzle-orm/pg-core';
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
