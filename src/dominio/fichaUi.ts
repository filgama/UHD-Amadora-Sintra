import type { AlergiasDoente } from '../../shared/ficha';
import { dataLisboa, diasEntre, somarDias } from '../../shared/datas';
import type { EpisodioUHD } from '../types/uhd';

export const dataPt = (d: string) => d.split('-').reverse().join('/');

/** Data prevista de alta (AAAA-MM-DD), a partir dos dias que faltam. */
export const dataPrevista = (e: Pick<EpisodioUHD, 'previsaoAltaDias'>, agora: Date): string | null =>
  e.previsaoAltaDias === null ? null : somarDias(dataLisboa(agora), e.previsaoAltaDias);

/** Uma data que ninguém reviu diz sempre «por confirmar». */
export function textoPrevisaoAlta(ep: Pick<EpisodioUHD, 'previsaoAltaDias' | 'previsaoAltaConfirmada' | 'altaHoje'>): string {
  if (ep.previsaoAltaDias === null) return 'Alta por definir';
  const texto = ep.altaHoje
    ? 'Alta hoje'
    : ep.previsaoAltaDias < 0
      ? `Alta prevista há ${-ep.previsaoAltaDias}d`
      : `Alta em ${ep.previsaoAltaDias}d`;
  return ep.previsaoAltaConfirmada ? texto : `${texto} (por confirmar)`;
}

export function textoAlergias(a: AlergiasDoente | undefined): string {
  if (!a || a.estado === 'por_confirmar') return 'por confirmar';
  if (a.estado === 'sem_alergias') return 'sem alergias conhecidas';
  return a.itens.map((i) => (i.reacao ? `${i.substancia} (${i.reacao})` : i.substancia)).join(', ');
}

/** Só informa: quantos dias são demais ainda não está decidido pela equipa. */
export function textoRevisto(em: string, agora: Date): string {
  const dias = diasEntre(dataLisboa(new Date(em)), dataLisboa(agora));
  return dias <= 0 ? 'Revisto hoje' : dias === 1 ? 'Revisto ontem' : `Revisto há ${dias} dias`;
}

/** Sem os sinais de alarme ou sem o que fazer, ninguém sabe como agir. */
export const semPlanoSePiorar = (e: Pick<EpisodioUHD, 'planoEscalada'>): boolean =>
  !e.planoEscalada?.sinaisAlarme || !e.planoEscalada.oQueFazer;
