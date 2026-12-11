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
