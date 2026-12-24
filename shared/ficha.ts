import type { DestinoAlta } from './alta';
import type { TipoTransporteUHD } from '../src/types/uhd';

/** Quem escreveu e quando (instante ISO). O nome fica guardado mesmo que a pessoa deixe a equipa. */
export interface Autoria {
  autorId?: string;
  autorNome: string;
  em: string;
}

// Cada um destes registos é só de acrescentar: uma alteração é uma versão nova, e a anterior fica no histórico.

export const ESTADOS_ALERGIAS = ['por_confirmar', 'sem_alergias', 'com_alergias'] as const;
export type EstadoAlergias = (typeof ESTADOS_ALERGIAS)[number];
/** É do doente, não do internamento: vale no internamento seguinte. Ausente = por confirmar. */
export interface AlergiasDoente extends Autoria {
  versao: number;
  estado: EstadoAlergias;
  itens: { substancia: string; reacao: string }[];
}

export interface PlanoCuidados extends Autoria {
  versao: number;
  problemas: string;
  objetivos: string;
  criteriosAlta: string;
  destinoPrevisto?: DestinoAlta;
  /** Data prevista (AAAA-MM-DD) quando se gravou esta versão. A que vale é a do episódio. */
  previsaoAlta?: string;
}

export const ESTADOS_LIMITES = ['por_definir', 'sem_limites', 'com_limites'] as const;
export type EstadoLimites = (typeof ESTADOS_LIMITES)[number];
export const RESPOSTAS_REGRESSO = ['por_definir', 'sim', 'nao'] as const;
export type RespostaRegresso = (typeof RESPOSTAS_REGRESSO)[number];

export interface PlanoEscalada extends Autoria {
  versao: number;
  sinaisAlarme: string;
  oQueFazer: string;
  /** Contacto próprio deste doente; o geral vem da configuração. */
  contacto: string;
  desejos: string;
  aceitaRegresso: RespostaRegresso;
  limites: EstadoLimites;
  limitesTexto: string;
  /** Médico que decidiu os limites e quando. Ausente enquanto estiverem por definir. */
  limitesPor?: string;
  limitesEm?: string;
}

/** Decisão da reunião da manhã para um doente, num dia. Vale a mais recente. */
export interface DecisaoReuniao extends Autoria {
  id: string;
  reuniaoId: string;
  /** Dia de Lisboa (AAAA-MM-DD). */
  data: string;
  visita: boolean;
  /** Obrigatório sem visita. */
  motivo?: string;
  /** O doente estava em alerta e um médico justificou não haver visita. */
  emAlerta: boolean;
  equipaId?: string;
  /** Nova data prevista de alta, se a decisão a mudou. */
  previsaoAlta?: string;
  nota?: string;
  /** Tomada depois de a reunião fechar. */
  depoisDeFechada: boolean;
}

export interface Reuniao {
  versao?: number;
  id: string;
  data: string;
  presentes: string;
  iniciadaPor: string;
  iniciadaEm: string;
  fechadaPor?: string;
  fechadaEm?: string;
  /** Episódios sem decisão quando a reunião fechou. */
  semDecisao: string[];
}

export interface Tarefa extends Autoria {
  versao?: number;
  id: string;
  episodioId?: string;
  texto: string;
  responsavel: string;
  /** AAAA-MM-DD. */
  prazo?: string;
  concluidaPor?: string;
  concluidaEm?: string;
}

export const ESTADOS_TRANSPORTE = ['pedido', 'confirmado', 'a_caminho', 'concluido', 'cancelado'] as const;
export type EstadoTransporte = (typeof ESTADOS_TRANSPORTE)[number];
export const LABELS_ESTADO_TRANSPORTE: Record<EstadoTransporte, string> = {
  pedido: 'Pedido',
  confirmado: 'Confirmado',
  a_caminho: 'A caminho',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};
/** Passo normal a seguir a cada estado. */
export const PASSO_SEGUINTE: Partial<Record<EstadoTransporte, EstadoTransporte>> = {
  pedido: 'confirmado',
  confirmado: 'a_caminho',
  a_caminho: 'concluido',
};
/** Registo da equipa: a aplicação não chama ninguém. */
export interface PedidoTransporte {
  versao?: number;
  id: string;
  episodioId: string;
  motivo: string;
  destino: string;
  tipo: TipoTransporteUHD;
  urgente: boolean;
  estado: EstadoTransporte;
  /** Do primeiro para o último. */
  passos: { estado: EstadoTransporte; por: string; em: string }[];
}

export const TIPOS_ACONTECIMENTO = ['internamento', 'visita', 'sinais', 'nota', 'monitorizacao', 'plano', 'reuniao', 'transporte', 'hospital'] as const;
export type TipoAcontecimento = (typeof TIPOS_ACONTECIMENTO)[number];
export const LABELS_ACONTECIMENTO: Record<TipoAcontecimento, string> = {
  internamento: 'Admissão e alta',
  visita: 'Visitas',
  sinais: 'Sinais vitais',
  nota: 'Notas',
  monitorizacao: 'Monitorizações',
  plano: 'Planos e alergias',
  reuniao: 'Reunião e tarefas',
  transporte: 'Transporte',
  hospital: 'Idas ao hospital',
};
export interface Acontecimento {
  em: string;
  /** Só se conhece a hora de gravação, ou só o dia. */
  aproximada?: true;
  tipo: TipoAcontecimento;
  titulo: string;
  detalhe?: string;
  autor?: string;
}

/** Ida não programada à urgência. `em` é a hora de saída de casa. */
export interface IdaSU extends Autoria {
  id: string;
  causa: string;
  registadaEm: string;
  voltouEm?: string;
  voltouPor?: string;
}

export interface RastreioNutricional extends Autoria {
  id: string;
  emRisco: boolean;
}

/** Resposta anónima ao questionário: só o mês, sem doente nem autor. */
export interface RespostaSatisfacao {
  id: string;
  /** Primeiro dia do mês (AAAA-MM-01). */
  mes: string;
  respondente: 'doente' | 'cuidador';
  /** 1 (muito insatisfeito) a 5 (muito satisfeito). */
  nota: number;
}
