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

const ehHistorico = (x: { id: string }) => x.id.startsWith('hist-');

/** Estado sem as entidades do histórico de métricas (`seedHistoricoMetricas`, ids `hist-…`). */
export function semHistoricoMetricas<T extends { candidatos: { id: string }[]; episodios: { id: string }[]; recusas: { id: string }[]; avaliacoesUHD: { id: string }[]; monitorizacoes: { id: string }[]; pedidosNaoProgramados: { id: string }[] }>(estado: T): T {
  return {
    ...estado,
    candidatos: estado.candidatos.filter((x) => !ehHistorico(x)),
    episodios: estado.episodios.filter((x) => !ehHistorico(x)),
    recusas: estado.recusas.filter((x) => !ehHistorico(x)),
    avaliacoesUHD: estado.avaliacoesUHD.filter((x) => !ehHistorico(x)),
    monitorizacoes: estado.monitorizacoes.filter((x) => !ehHistorico(x)),
    pedidosNaoProgramados: estado.pedidosNaoProgramados.filter((x) => !ehHistorico(x)),
  };
}

export const contarHistorico = (xs: { id: string }[]): number => xs.filter(ehHistorico).length;
