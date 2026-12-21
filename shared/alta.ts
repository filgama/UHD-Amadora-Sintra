import { dataLisboa, diasEntre } from './datas';

export const TIPOS_FECHO = ['alta_clinica', 'transferencia_hospitalar', 'transferencia_outra', 'obito'] as const;
export type TipoFecho = (typeof TIPOS_FECHO)[number];

export const DESTINOS_ALTA = ['csp', 'ecci', 'ecscp', 'rncci', 'consulta_externa', 'erpi', 'sem_seguimento', 'outro'] as const;
export type DestinoAlta = (typeof DESTINOS_ALTA)[number];

export const LABELS_TIPO_FECHO: Record<TipoFecho, string> = {
  alta_clinica: 'Alta clínica',
  transferencia_hospitalar: 'Transferência para o hospital',
  transferencia_outra: 'Transferência para outra instituição',
  obito: 'Óbito',
};

export const LABELS_DESTINO_ALTA: Record<DestinoAlta, string> = {
  csp: 'Médico de família (USF/UCSP)',
  ecci: 'ECCI',
  ecscp: 'Equipa de cuidados paliativos (ECSCP)',
  rncci: 'Rede de Cuidados Continuados (RNCCI)',
  consulta_externa: 'Consulta externa',
  erpi: 'Lar (ERPI)',
  sem_seguimento: 'Sem seguimento',
  outro: 'Outro',
};

/** Registo do fim do internamento na UHD. A alta oficial e a nota de alta continuam no SClínico. */
export interface RegistoAlta {
  /** Data civil (AAAA-MM-DD) do fim do internamento, indicada por quem regista. */
  data: string;
  tipoFecho: TipoFecho;
  /** Só na alta clínica. */
  destino?: DestinoAlta;
  observacao?: string;
  /** `hospital` fica reservado para a integração. */
  origem: 'manual' | 'hospital';
  registadaPorId?: string;
  registadaPor: string;
  /** Instante ISO do registo. */
  registadaEm: string;
}

/** Só se anula uma alta manual, no próprio dia ou no dia seguinte ao registo (hora de Lisboa). */
export function podeAnularAlta(alta: RegistoAlta | undefined, agora: Date): boolean {
  if (!alta || alta.origem !== 'manual') return false;
  return diasEntre(dataLisboa(new Date(alta.registadaEm)), dataLisboa(agora)) <= 1;
}
