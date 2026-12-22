import { dataLisboa } from '../../shared/datas';
import type { EpisodioUHD } from '../types/uhd';
import { visitaEmCurso } from './altaUi';
import { horaHHMM } from './comandos/tempo';

/** O protocolo manda reavaliar um desvio ligeiro 60 minutos depois da medição. */
const REAVALIACAO_MS = 60 * 60_000;

export function reavaliacaoEmAtraso(ep: EpisodioUHD, agora: Date): boolean {
  if (ep.estado !== 'reavaliacao_60m') return false;
  const { medidoEm } = ep.sinaisVitaisAtuais;
  if (medidoEm) return agora.getTime() > new Date(medidoEm).getTime() + REAVALIACAO_MS;
  return ep.reavaliacaoAte !== undefined && horaHHMM(agora) > ep.reavaliacaoAte;
}

/** «desde as 09:20», ou «desde 09/07 às 09:20» se já passou de um dia para o outro. */
export function textoReavaliacao(ep: EpisodioUHD, agora: Date): string {
  if (!reavaliacaoEmAtraso(ep, agora)) return ep.reavaliacaoAte ? `Reavaliar às ${ep.reavaliacaoAte}` : 'Reavaliar em 60 min';
  const { medidoEm } = ep.sinaisVitaisAtuais;
  if (!medidoEm) return `Reavaliação em atraso desde as ${ep.reavaliacaoAte}`;
  const limite = new Date(new Date(medidoEm).getTime() + REAVALIACAO_MS);
  const dia = dataLisboa(limite);
  const prefixo = dia === dataLisboa(agora) ? 'as' : `${dia.slice(8, 10)}/${dia.slice(5, 7)} às`;
  return `Reavaliação em atraso desde ${prefixo} ${horaHHMM(limite)}`;
}

const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * Segurança da equipa: a visita dura há mais do dobro do previsto. `loneWorkerOverdue` a `false` quer dizer que já
 * se confirmou, nesta visita, que a equipa está bem.
 */
export function equipaPorContactar(ep: EpisodioUHD, agora: Date): boolean {
  if (ep.loneWorkerOverdue !== undefined) return ep.loneWorkerOverdue;
  if (!ep.checkInAt || !visitaEmCurso(ep)) return false;
  return minutos(horaHHMM(agora)) - minutos(ep.checkInAt) > 2 * ep.tempoPrevistoMin;
}

function urgencia(ep: EpisodioUHD, agora: Date): number {
  if (ep.estado === 'alerta_su') return 0;
  if (ep.estado === 'alerta_clinico') return 1;
  if (ep.estado === 'reavaliacao_60m') return reavaliacaoEmAtraso(ep, agora) ? 2 : 3;
  return ep.visitaNaoProgramadaPendente ? 4 : 5;
}

/** Os doentes internados, do que precisa de atenção primeiro para o mais estável. */
export function ordenarInternados(episodios: EpisodioUHD[], agora: Date): EpisodioUHD[] {
  return episodios
    .filter((e) => e.estado !== 'alta_concluida')
    .sort(
      (a, b) =>
        urgencia(a, agora) - urgencia(b, agora) ||
        a.riscoPrioridade - b.riscoPrioridade ||
        a.previsaoAltaDias - b.previsaoAltaDias ||
        a.nome.localeCompare(b.nome, 'pt'),
    );
}

export function precisaAtencao(ep: EpisodioUHD, agora: Date): boolean {
  return urgencia(ep, agora) < 5 || equipaPorContactar(ep, agora) || ep.atrasoAcumuladoMin > 0;
}

export function textoPrevisaoAlta(dias: number): string {
  if (dias === 0) return 'Alta hoje';
  if (dias === 1) return 'Alta amanhã';
  if (dias > 1) return `Alta em ${dias} dias`;
  return dias === -1 ? 'Previsão ultrapassada há 1 dia' : `Previsão ultrapassada há ${-dias} dias`;
}
