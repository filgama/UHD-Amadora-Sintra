/**
 * Alterações de um utilizador a um registo, para as reaplicar sobre a versão mais recente conhecida.
 * Usado na sincronização do candidato durante a avaliação: cada edição envia só os campos que o
 * utilizador mudou, por cima do que o servidor já devolveu (incluindo os comandos anteriores do mesmo
 * utilizador), em vez de um objeto inteiro construído a partir de um estado já ultrapassado.
 */
export type Alteracoes = Record<string, unknown>;

const eObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Campos de `editado` diferentes de `base` (um nível dentro de objetos; `versao` ignorada). */
export function calcularAlteracoes<T extends object>(base: T, editado: T): Alteracoes {
  const alteracoes: Alteracoes = {};
  const b = base as Record<string, unknown>;
  for (const [chave, valor] of Object.entries(editado)) {
    if (chave === 'versao' || igual(b[chave], valor)) continue;
    if (eObjeto(valor) && eObjeto(b[chave])) {
      const anterior = b[chave] as Record<string, unknown>;
      alteracoes[chave] = Object.fromEntries(
        Object.entries(valor).filter(([k, v]) => !igual(anterior[k], v))
      );
    } else {
      alteracoes[chave] = valor;
    }
  }
  return alteracoes;
}

/** `recente` com as `alteracoes` aplicadas (objetos fundidos a um nível). Mantém a `versao` de `recente`. */
export function aplicarAlteracoes<T extends object>(recente: T, alteracoes: Alteracoes): T {
  const r: Record<string, unknown> = { ...(recente as Record<string, unknown>) };
  for (const [chave, valor] of Object.entries(alteracoes)) {
    r[chave] = eObjeto(valor) && eObjeto(r[chave]) ? { ...(r[chave] as object), ...valor } : valor;
  }
  return r as T;
}
