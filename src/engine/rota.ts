import type { EpisodioUHD } from '../types/uhd';

/** Alerta clínico ou pedido de visita por resolver: precisa de alguém hoje. */
export function precisaDeVisita(e: Pick<EpisodioUHD, 'estado' | 'visitaNaoProgramadaPendente'>): boolean {
  return e.estado === 'alerta_clinico' || Boolean(e.visitaNaoProgramadaPendente);
}

/**
 * Só um «não» expresso na reunião de hoje tira um doente da rota. Volta a entrar se a visita afinal começou ou se
 * ficou em alerta depois da decisão.
 */
export function semVisitaHoje(e: EpisodioUHD): boolean {
  const d = e.decisaoHoje;
  if (!d || d.visita || e.checkInAt || e.visitaConcluidaHoje) return false;
  if (!precisaDeVisita(e)) return true;
  const medidoEm = e.sinaisVitaisAtuais.medidoEm;
  const alertaNovo = medidoEm !== undefined && Date.parse(medidoEm) > Date.parse(d.em);
  return d.emAlerta && !alertaNovo;
}

/**
 * Doentes que contam para rotas, mala e Modo Terreno. Quem foi para o hospital sai da rota, menos enquanto a equipa
 * estiver lá em casa: tem de poder registar a saída.
 */
export function naRota(e: EpisodioUHD): boolean {
  if (e.estado === 'alta_concluida') return false;
  if (e.estado === 'alerta_su') return Boolean(e.checkInAt) && !e.checkOutAt && !e.visitaConcluidaHoje;
  return !semVisitaHoje(e);
}
