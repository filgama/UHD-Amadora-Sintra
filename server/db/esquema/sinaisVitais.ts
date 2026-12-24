import { bigint, check, doublePrecision, index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { chavePrimaria } from './comum';
import { candidatosSu } from './candidatos';
import { doentes } from './doentes';
import { episodiosUhd } from './episodios';

/**
 * Histórico (só acrescenta). `registado_em_rotulo` é o texto do domínio (ex. "08:12", "Hoje 09:30");
 * `registado_em` é o instante de gravação e `medido_em` o da medição, quando é conhecido (o histórico
 * mostra `coalesce(medido_em, registado_em)`). Os sinais atuais de um candidato são a última linha gravada;
 * os de um episódio são os medidos há menos tempo, porque uma leitura feita sem rede pode chegar tarde.
 *
 * Os CHECK são mais largos do que `LIMITES_VITAIS` (o que a equipa pode registar), para não recusarem leituras
 * já gravadas nem as que chegam da urgência.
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
    episodioId: text('episodio_id').references(() => episodiosUhd.id, { onDelete: 'set null' }),
    pas: integer('pas').notNull(),
    pad: integer('pad').notNull(),
    fc: integer('fc').notNull(),
    spo2: integer('spo2').notNull(),
    temp: doublePrecision('temp').notNull(),
    lactato: doublePrecision('lactato'),
    pcr: doublePrecision('pcr'),
    registadoEmRotulo: text('registado_em_rotulo').notNull(),
    registadoEm: timestamp('registado_em', { withTimezone: true }).notNull().defaultNow(),
    medidoEm: timestamp('medido_em', { withTimezone: true }),
  },
  (t) => [
    check('sinais_vitais_pas', sql`${t.pas} between 30 and 300`),
    check('sinais_vitais_pad', sql`${t.pad} between 10 and 250`),
    check('sinais_vitais_fc', sql`${t.fc} between 20 and 300`),
    check('sinais_vitais_spo2', sql`${t.spo2} between 1 and 100`),
    check('sinais_vitais_temp', sql`${t.temp} between 25 and 45`),
    index('sinais_vitais_doente').on(t.doenteId, t.registadoEm),
    index('sinais_vitais_candidato').on(t.candidatoId, t.registadoEm),
    index('sinais_vitais_episodio').on(t.episodioId, t.registadoEm),
  ]
);
