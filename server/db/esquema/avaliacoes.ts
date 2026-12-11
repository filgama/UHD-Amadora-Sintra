import { bigint, check, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { motivosIncumprimento } from './catalogos';
import { chavePrimaria, colunasAuditoria } from './comum';
import { candidatosSu } from './candidatos';
import { episodiosUhd } from './episodios';

export const tipoAvaliacaoUhd = pgEnum('tipo_avaliacao_uhd', ['primeira_avaliacao', 'reavaliacao']);
export const respostaSimNao = pgEnum('resposta_sim_nao', ['sim', 'nao']);
/**
 * Registo submetido de `HFF_UHD_Avaliacao`. Colunas próprias: identificação, decisão e avaliadores;
 * o restante conteúdo do formulário (campos que mudam com frequência) está em `dados` (jsonb),
 * validado pela API (`esquemaDadosAvaliacao`) e exposto em colunas pela vista `v_avaliacoes_uhd`.
 * `processo`, `nome_doente`, `diagnostico` são o registo histórico da decisão; `candidato_id` não tem FK
 * (os seeds usam ids que não são candidatos). Vazio no domínio ('') é NULL nas colunas próprias e
 * permanece '' dentro de `dados`. `registado_em_rotulo` é texto do domínio (ex. "Há 3 dias · 10:18").
 */
export const avaliacoesUhd = pgTable(
  'avaliacoes_uhd',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    candidatoId: text('candidato_id').notNull(),
    episodioId: text('episodio_id').references(() => episodiosUhd.id),
    processo: text('processo').notNull(),
    nomeDoente: text('nome_doente').notNull(),
    diagnostico: text('diagnostico').notNull(),
    registadoEmRotulo: text('registado_em_rotulo').notNull(),
    registadoPorNome: text('registado_por_nome').notNull(),
    registadoPorMecanografico: text('registado_por_mecanografico').notNull(),
    tipoAvaliacao: tipoAvaliacaoUhd('tipo_avaliacao').notNull(),
    admissaoUhd: respostaSimNao('admissao_uhd').notNull(),
    dataTransferenciaPrevista: date('data_transferencia_prevista'),
    avaliadorMedicoNome: text('avaliador_medico_nome'),
    avaliadorMedicoMecanografico: text('avaliador_medico_mecanografico'),
    avaliadorMedicoUtilizadorId: text('avaliador_medico_utilizador_id').references(() => utilizadores.id),
    avaliadorEnfermeiroNome: text('avaliador_enfermeiro_nome'),
    avaliadorEnfermeiroMecanografico: text('avaliador_enfermeiro_mecanografico'),
    avaliadorEnfermeiroUtilizadorId: text('avaliador_enfermeiro_utilizador_id').references(() => utilizadores.id),
    dados: jsonb('dados').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('avaliacoes_uhd_dados_objeto', sql`jsonb_typeof(${t.dados}) = 'object'`),
    index('avaliacoes_uhd_candidato').on(t.candidatoId),
    index('avaliacoes_uhd_episodio').on(t.episodioId),
  ]
);

/**
 * Recusa registada. `candidato_nome`, `diagnostico` e `freguesia` são cópias (etiquetas anonimizadas
 * como "A. S. (78 anos)"; os seeds não têm `candidato_id`). `candidato_id`/`avaliacao_id` ficam nulos
 * se o registo de origem desaparecer. `motivo` é o motivo principal (normalizado); `data_rotulo` é o texto
 * do domínio (ex. "Há 1 dia").
 */
export const registosRecusa = pgTable(
  'registos_recusa',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    candidatoId: text('candidato_id').references(() => candidatosSu.id, { onDelete: 'set null' }),
    avaliacaoId: text('avaliacao_id').references(() => avaliacoesUhd.id, { onDelete: 'set null' }),
    candidatoNome: text('candidato_nome').notNull(),
    diagnostico: text('diagnostico').notNull(),
    freguesia: text('freguesia').notNull(),
    motivo: text('motivo')
      .notNull()
      .references(() => motivosIncumprimento.codigo),
    outroMotivoTexto: text('outro_motivo_texto'),
    dataRotulo: text('data_rotulo').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [index('registos_recusa_candidato').on(t.candidatoId), index('registos_recusa_avaliacao').on(t.avaliacaoId)]
);

export const recusaMotivos = pgTable(
  'recusa_motivos',
  {
    recusaId: text('recusa_id')
      .notNull()
      .references(() => registosRecusa.id, { onDelete: 'cascade' }),
    motivo: text('motivo')
      .notNull()
      .references(() => motivosIncumprimento.codigo),
    ordem: integer('ordem').notNull(),
  },
  (t) => [primaryKey({ columns: [t.recusaId, t.motivo] })]
);
