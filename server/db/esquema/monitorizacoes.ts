import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, text } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { chavePrimaria, colunasAuditoria, competenciaClinica } from './comum';
import { episodiosUhd, nivelPrevencao } from './episodios';
import { equipas } from './equipas';

export const contextoOrigemMonitorizacao = pgEnum('contexto_origem_monitorizacao', ['terreno', 'camas_virtuais']);
export const estadoPedidoVisita = pgEnum('estado_pedido_visita', ['pendente', 'agendada_rota', 'resolvida']);
export const nivelPrevencaoPedido = pgEnum('nivel_prevencao_pedido', ['P2', 'P4']);

/**
 * Registo submetido de `HFF_UHD_MonitorizacaoVisita`. Colunas próprias: identificação, autor, estado de
 * sincronização e as duas modalidades incluídas; `dados` (jsonb, validado por `esquemaDadosMonitorizacao`)
 * guarda `presencial`, `telefonica` (com os slots da equipa) e `observacoes`, exposto em colunas pela vista
 * `v_monitorizacoes`. `nomeDoente` deriva de episódio → doente. `registado_em_rotulo` é texto do domínio
 * (ex. "Ontem 10:25"; os seeds não são instantes ISO). `nivel_prevencao` é escrito pelo mapeador a partir de
 * `dados.telefonica.nivelPrevencao` ('' → NULL).
 */
export const monitorizacoesVisita = pgTable(
  'monitorizacoes_visita',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    episodioId: text('episodio_id')
      .notNull()
      .references(() => episodiosUhd.id),
    contextoOrigem: contextoOrigemMonitorizacao('contexto_origem').notNull(),
    autorNome: text('autor_nome').notNull(),
    autorNumeroMecanografico: text('autor_numero_mecanografico').notNull(),
    registadoEmRotulo: text('registado_em_rotulo').notNull(),
    criadoOffline: boolean('criado_offline').notNull(),
    sincronizado: boolean('sincronizado').notNull(),
    incluiPresencial: boolean('inclui_presencial').notNull(),
    incluiTelefonica: boolean('inclui_telefonica').notNull(),
    nivelPrevencao: nivelPrevencao('nivel_prevencao'),
    dados: jsonb('dados').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('monitorizacoes_visita_dados_objeto', sql`jsonb_typeof(${t.dados}) = 'object'`),
    index('monitorizacoes_visita_episodio').on(t.episodioId),
  ]
);

/**
 * Pedido de visita não programada (P2/P4) gerado por uma monitorização. `nomeDoente`, `freguesia` e
 * `equipaSugeridaNome` derivam por join (episódio → doente/morada; equipa). `criado_em_rotulo` é o texto do
 * domínio (copiado de `registadoEm`).
 */
export const pedidosVisitaNaoProgramada = pgTable(
  'pedidos_visita_nao_programada',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    episodioId: text('episodio_id')
      .notNull()
      .references(() => episodiosUhd.id),
    monitorizacaoId: text('monitorizacao_id')
      .notNull()
      .references(() => monitorizacoesVisita.id),
    nivelPrevencao: nivelPrevencaoPedido('nivel_prevencao').notNull(),
    competenciaRequerida: competenciaClinica('competencia_requerida').notNull(),
    equipaSugeridaId: text('equipa_sugerida_id')
      .notNull()
      .references(() => equipas.id),
    tempoDeslocacaoEstMin: integer('tempo_deslocacao_est_min').notNull(),
    motivoResumo: text('motivo_resumo').notNull(),
    criadoEmRotulo: text('criado_em_rotulo').notNull(),
    estado: estadoPedidoVisita('estado').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('pedidos_visita_tempo', sql`${t.tempoDeslocacaoEstMin} >= 0`),
    index('pedidos_visita_episodio').on(t.episodioId),
    index('pedidos_visita_monitorizacao').on(t.monitorizacaoId),
  ]
);
