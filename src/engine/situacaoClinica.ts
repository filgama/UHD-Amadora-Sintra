import type { EpisodioUHD, EstadoEpisodio } from '../types/uhd';
import { dataHoraDeLisboa } from '../../shared/datas';
import { classificarSinaisVitais } from './clinicalOps';

const MIN_MS = 60_000;
export const PRAZO_REAVALIACAO_MIN = 60;

/** Estado do doente segundo os últimos sinais vitais. Medir não cancela uma ida para o hospital. */
export function estadoPorSinais(e: Pick<EpisodioUHD, 'estado' | 'sinaisVitaisAtuais' | 'altaHoje'>): EstadoEpisodio {
  if (e.estado === 'alerta_su') return 'alerta_su';
  const { nivel } = classificarSinaisVitais(e.sinaisVitaisAtuais);
  if (nivel === 'critico') return 'alerta_clinico';
  if (nivel === 'desvio_ligeiro') return 'reavaliacao_60m';
  return e.altaHoje ? 'alta_prevista' : 'ativo';
}

/**
 * 1 = mais urgente. Vem sempre da situação atual, para baixar quando o doente melhora.
 * Níveis por confirmar por um clínico (docs/fase-0/perguntas-por-confirmar.md, ponto 10).
 */
export function prioridadeClinica(e: Pick<EpisodioUHD, 'estado' | 'visitaNaoProgramadaPendente'>): 1 | 2 | 3 {
  if (e.estado === 'alerta_su' || e.estado === 'alerta_clinico' || e.visitaNaoProgramadaPendente) return 1;
  return e.estado === 'reavaliacao_60m' ? 2 : 3;
}

/** Ordem das listas de internados: prioridade e, dentro da mesma, quem já está em alerta antes dos outros. */
export function ordemClinica(
  a: Pick<EpisodioUHD, 'riscoPrioridade' | 'estado' | 'nome'>,
  b: Pick<EpisodioUHD, 'riscoPrioridade' | 'estado' | 'nome'>,
): number {
  const semAlerta = (e: Pick<EpisodioUHD, 'estado'>) => (e.estado === 'alerta_su' || e.estado === 'alerta_clinico' ? 0 : 1);
  return a.riscoPrioridade - b.riscoPrioridade || semAlerta(a) - semAlerta(b) || a.nome.localeCompare(b.nome, 'pt');
}

export function comPrioridade(e: EpisodioUHD): EpisodioUHD {
  return { ...e, riscoPrioridade: prioridadeClinica(e) };
}

/** Estado e prioridade a partir dos sinais vitais que o doente já traz (admissão, alta anulada). */
export function comSituacaoClinica(e: EpisodioUHD): EpisodioUHD {
  return comPrioridade({ ...e, estado: estadoPorSinais(e) });
}

/**
 * Reavaliação pedida por um desvio ligeiro. `prazo` nulo: a última leitura não tem hora (veio da urgência ou é
 * antiga), por isso não se sabe quando acaba e o ecrã tem de o dizer.
 */
export function reavaliacaoPendente(
  e: Pick<EpisodioUHD, 'estado' | 'sinaisVitaisAtuais'>,
  agora: Date,
): { prazo: Date | null; atrasada: boolean } | null {
  if (e.estado !== 'reavaliacao_60m') return null;
  const medido = e.sinaisVitaisAtuais.medidoEm ? new Date(e.sinaisVitaisAtuais.medidoEm).getTime() : NaN;
  if (Number.isNaN(medido)) return { prazo: null, atrasada: false };
  const prazo = new Date(medido + PRAZO_REAVALIACAO_MIN * MIN_MS);
  return { prazo, atrasada: agora.getTime() > prazo.getTime() };
}

/**
 * Equipa em casa do doente há mais do dobro do tempo previsto, sem saída registada. Confirmar que está bem adia o
 * aviso por mais um tempo previsto; não o desliga.
 */
export function segurancaEquipaPorConfirmar(
  e: Pick<
    EpisodioUHD,
    'estado' | 'checkInAt' | 'checkOutAt' | 'tempoPrevistoMin' | 'loneWorkerOverdue' | 'equipaSeguraEm'
  >,
  agora: Date,
): boolean {
  if (e.estado === 'alta_concluida') return false;
  if (e.loneWorkerOverdue) return true;
  if (!e.checkInAt || (e.checkOutAt && e.checkOutAt >= e.checkInAt)) return false;
  const chegada = dataHoraDeLisboa(agora, e.checkInAt).getTime();
  const limiteVisita = chegada + 2 * e.tempoPrevistoMin * MIN_MS;
  const confirmada = e.equipaSeguraEm ? new Date(e.equipaSeguraEm).getTime() : NaN;
  const limite = confirmada >= chegada ? Math.max(limiteVisita, confirmada + e.tempoPrevistoMin * MIN_MS) : limiteVisita;
  return agora.getTime() > limite;
}
