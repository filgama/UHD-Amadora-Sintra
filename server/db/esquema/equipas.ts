import { bigint, boolean, check, doublePrecision, index, integer, pgEnum, pgTable, primaryKey, text, time } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { chavePrimaria, colunasAuditoria, competenciaClinica } from './comum';

export const turnoEquipa = pgEnum('turno_equipa', ['Manha', 'Tarde']);

export const equipas = pgTable(
  'equipas',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    nome: text('nome').notNull(),
    viatura: text('viatura').notNull(),
    turno: turnoEquipa('turno').notNull(),
    horaSaida: time('hora_saida').notNull(),
    horaFimTurno: time('hora_fim_turno').notNull(),
    ativa: boolean('ativa').notNull(),
    telefone: text('telefone').notNull(),
    ultimaLat: doublePrecision('ultima_lat').notNull(),
    ultimaLon: doublePrecision('ultima_lon').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('equipas_nome', sql`length(trim(${t.nome})) > 0`),
    check('equipas_ultima_lat', sql`${t.ultimaLat} between -90 and 90`),
    check('equipas_ultima_lon', sql`${t.ultimaLon} between -180 and 180`),
  ]
);

export const equipaMembros = pgTable(
  'equipa_membros',
  {
    id: chavePrimaria(),
    equipaId: text('equipa_id')
      .notNull()
      .references(() => equipas.id, { onDelete: 'cascade' }),
    ordem: integer('ordem').notNull(),
    nome: text('nome').notNull(),
    utilizadorId: text('utilizador_id').references(() => utilizadores.id),
  },
  (t) => [index('equipa_membros_equipa_ordem').on(t.equipaId, t.ordem)]
);

export const equipaCompetencias = pgTable(
  'equipa_competencias',
  {
    equipaId: text('equipa_id')
      .notNull()
      .references(() => equipas.id, { onDelete: 'cascade' }),
    competencia: competenciaClinica('competencia').notNull(),
    ordem: integer('ordem').notNull(),
  },
  (t) => [primaryKey({ columns: [t.equipaId, t.competencia] })]
);
