/**
 * Alterações de um utilizador a um registo, para as reaplicar sobre a versão mais recente conhecida.
 * Usado na sincronização do candidato durante a avaliação: cada edição envia só os campos que o
 * utilizador mudou (o servidor funde-os no candidato guardado, incluindo os comandos anteriores do mesmo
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

/** Campos da morada de internamento que a UI edita no candidato (o resto vem do servidor). */
const CAMPOS_MORADA_EDITAVEIS = ['texto', 'freguesia', 'concelho', 'codigoPostal', 'pinConfirmadoManualmente'] as const;

/**
 * Entrada de `atualizarCandidato` a partir das alterações do utilizador: só a validação humana e o
 * texto, localidade e pin da morada, com a `versao` mais recente conhecida (o servidor funde-as no candidato guardado).
 * `null` quando nada editável mudou.
 */
export function entradaAtualizarCandidato(
  id: string,
  versao: number | undefined,
  alteracoes: Alteracoes
): { id: string; versao: number | undefined; validacao?: Record<string, unknown>; moradaInternamento?: Record<string, unknown> } | null {
  const validacao = eObjeto(alteracoes.validacao) && Object.keys(alteracoes.validacao).length > 0 ? alteracoes.validacao : undefined;
  const moradaAlterada = eObjeto(alteracoes.moradaInternamento) ? alteracoes.moradaInternamento : {};
  const morada = Object.fromEntries(CAMPOS_MORADA_EDITAVEIS.filter((k) => k in moradaAlterada).map((k) => [k, moradaAlterada[k]]));
  if (!validacao && Object.keys(morada).length === 0) return null;
  return {
    id,
    versao,
    ...(validacao && { validacao }),
    ...(Object.keys(morada).length > 0 && { moradaInternamento: morada }),
  };
}
