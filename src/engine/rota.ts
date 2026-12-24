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

/** Doentes que contam para rotas, mala e Modo Terreno. */
export function naRota(e: EpisodioUHD): boolean {
  return e.estado !== 'alta_concluida' && e.estado !== 'alerta_su' && !semVisitaHoje(e);
}
