import { bigint, boolean, check, date, index, integer, pgEnum, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { motivosIncumprimento } from './catalogos';
import { chavePrimaria, colunasAuditoria } from './comum';
import { candidatosSu } from './candidatos';
import { episodiosUhd, tipoTransporteAdmissao } from './episodios';

export const tipoAvaliacaoUhd = pgEnum('tipo_avaliacao_uhd', ['primeira_avaliacao', 'reavaliacao']);
export const respostaSimNao = pgEnum('resposta_sim_nao', ['sim', 'nao']);
export const parentescoCuidador = pgEnum('parentesco_cuidador', ['pai_mae', 'filho_a', 'conjuge', 'outro_a']);

/**
 * Registo submetido de `HFF_UHD_Avaliacao`. Decisão clínica num instante: guarda a cópia de
 * `processo`, `nome_doente` e `diagnostico` (os seeds têm `candidato_id` sem candidato correspondente,
 * pelo que `candidato_id` não tem FK e os campos não se derivam por junção).
 * Vazio no domínio ('' = por responder) é NULL aqui. `registado_em_rotulo` é o texto do domínio
 * (ex. "Há 3 dias · 10:18"), não um instante ISO. Os `*_utilizador_id` dos avaliadores ficam nulos.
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
    // Voluntariedade
    dataConsentimentoInformado: date('data_consentimento_informado'),
    // Critérios sociais
    contactoDoente: text('contacto_doente'),
    cuidadorNaoAplicavelAutonomo: boolean('cuidador_nao_aplicavel_autonomo').notNull(),
    cuidadorNome: text('cuidador_nome'),
    cuidadorParentesco: parentescoCuidador('cuidador_parentesco'),
    cuidadorTelefone: text('cuidador_telefone'),
    cuidadorTelemovel: text('cuidador_telemovel'),
    condicoesHabitabilidade: respostaSimNao('condicoes_habitabilidade'),
    condicoesHabitabilidadeJustificacao: text('condicoes_habitabilidade_justificacao'),
    // Localização do internamento
    ruaAvTravessa: text('rua_av_travessa'),
    numeroAndar: text('numero_andar'),
    freguesiaLocalidadeCp: text('freguesia_localidade_cp'),
    pontoReferencia: text('ponto_referencia'),
    // Exequibilidade do tratamento
    terapeuticaDisponivel: respostaSimNao('terapeutica_disponivel'),
    terapeuticaJustificacao: text('terapeutica_justificacao'),
    mcdtsProgramados: respostaSimNao('mcdts_programados'),
    mcdtsJustificacao: text('mcdts_justificacao'),
    articulacaoOutrasEspecialidades: respostaSimNao('articulacao_outras_especialidades'),
    articulacaoJustificacao: text('articulacao_justificacao'),
    dispositivosMedicosDisponiveis: respostaSimNao('dispositivos_medicos_disponiveis'),
    dispositivosJustificacao: text('dispositivos_justificacao'),
    // Critérios clínicos
    estabilidadeClinica: respostaSimNao('estabilidade_clinica'),
    // Admissão UHD
    admissaoUhd: respostaSimNao('admissao_uhd').notNull(),
    dataTransferenciaPrevista: date('data_transferencia_prevista'),
    tipoTransporte: tipoTransporteAdmissao('tipo_transporte'),
    outroTipoTransporte: text('outro_tipo_transporte'),
    outrosMotivosTexto: text('outros_motivos_texto'),
    // Observações e avaliadores
    observacoes: text('observacoes'),
    avaliadorMedicoNome: text('avaliador_medico_nome'),
    avaliadorMedicoMecanografico: text('avaliador_medico_mecanografico'),
    avaliadorMedicoUtilizadorId: text('avaliador_medico_utilizador_id').references(() => utilizadores.id),
    avaliadorEnfermeiroNome: text('avaliador_enfermeiro_nome'),
    avaliadorEnfermeiroMecanografico: text('avaliador_enfermeiro_mecanografico'),
    avaliadorEnfermeiroUtilizadorId: text('avaliador_enfermeiro_utilizador_id').references(() => utilizadores.id),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => {
    const preenchido = (c: unknown) => sql`(${c} is not null and ${c} ~ '\\S')`;
    return [
      // validarRascunhoAvaliacaoUHD, ramo admissaoUHD = 'sim': 9 critérios obrigatórios.
      check(
        'avaliacoes_sim_obrigatorios',
        sql`${t.admissaoUhd} <> 'sim' or (
          ${t.condicoesHabitabilidade} is not null
          and ${preenchido(t.ruaAvTravessa)}
          and ${preenchido(t.numeroAndar)}
          and ${preenchido(t.freguesiaLocalidadeCp)}
          and ${t.terapeuticaDisponivel} is not null
          and ${t.mcdtsProgramados} is not null
          and ${t.articulacaoOutrasEspecialidades} is not null
          and ${t.dispositivosMedicosDisponiveis} is not null
          and ${t.estabilidadeClinica} is not null
        )`
      ),
      // Aplicação: confirmação de nova admissão exige a data de transferência.
      check('avaliacoes_sim_data_transferencia', sql`${t.admissaoUhd} <> 'sim' or ${t.dataTransferenciaPrevista} is not null`),
      check(
        'avaliacoes_outro_transporte',
        sql`${t.tipoTransporte} is distinct from 'outro' or ${preenchido(t.outroTipoTransporte)}`
      ),
      check(
        'avaliacoes_limites_texto',
        sql`char_length(coalesce(${t.condicoesHabitabilidadeJustificacao}, '')) <= 1500
          and char_length(coalesce(${t.terapeuticaJustificacao}, '')) <= 1500
          and char_length(coalesce(${t.mcdtsJustificacao}, '')) <= 1500
          and char_length(coalesce(${t.articulacaoJustificacao}, '')) <= 1500
          and char_length(coalesce(${t.dispositivosJustificacao}, '')) <= 1500
          and char_length(coalesce(${t.observacoes}, '')) <= 2000`
      ),
      index('avaliacoes_uhd_candidato').on(t.candidatoId),
      index('avaliacoes_uhd_episodio').on(t.episodioId),
    ];
  }
);

export const avaliacaoMotivosIncumprimento = pgTable(
  'avaliacao_motivos_incumprimento',
  {
    avaliacaoId: text('avaliacao_id')
      .notNull()
      .references(() => avaliacoesUhd.id, { onDelete: 'cascade' }),
    motivo: text('motivo')
      .notNull()
      .references(() => motivosIncumprimento.codigo),
    ordem: integer('ordem').notNull(),
  },
  (t) => [primaryKey({ columns: [t.avaliacaoId, t.motivo] })]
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
