import { semVersao } from './versao';
export { semVersao } from './versao';

export const AGORA_TESTE = new Date('2026-12-11T09:00:00Z');

/**
 * Estado sem a `versao` de linha de topo de cada entidade (coleções, política, configuração IT).
 * `EntradaAuditoriaPolitica.versao` (o policyId) é dado do domínio e mantém-se; `versao` aninhada também.
 */
export function semVersaoEstado<T extends object>(estado: T): T {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(estado)) {
    r[k] = k === 'auditoriaPolitica' ? v : Array.isArray(v) || (v !== null && typeof v === 'object' && 'versao' in v) ? semVersao(v) : v;
  }
  return r as T;
}
