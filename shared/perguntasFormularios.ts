import {
  LABELS_MOTIVO_INCUMPRIMENTO_HFF,
  LABELS_PARENTESCO_CUIDADOR,
  LABELS_TIPO_AVALIACAO_UHD,
  LABELS_TIPO_TRANSPORTE_UHD,
  ORDEM_MOTIVOS_INCUMPRIMENTO_HFF,
  ORDEM_PARENTESCOS_CUIDADOR,
  ORDEM_TIPOS_TRANSPORTE_UHD,
} from '../src/engine/uhdAssessment';
import {
  LABELS_ESCALAO_DESLOCACAO,
  LABELS_NIVEL_PREVENCAO,
  LABELS_ORIGEM_TELEFONICA,
  LABELS_TIPO_EQUIPA,
  LABELS_TIPO_VISITA_PRESENCIAL,
  ORDEM_ESCALOES_DESLOCACAO,
} from '../src/engine/visitMonitoring';

export interface OpcaoPergunta {
  valor: string;
  rotulo: string;
}
export interface PerguntaFormulario {
  /** Caminho no jsonb `dados` (ex. 'presencial.modalidade'); `tipoAvaliacao` e `admissaoUhd` são colunas. */
  campo: string;
  pergunta: string;
  multipla: boolean;
  opcoes: OpcaoPergunta[];
}

const SIM_NAO: OpcaoPergunta[] = [
  { valor: 'sim', rotulo: 'Sim' },
  { valor: 'nao', rotulo: 'Não' },
];
const porChaves = (chaves: readonly string[], rotulos: Record<string, string>): OpcaoPergunta[] =>
  chaves.map((valor) => ({ valor, rotulo: rotulos[valor] ?? valor }));
const simNao = (campo: string, pergunta: string): PerguntaFormulario => ({ campo, pergunta, multipla: false, opcoes: SIM_NAO });

export const PERGUNTAS_AVALIACAO: PerguntaFormulario[] = [
  {
    campo: 'tipoAvaliacao',
    pergunta: 'Tipo de Avaliação UHD',
    multipla: false,
    opcoes: porChaves(['primeira_avaliacao', 'reavaliacao'], LABELS_TIPO_AVALIACAO_UHD),
  },
  simNao('admissaoUhd', 'Admissão UHD'),
  {
    campo: 'cuidadorParentesco',
    pergunta: 'Parentesco',
    multipla: false,
    opcoes: porChaves(ORDEM_PARENTESCOS_CUIDADOR, LABELS_PARENTESCO_CUIDADOR),
  },
  simNao(
    'condicoesHabitabilidade',
    'As condições higiénico-sanitárias básicas e de habitabilidade são adequadas para a situação clínica do doente, no domicílio (luz, água e rede de esgoto)?'
  ),
  simNao('terapeuticaDisponivel', 'Terapêutica disponível'),
  simNao('mcdtsProgramados', "MCDT's Programados"),
  simNao('articulacaoOutrasEspecialidades', 'Articulação programada com outras especialidades'),
  simNao('dispositivosMedicosDisponiveis', 'Dispositivos médicos disponíveis'),
  simNao('estabilidadeClinica', 'Diagnóstico clínico que requerendo internamento apresenta estabilidade clínica'),
  {
    campo: 'tipoTransporte',
    pergunta: 'Tipo de transporte',
    multipla: false,
    opcoes: porChaves(ORDEM_TIPOS_TRANSPORTE_UHD, LABELS_TIPO_TRANSPORTE_UHD),
  },
  {
    campo: 'motivosIncumprimento',
    pergunta: 'Incumprimento de critério(s) de inclusão devido a',
    multipla: true,
    opcoes: porChaves(ORDEM_MOTIVOS_INCUMPRIMENTO_HFF, LABELS_MOTIVO_INCUMPRIMENTO_HFF),
  },
];

const OPCOES_EQUIPA = porChaves(['singular', 'conjunta'], LABELS_TIPO_EQUIPA);

export const PERGUNTAS_MONITORIZACAO: PerguntaFormulario[] = [
  {
    campo: 'presencial.modalidade',
    pergunta: 'Presencial',
    multipla: false,
    opcoes: porChaves(['programada', 'nao_programada'], LABELS_TIPO_VISITA_PRESENCIAL),
  },
  {
    campo: 'presencial.duracaoDeslocacao',
    pergunta: 'Duração da Deslocação (Hospital - Casa)',
    multipla: false,
    opcoes: porChaves(ORDEM_ESCALOES_DESLOCACAO, LABELS_ESCALAO_DESLOCACAO),
  },
  { campo: 'presencial.tipoEquipa', pergunta: 'Identificação da equipa (presencial)', multipla: false, opcoes: OPCOES_EQUIPA },
  {
    campo: 'telefonica.origem',
    pergunta: 'Telefónica',
    multipla: false,
    opcoes: porChaves(['iniciativa_utente_familia', 'iniciativa_equipa_uhd', 'entre_equipa_uhd'], LABELS_ORIGEM_TELEFONICA),
  },
  {
    campo: 'telefonica.nivelPrevencao',
    pergunta: 'Níveis de prevenção',
    multipla: false,
    opcoes: porChaves(['P1', 'P2', 'P3', 'P4'], LABELS_NIVEL_PREVENCAO),
  },
  { campo: 'telefonica.tipoEquipa', pergunta: 'Identificação equipa (telefónica)', multipla: false, opcoes: OPCOES_EQUIPA },
];
