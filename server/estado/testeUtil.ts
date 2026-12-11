export const AGORA_TESTE = new Date('2026-12-11T09:00:00Z');

/** Cópia profunda sem qualquer chave `versao` (recursivo por arrays e objetos). */
export function semVersao<T>(x: T): T {
  if (Array.isArray(x)) return x.map((e) => semVersao(e)) as unknown as T;
  if (x !== null && typeof x === 'object' && !(x instanceof Date)) {
    const saida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      if (k !== 'versao') saida[k] = semVersao(v);
    }
    return saida as T;
  }
  return x;
}
