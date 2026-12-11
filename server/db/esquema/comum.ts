import { sql } from 'drizzle-orm';
import { integer, pgEnum, text, timestamp, type AnyPgColumn } from 'drizzle-orm/pg-core';

export const roleUtilizador = pgEnum('role_utilizador', [
  'enfermeiro_uhd',
  'medico_uhd',
  'direcao_clinica',
  'informatica_it',
]);

export const competenciaClinica = pgEnum('competencia_clinica', [
  'enfermeiro_especialista',
  'medico',
  'assistente_social',
]);

export const sexoDoente = pgEnum('sexo_doente', ['M', 'F']);

export const chavePrimaria = () => text('id').primaryKey().default(sql`gen_random_uuid()::text`);

/** Colunas comuns às tabelas editáveis. `utilizadorId` aponta para `utilizadores.id`. */
export function colunasAuditoria(utilizadorId: () => AnyPgColumn) {
  return {
    versao: integer('versao').notNull().default(1),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).notNull().defaultNow(),
    criadoPor: text('criado_por').references(utilizadorId),
    atualizadoPor: text('atualizado_por').references(utilizadorId),
  };
}
