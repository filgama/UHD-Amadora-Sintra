import { bigint, boolean, check, date, index, numeric, pgEnum, pgTable, text, time, timestamp, integer, unique } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { chavePrimaria, colunasAuditoria } from './comum';
import { episodiosUhd } from './episodios';
import { equipas } from './equipas';

export const estadoAmostra = pgEnum('estado_amostra', ['em_colheita', 'em_transporte', 'entregue_laboratorio']);
export const estadoEquipamento = pgEnum('estado_equipamento', ['em_domicilio', 'recolhido', 'higienizacao_qa', 'pronto']);

/** `nomeDoente` não é guardado: deriva de episódio → doente. `colhida_em` é o instante (epoch ms no domínio). */
export const amostrasBiologicas = pgTable(
  'amostras_biologicas',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    episodioId: text('episodio_id')
      .notNull()
      .references(() => episodiosUhd.id),
    equipaId: text('equipa_id')
      .notNull()
      .references(() => equipas.id),
    tipoAnalise: text('tipo_analise').notNull(),
    refrigerada: boolean('refrigerada').notNull(),
    colhidaEm: timestamp('colhida_em', { withTimezone: true }).notNull(),
    limiteEstabilidadeMin: integer('limite_estabilidade_min').notNull(),
    estado: estadoAmostra('estado').notNull(),
    entregueEm: time('entregue_em'),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('amostras_limite', sql`${t.limiteEstabilidadeMin} > 0`),
    index('amostras_episodio').on(t.episodioId),
    index('amostras_equipa').on(t.equipaId),
  ]
);

/** `ultima_atualizacao_rotulo` é o texto do domínio (ex. "Hoje 07:30"). `nomeDoente` deriva de episódio → doente. */
export const equipamentos = pgTable(
  'equipamentos',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    codigoPatrimonio: text('codigo_patrimonio').notNull().unique(),
    nome: text('nome').notNull(),
    episodioId: text('episodio_id').references(() => episodiosUhd.id),
    equipaId: text('equipa_id').references(() => equipas.id),
    estado: estadoEquipamento('estado').notNull(),
    ultimaAtualizacaoRotulo: text('ultima_atualizacao_rotulo').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [index('equipamentos_episodio').on(t.episodioId)]
);

/** Uma linha por item da mala já tocado no dia (`verificado` pode ser false: o domínio guarda `false` explícito). */
export const malaVerificacoes = pgTable(
  'mala_verificacoes',
  {
    id: chavePrimaria(),
    data: date('data').notNull(),
    itemChave: text('item_chave').notNull(),
    verificado: boolean('verificado').notNull(),
    verificadoPor: text('verificado_por').references(() => utilizadores.id),
    verificadoEm: timestamp('verificado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('mala_verificacoes_data_item').on(t.data, t.itemChave)]
);

export const indicadoresDiarios = pgTable('indicadores_diarios', {
  data: date('data').primaryKey(),
  kmPoupados: numeric('km_poupados', { precision: 8, scale: 1 }).notNull(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
  atualizadoPor: text('atualizado_por').references(() => utilizadores.id),
});
