import type { ContextoComando } from '../../../shared/estado';
import { PERFIS_PILOTO } from '../../engine/policyPermissions';
import type { RoleUtilizador } from '../../types/uhd';

export const AGORA_COMANDOS_TESTE = new Date('2026-12-11T09:00:00Z');

export function ctxTeste(
  perfilRole: RoleUtilizador,
  overrides: Partial<ContextoComando> = {},
): ContextoComando {
  const perfil = PERFIS_PILOTO.find((p) => p.role === perfilRole);
  if (!perfil) throw new Error(`Perfil piloto inexistente: ${perfilRole}`);
  return { agora: AGORA_COMANDOS_TESTE, perfil, modoDemo: true, ...overrides };
}
