import { boolean, check, doublePrecision, foreignKey, index, integer, primaryKey, text, pgTable, uniqueIndex, bigint, timestamp } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { chavePrimaria, colunasAuditoria } from './comum';

/**
 * Versões da política de elegibilidade (histórico completo). `id` é o `policyId` do domínio
 * (ex. "DGS-HD-2025.1", "HFF-UHD-2026.2"); só uma linha pode ter `ativa = true`.
 * `atualizado_por_rotulo`/`atualizado_em_rotulo` são texto livre do domínio, distintos das colunas de auditoria.
 */
export const politicasElegibilidade = pgTable(
  'politicas_elegibilidade',
  {
    id: text('id').primaryKey(),
    ativa: boolean('ativa').notNull(),
    nome: text('nome').notNull(),
    normaReferencia: text('norma_referencia').notNull(),
    atualizadoPorRotulo: text('atualizado_por_rotulo').notNull(),
    atualizadoEmRotulo: text('atualizado_em_rotulo').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    uniqueIndex('politicas_elegibilidade_uma_ativa').on(t.ativa).where(sql`${t.ativa}`),
    check('politicas_elegibilidade_id', sql`length(trim(${t.id})) > 0`),
  ]
);

/** Critérios de uma versão da política (o `id` do critério repete-se entre versões). `ordem` preserva a ordem do domínio. */
export const criteriosElegibilidade = pgTable(
  'criterios_elegibilidade',
  {
    politicaId: text('politica_id')
      .notNull()
      .references(() => politicasElegibilidade.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    ordem: integer('ordem').notNull(),
    categoria: text('categoria').notNull(),
    label: text('label').notNull(),
    descricao: text('descricao').notNull(),
    parametro: text('parametro').notNull(),
    operador: text('operador').notNull(),
    valorMin: doublePrecision('valor_min'),
    valorMax: doublePrecision('valor_max'),
    unidade: text('unidade'),
    severidadeFalha: text('severidade_falha').notNull(),
    ativo: boolean('ativo').notNull(),
    origem: text('origem').notNull(),
  },
  (t) => [
    primaryKey({ name: 'criterios_elegibilidade_pk', columns: [t.politicaId, t.id] }),
    uniqueIndex('criterios_elegibilidade_ordem').on(t.politicaId, t.ordem),
    check('criterios_elegibilidade_categoria', sql`${t.categoria} in ('diagnostico','estabilidade','geografia','idade','social')`),
    check(
      'criterios_elegibilidade_parametro',
      sql`${t.parametro} in ('idade','pas','fc','spo2','temp','lactato','pcr','tempo_conducao','concelho','diagnostico_lista','exclusao_absoluta','geocoder_pin','validacao_social','checklist_personalizado')`
    ),
    check('criterios_elegibilidade_operador', sql`${t.operador} in ('>=','<=','entre','pertence','obrigatorio')`),
    check('criterios_elegibilidade_severidade', sql`${t.severidadeFalha} in ('exclusao','validacao')`),
    check('criterios_elegibilidade_origem', sql`${t.origem} in ('dgs','hospital')`),
    check('criterios_elegibilidade_ordem_positiva', sql`${t.ordem} >= 0`),
    check(
      'criterios_elegibilidade_intervalo',
      sql`${t.valorMin} is null or ${t.valorMax} is null or ${t.valorMin} <= ${t.valorMax}`
    ),
  ]
);

export const criterioValoresPermitidos = pgTable(
  'criterio_valores_permitidos',
  {
    politicaId: text('politica_id').notNull(),
    criterioId: text('criterio_id').notNull(),
    ordem: integer('ordem').notNull(),
    valor: text('valor').notNull(),
  },
  (t) => [
    primaryKey({ name: 'criterio_valores_permitidos_pk', columns: [t.politicaId, t.criterioId, t.ordem] }),
    foreignKey({
      name: 'criterio_valores_permitidos_criterio_fk',
      columns: [t.politicaId, t.criterioId],
      foreignColumns: [criteriosElegibilidade.politicaId, criteriosElegibilidade.id],
    }).onDelete('cascade'),
    check('criterio_valores_permitidos_ordem', sql`${t.ordem} >= 0`),
  ]
);

export const diagnosticosElegiveis = pgTable(
  'diagnosticos_elegiveis',
  {
    politicaId: text('politica_id')
      .notNull()
      .references(() => politicasElegibilidade.id, { onDelete: 'cascade' }),
    codigo: text('codigo').notNull(),
    ordem: integer('ordem').notNull(),
    nome: text('nome').notNull(),
  },
  (t) => [
    primaryKey({ name: 'diagnosticos_elegiveis_pk', columns: [t.politicaId, t.codigo] }),
    uniqueIndex('diagnosticos_elegiveis_ordem').on(t.politicaId, t.ordem),
    check('diagnosticos_elegiveis_ordem_positiva', sql`${t.ordem} >= 0`),
  ]
);

/**
 * Registo append-only das publicações. `versao_politica` é o `policyId` publicado (campo `versao` do domínio);
 * `timestamp_rotulo` é o texto "DD/MM, HH:MM" gerado por `aplicarAlteracaoPolitica` (não é ISO).
 * Sem `versao`/`atualizado_*`: nunca se edita.
 */
export const auditoriaPolitica = pgTable(
  'auditoria_politica',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    versaoPolitica: text('versao_politica').notNull(),
    autorNome: text('autor_nome').notNull(),
    autorCargo: text('autor_cargo').notNull(),
    timestampRotulo: text('timestamp_rotulo').notNull(),
    resumoAlteracao: text('resumo_alteracao').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    criadoPor: text('criado_por').references(() => utilizadores.id),
  },
  (t) => [index('auditoria_politica_ordem').on(t.ordemInsercao)]
);
