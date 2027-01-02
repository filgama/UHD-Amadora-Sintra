/** Código SQLSTATE (ou de rede do Node) do erro; o Drizzle embrulha-o em `cause`. */
export function codigoPg(e: unknown): string | undefined {
  for (let atual = e, n = 0; atual && n < 5; atual = (atual as { cause?: unknown }).cause, n++) {
    const codigo = (atual as { code?: unknown }).code;
    if (typeof codigo === 'string') return codigo;
  }
  return undefined;
}

const SEM_LIGACAO = /^(08...|57P0[1-3]|53300|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EPIPE|ENOTFOUND)$/;

/** A base não está acessível (a reiniciar, sem rede, sem ligações livres): vale a pena tentar mais tarde. */
export function baseIndisponivel(e: unknown): boolean {
  const codigo = codigoPg(e);
  if (codigo && SEM_LIGACAO.test(codigo)) return true;
  for (let atual = e, n = 0; atual && n < 5; atual = (atual as { cause?: unknown }).cause, n++) {
    // O `pg` não dá código a estes dois.
    if (atual instanceof Error && /^(timeout exceeded when trying to connect|Connection terminated)/.test(atual.message)) return true;
  }
  return false;
}
