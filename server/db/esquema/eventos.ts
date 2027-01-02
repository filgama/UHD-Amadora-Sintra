import { bigint, boolean, check, foreignKey, index, integer, jsonb, pgEnum, text, pgTable, timestamp, unique } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { chavePrimaria, colunasAuditoria } from './comum';
import { episodiosUhd, prescricoes } from './episodios';
import { equipas } from './equipas';

export const tipoEventoClinico = pgEnum('tipo_evento_clinico', [
  'check_in',
  'sinais_vitais',
  'administracao_terapeutica',
  'colheita_sangue',
  'atraso_cascata',
  'check_out',
  'nota_evolucao',
  'recolha_equipamento',
  'monitorizacao_visita',
]);
export const resolucaoConflitoSync = pgEnum('resolucao_conflito_sync', [
  'manter_servidor_anexar_registo',
  'validar_administracao_terreno',
]);

/**
 * Registo imutável do que aconteceu no terreno (só `sincronizado` pode passar a true depois de gravado).
 * `timestamp_rotulo` é o texto do domínio ("HH:MM"). `payload` varia por `tipo` (única coluna JSON do agregado).
 * `ordem_insercao` dá a ordem de gravação (o carregamento é ascendente).
 */
export const eventosClinicos = pgTable(
  'eventos_clinicos',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    episodioId: text('episodio_id')
      .notNull()
      .references(() => episodiosUhd.id),
    equipaId: text('equipa_id')
      .notNull()
      .references(() => equipas.id),
    tipo: tipoEventoClinico('tipo').notNull(),
    timestampRotulo: text('timestamp_rotulo').notNull(),
    criadoOffline: boolean('criado_offline').notNull(),
    sincronizado: boolean('sincronizado').notNull(),
    basePrescricaoVersao: integer('base_prescricao_versao').notNull(),
    payload: jsonb('payload').notNull().default(sql`'{}'::jsonb`),
    resumo: text('resumo').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('eventos_clinicos_payload_objeto', sql`jsonb_typeof(${t.payload}) = 'object'`),
    check('eventos_clinicos_base_prescricao', sql`${t.basePrescricaoVersao} >= 0`),
    unique('eventos_clinicos_id_episodio').on(t.id, t.episodioId),
    index('eventos_clinicos_episodio').on(t.episodioId),
    index('eventos_clinicos_criado_em').on(t.criadoEm),
    index('eventos_clinicos_por_sincronizar').on(t.id).where(sql`not ${t.sincronizado}`),
  ]
);

/**
 * Divergência de prescrição detetada na sincronização. `eventoLocal` reconstrói-se do evento referido
 * (com `sincronizado: true`), `prescricaoServidor` da prescrição referida (FK composta) e `nomeDoente`
 * por episódio → doente. O evento e a prescrição têm de ser do mesmo episódio.
 */
export const conflitosSync = pgTable(
  'conflitos_sync',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    episodioId: text('episodio_id')
      .notNull()
      .references(() => episodiosUhd.id),
    eventoId: text('evento_id').notNull(),
    prescricaoEpisodioId: text('prescricao_episodio_id').notNull(),
    prescricaoVersao: integer('prescricao_versao').notNull(),
    detetadoEm: timestamp('detetado_em', { withTimezone: true }).notNull(),
    resolvido: boolean('resolvido').notNull().default(false),
    resolucao: resolucaoConflitoSync('resolucao'),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    foreignKey({
      name: 'conflitos_sync_evento_fk',
      columns: [t.eventoId, t.episodioId],
      foreignColumns: [eventosClinicos.id, eventosClinicos.episodioId],
    }),
    foreignKey({
      name: 'conflitos_sync_prescricao_fk',
      columns: [t.prescricaoEpisodioId, t.prescricaoVersao],
      foreignColumns: [prescricoes.episodioId, prescricoes.versao],
    }),
    check('conflitos_sync_prescricao_do_episodio', sql`${t.prescricaoEpisodioId} = ${t.episodioId}`),
    check('conflitos_sync_resolucao', sql`${t.resolucao} is null or ${t.resolvido}`),
    unique('conflitos_sync_evento').on(t.eventoId),
    index('conflitos_sync_episodio').on(t.episodioId),
  ]
);
