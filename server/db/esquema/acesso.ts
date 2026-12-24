import { type AnyPgColumn, boolean, index, integer, json, pgTable, primaryKey, text, timestamp, varchar } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { chavePrimaria, colunasAuditoria, roleUtilizador } from './comum';

export const utilizadores = pgTable('utilizadores', {
  id: chavePrimaria(),
  nome: text('nome').notNull(),
  cargo: text('cargo').notNull(),
  upn: text('upn').notNull().unique(),
  samAccountName: text('sam_account_name').notNull().unique(),
  numeroMecanografico: text('numero_mecanografico').notNull().unique(),
  role: roleUtilizador('role').notNull(),
  ...colunasAuditoria((): AnyPgColumn => utilizadores.id),
});

export const utilizadorGruposAd = pgTable(
  'utilizador_grupos_ad',
  {
    utilizadorId: text('utilizador_id')
      .notNull()
      .references(() => utilizadores.id, { onDelete: 'cascade' }),
    grupoAd: text('grupo_ad').notNull(),
    ordem: integer('ordem').notNull(),
  },
  (t) => [primaryKey({ columns: [t.utilizadorId, t.grupoAd] })]
);

/**
 * Esquema exigido pelo connect-pg-simple (gerido pela biblioteca; `sess` é a única exceção técnica ao JSON).
 * As colunas do bloqueio ficam fora de `sess` de propósito: a biblioteca reescreve `sess` inteiro no fim de cada
 * pedido, e um pedido antigo apagaria o bloqueio ou o número de tentativas. Não mexe nas outras colunas.
 */
export const sessoes = pgTable(
  'sessoes',
  {
    sid: varchar('sid').primaryKey(),
    sess: json('sess').notNull(),
    expire: timestamp('expire', { precision: 6 }).notNull(),
    /** Ecrã bloqueado: só responde aos pedidos de sessão. */
    bloqueada: boolean('bloqueada').notNull().default(false),
    /** `sal:hash` (scrypt) do PIN escolhido para esta sessão; nunca o PIN. */
    pinHash: text('pin_hash'),
    /** Tentativas de PIN falhadas seguidas. */
    pinFalhas: integer('pin_falhas').notNull().default(0),
  },
  (t) => [index('idx_sessoes_expire').on(t.expire)]
);

export const auditoriaAcessos = pgTable('auditoria_acessos', {
  id: chavePrimaria(),
  utilizadorId: text('utilizador_id').references(() => utilizadores.id),
  acao: text('acao').notNull(),
  entidade: text('entidade'),
  entidadeId: text('entidade_id'),
  ip: text('ip'),
  em: timestamp('em', { withTimezone: true }).notNull().default(sql`now()`),
});

export const comandosProcessados = pgTable('comandos_processados', {
  idComando: text('id_comando').primaryKey(),
  nome: text('nome').notNull(),
  utilizadorId: text('utilizador_id').references(() => utilizadores.id),
  processadoEm: timestamp('processado_em', { withTimezone: true }).notNull().default(sql`now()`),
});
