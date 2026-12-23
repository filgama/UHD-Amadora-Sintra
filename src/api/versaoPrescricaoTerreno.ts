import type { EstadoRedeTerreno } from '../types/uhd';

/**
 * Versão da prescrição sobre a qual a equipa de terreno age. Só em modo demonstração (MODO_DEMO=true), fora
 * da rede interna HFF, simula a versão em cache (versão − 1 se o servidor já a alterou) para demonstrar a
 * deteção de conflitos; caso contrário é a versão atual conhecida.
 */
export function versaoBasePrescricaoTerreno(versaoAtual: number, rede: EstadoRedeTerreno, modoDemo: boolean): number {
  if (!modoDemo || rede === 'rede_hospital_hff') return versaoAtual;
  return Math.max(1, versaoAtual - 1);
}
