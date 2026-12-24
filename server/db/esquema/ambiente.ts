import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable } from 'drizzle-orm/pg-core';

/** Uma só linha: se esta base é de treino ou real. Escreve-se no primeiro arranque e não muda. */
export const ambienteBase = pgTable(
  'ambiente_base',
  {
    id: integer('id').primaryKey().default(1),
    treino: boolean('treino').notNull(),
  },
  (t) => [check('ambiente_base_uma_linha', sql`${t.id} = 1`)]
);
