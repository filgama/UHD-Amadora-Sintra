export const AGORA_TESTE = new Date('2026-12-11T09:00:00Z');

/**
 * Cópia sem a `versao` de topo (de cada elemento, se for array). NÃO recursivo:
 * `versao` aninhada (ex. `EpisodioUHD.prescricao.versao`) é dado do domínio.
 */
export function semVersao<T>(x: T): T {
  const retirar = (o: unknown) => {
    if (o === null || typeof o !== 'object' || o instanceof Date) return o;
    const { versao: _v, ...resto } = o as Record<string, unknown>;
    return resto;
  };
  return (Array.isArray(x) ? x.map(retirar) : retirar(x)) as T;
}

/**
 * Estado sem a `versao` de topo de cada entidade (de todas as coleções, da política e da configuração IT).
 * Não é recursivo: `versao` aninhada (ex. `prescricao.versao`) é dado do domínio.
 */
export function semVersaoEstado<T extends object>(estado: T): T {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(estado)) {
    r[k] = Array.isArray(v) || (v !== null && typeof v === 'object' && 'versao' in v) ? semVersao(v) : v;
  }
  return r as T;
}
