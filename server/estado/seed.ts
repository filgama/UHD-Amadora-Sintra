import { construirEstadoSeed } from '../../src/dominio/estadoInicial';
import { normalizarRegistoRecusa } from '../../src/engine/uhdAssessment';
import { PERFIS_PILOTO } from '../../src/engine/policyPermissions';
import type { EstadoDominio } from '../../shared/estado';

/** Estado de demonstração: o seed do domínio, com as recusas normalizadas como o carregamento as devolve. */
export function estadoSeedDemo(): EstadoDominio {
  const s = construirEstadoSeed();
  return { ...s, recusas: s.recusas.map(normalizarRegistoRecusa) };
}

export { PERFIS_PILOTO };

export { doentesHistoricoMetricas } from './seedHistorico';
