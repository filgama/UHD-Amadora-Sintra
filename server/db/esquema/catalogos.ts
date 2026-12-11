import { integer, pgTable, text } from 'drizzle-orm/pg-core';

// Populados pela migração (dados de referência, não editáveis pela aplicação).
export const motivosIncumprimento = pgTable('motivos_incumprimento', {
  codigo: text('codigo').primaryKey(),
  descricao: text('descricao').notNull(),
  ordem: integer('ordem').notNull(),
});

export const tiposProcedimento = pgTable('tipos_procedimento', {
  codigo: text('codigo').primaryKey(),
  descricao: text('descricao').notNull(),
});
