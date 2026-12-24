import { bigint, boolean, check, date, index, integer, pgEnum, pgTable, text, time, timestamp, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { DESTINOS_ALTA, TIPOS_FECHO } from '../../../shared/alta';
import { utilizadores } from './acesso';
import { candidatosSu } from './candidatos';
import { tiposProcedimento } from './catalogos';
import { chavePrimaria, colunasAuditoria, competenciaClinica } from './comum';
import { doentes, moradasInternamento } from './doentes';
import { equipas } from './equipas';

export const estadoEpisodio = pgEnum('estado_episodio', [
  'ativo',
  'alerta_clinico',
  'reavaliacao_60m',
  'alta_prevista',
  'alerta_su',
  'alta_concluida',
]);
export const nivelPrevencao = pgEnum('nivel_prevencao', ['P1', 'P2', 'P3', 'P4']);
export const tipoTransporteAdmissao = pgEnum('tipo_transporte_admissao', [
  'transporte_proprio',
  'ambulancia_sentado',
  'ambulancia_cadeira_rodas',
  'ambulancia_maca',
  'outro',
]);
export const estacionamentoFicha = pgEnum('estacionamento_ficha', ['Facil', 'Moderado', 'Critico', 'PorConfirmar']);
export const modoCheckIn = pgEnum('modo_check_in', ['gps_geofence', 'manual_override']);
export const tipoFecho = pgEnum('tipo_fecho', TIPOS_FECHO);
export const destinoAlta = pgEnum('destino_alta', DESTINOS_ALTA);
export const origemAlta = pgEnum('origem_alta', ['manual', 'hospital']);
export const perfilNota = pgEnum('perfil_nota', ['medico', 'enfermeiro', 'outro']);

/**
 * Nome, idade, sexo, processo e morada fiscal vêm de `doentes` (o processo pode ser substituído por
 * `numero_processo_uhd`). `diaInternamento`,
 * `previsaoAltaDias` e `altaHoje` derivam de `data_admissao` / `data_alta_prevista` e do dia de `agora`.
 */
export const episodiosUhd = pgTable(
  'episodios_uhd',
  {
    id: chavePrimaria(),
    ordemInsercao: bigint('ordem_insercao', { mode: 'number' }).generatedAlwaysAsIdentity().notNull(),
    doenteId: text('doente_id')
      .notNull()
      .references(() => doentes.id),
    moradaId: text('morada_id')
      .notNull()
      .unique()
      .references(() => moradasInternamento.id),
    candidatoOrigemId: text('candidato_origem_id').references(() => candidatosSu.id, { onDelete: 'set null' }),
    /** Número de processo UHD do episódio quando difere do processo do doente (admissão a partir de um candidato HFF). */
    numeroProcessoUhd: text('numero_processo_uhd'),
    equipaId: text('equipa_id')
      .notNull()
      .references(() => equipas.id),
    diagnostico: text('diagnostico').notNull(),
    dataAdmissao: date('data_admissao').notNull(),
    dataAltaPrevista: date('data_alta_prevista'),
    /** Falso nas datas que a aplicação supunha na admissão e ninguém reviu. */
    previsaoAltaConfirmada: boolean('previsao_alta_confirmada').notNull().default(false),
    /** Alvo de oxigénio de 88 a 92% (escala 2 do NEWS2), posto por um médico. */
    alvoOxigenioBaixo: boolean('alvo_oxigenio_baixo').notNull().default(false),
    /**
     * Dia (Lisboa) do fim do internamento: o indicado no registo da alta, ou, sem registo, o dia em que o estado
     * passou a `alta_concluida`. Nulo noutros estados.
     */
    dataAlta: date('data_alta'),
    /** Registo da alta: tudo nulo em episódios ativos e nas altas anteriores ao registo. */
    tipoFecho: tipoFecho('tipo_fecho'),
    destinoAlta: destinoAlta('destino_alta'),
    origemAlta: origemAlta('origem_alta'),
    altaRegistadaPorId: text('alta_registada_por_id').references(() => utilizadores.id, { onDelete: 'set null' }),
    altaRegistadaPor: text('alta_registada_por'),
    altaRegistadaEm: timestamp('alta_registada_em', { withTimezone: true }),
    observacaoAlta: text('observacao_alta'),
    estado: estadoEpisodio('estado').notNull(),
    riscoPrioridade: integer('risco_prioridade').notNull(),
    competenciaNecessaria: competenciaClinica('competencia_necessaria').notNull(),
    duracaoVisitaMin: integer('duracao_visita_min').notNull(),
    visitaNaoProgramadaPendente: boolean('visita_nao_programada_pendente'),
    ultimoNivelPrevencao: nivelPrevencao('ultimo_nivel_prevencao'),
    reavaliacaoAte: time('reavaliacao_ate'),
    alertaSuDetalhe: text('alerta_su_detalhe'),
    dataTransferenciaPrevista: date('data_transferencia_prevista'),
    tipoTransporteAdmissao: tipoTransporteAdmissao('tipo_transporte_admissao'),
    outroTipoTransporte: text('outro_tipo_transporte'),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('episodios_uhd_risco', sql`${t.riscoPrioridade} between 1 and 4`),
    check('episodios_uhd_duracao', sql`${t.duracaoVisitaMin} > 0`),
    index('episodios_uhd_doente').on(t.doenteId),
    index('episodios_uhd_equipa').on(t.equipaId),
  ]
);

export const fichasSobrevivencia = pgTable('fichas_sobrevivencia', {
  episodioId: text('episodio_id')
    .primaryKey()
    .references(() => episodiosUhd.id, { onDelete: 'cascade' }),
  codigoPredio: text('codigo_predio').notNull(),
  andarElevador: text('andar_elevador').notNull(),
  estacionamento: estacionamentoFicha('estacionamento').notNull(),
  notaEstacionamento: text('nota_estacionamento').notNull(),
  campainha: text('campainha').notNull(),
  animais: text('animais').notNull(),
  cuidadorSecundario: text('cuidador_secundario').notNull(),
  pontoReferencia: text('ponto_referencia'),
  doenteAutonomo: boolean('doente_autonomo'),
  cuidadorPrincipalResumo: text('cuidador_principal_resumo'),
});

export const episodioProcedimentos = pgTable(
  'episodio_procedimentos',
  {
    id: chavePrimaria(),
    episodioId: text('episodio_id')
      .notNull()
      .references(() => episodiosUhd.id, { onDelete: 'cascade' }),
    procedimento: text('procedimento')
      .notNull()
      .references(() => tiposProcedimento.codigo),
    ordem: integer('ordem').notNull(),
  },
  (t) => [uniqueIndex('episodio_procedimentos_ordem').on(t.episodioId, t.ordem)]
);

/** Histórico (só acrescenta): a prescrição atual é a linha de maior `versao`. */
export const prescricoes = pgTable(
  'prescricoes',
  {
    id: chavePrimaria(),
    episodioId: text('episodio_id')
      .notNull()
      .references(() => episodiosUhd.id, { onDelete: 'cascade' }),
    versao: integer('versao').notNull(),
    descricao: text('descricao').notNull(),
    janelaInicio: time('janela_inicio').notNull(),
    janelaFim: time('janela_fim').notNull(),
    atualizadoPor: text('atualizado_por').notNull(),
    atualizadoEmRotulo: text('atualizado_em_rotulo').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('prescricoes_episodio_versao').on(t.episodioId, t.versao), check('prescricoes_versao', sql`${t.versao} >= 1`)]
);

/** Texto imutável; `ordem` é a posição na lista do domínio (as notas novas podem ficar à frente). */
export const notasEvolucao = pgTable(
  'notas_evolucao',
  {
    id: chavePrimaria(),
    episodioId: text('episodio_id')
      .notNull()
      .references(() => episodiosUhd.id, { onDelete: 'cascade' }),
    ordem: integer('ordem').notNull(),
    texto: text('texto').notNull(),
    /** Autor nulo nas notas antigas e do seed; o nome fica guardado mesmo que o utilizador desapareça. */
    autorId: text('autor_id').references(() => utilizadores.id, { onDelete: 'set null' }),
    autorNome: text('autor_nome'),
    perfil: perfilNota('perfil'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notas_evolucao_episodio').on(t.episodioId, t.ordem)]
);

/** Uma linha por visita: os campos "de hoje" do episódio vêm da última visita (maior `numero`) do dia de `agora`. */
export const visitas = pgTable(
  'visitas',
  {
    id: chavePrimaria(),
    episodioId: text('episodio_id')
      .notNull()
      .references(() => episodiosUhd.id, { onDelete: 'cascade' }),
    data: date('data').notNull(),
    numero: integer('numero').notNull().default(1),
    ordemNaRota: integer('ordem_na_rota').notNull(),
    tempoPrevistoMin: integer('tempo_previsto_min').notNull(),
    concluida: boolean('concluida').notNull(),
    checkInAt: time('check_in_at'),
    checkInModo: modoCheckIn('check_in_modo'),
    checkOutAt: time('check_out_at'),
    atrasoAcumuladoMin: integer('atraso_acumulado_min').notNull(),
    loneWorkerOverdue: boolean('lone_worker_overdue'),
    equipaSeguraEm: timestamp('equipa_segura_em', { withTimezone: true }),
  },
  (t) => [
    unique('visitas_episodio_data_numero').on(t.episodioId, t.data, t.numero),
    check('visitas_ordem', sql`${t.ordemNaRota} >= 0`),
    check('visitas_tempo_previsto', sql`${t.tempoPrevistoMin} >= 0`),
  ]
);
