import type { EquipamentoHospitalar } from '../types/uhd';

/** Coleções com dados de doentes guardadas no dispositivo. */
export interface DadosClinicosDispositivo {
  candidatos: unknown[];
  episodios: unknown[];
  amostras: unknown[];
  recusas: unknown[];
  eventosLog: unknown[];
  conflitos: unknown[];
  monitorizacoes: unknown[];
  avaliacoesUHD: unknown[];
  pedidosNaoProgramados: unknown[];
  malaCheckedIds: Record<string, boolean>;
  equipamentos: EquipamentoHospitalar[];
}

/**
 * Remove todos os dados de doentes do estado local, mantendo o que não os identifica
 * (equipas, inventário de equipamento, política de elegibilidade, auditoria e configuração IT).
 */
export function removerDadosClinicosDispositivo<T extends DadosClinicosDispositivo>(estado: T): T {
  return {
    ...estado,
    candidatos: [],
    episodios: [],
    amostras: [],
    recusas: [],
    eventosLog: [],
    conflitos: [],
    monitorizacoes: [],
    avaliacoesUHD: [],
    pedidosNaoProgramados: [],
    malaCheckedIds: {},
    equipamentos: estado.equipamentos.map(
      ({ episodioId: _episodioId, nomeDoente: _nomeDoente, ...inventario }) => inventario
    ),
  };
}
