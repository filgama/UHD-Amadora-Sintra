import type { Consciencia } from '../src/types/uhd';

/** Uma leitura do histórico de sinais vitais de um episódio (`GET /api/episodios/:id/sinais-vitais`). */
export interface RegistoSinais {
  /** Instante ISO da medição (ou o da gravação, nas leituras sem hora própria). */
  registadoEm: string;
  pas: number;
  pad: number;
  fc: number;
  spo2: number;
  temp: number;
  lactato?: number;
  pcr?: number;
  fr?: number;
  oxigenio?: boolean;
  consciencia?: Consciencia;
  escalaSpo2?: 2;
}
