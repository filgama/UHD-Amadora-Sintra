const JANELA_MS = 15 * 60_000;
/** Falhas da mesma conta a partir do mesmo endereço. Juntar os dois evita que alguém de fora bloqueie a conta de um colega. */
const MAX_POR_CONTA = 10;
/** Falhas do mesmo endereço, qualquer que seja a conta. Alto, porque um hospital inteiro pode sair pelo mesmo endereço. */
const MAX_POR_ENDERECO = 100;

/**
 * Limite de tentativas de entrada. Vive na memória do servidor: recomeça se ele reiniciar e não é partilhado entre
 * vários servidores.
 */
export function criarLimiteTentativas() {
  const falhas = new Map<string, number[]>();
  const chaves = (conta: string, ip: string) =>
    [
      [`c:${ip}:${conta.trim().toLowerCase().slice(0, 100)}`, MAX_POR_CONTA],
      [`i:${ip}`, MAX_POR_ENDERECO],
    ] as const;
  const recentes = (chave: string, agora: number) => (falhas.get(chave) ?? []).filter((t) => agora - t < JANELA_MS);

  return {
    /** Minutos de espera, ou 0 se pode tentar. */
    espera(conta: string, ip: string, agora: number): number {
      const ate = chaves(conta, ip).map(([chave, max]) => {
        const r = recentes(chave, agora);
        return r.length >= max ? r[r.length - max] + JANELA_MS : 0;
      });
      const fim = Math.max(...ate);
      return fim > agora ? Math.ceil((fim - agora) / 60_000) : 0;
    },
    /** Conta-se antes de validar, para muitos pedidos ao mesmo tempo não passarem todos. */
    contar(conta: string, ip: string, agora: number): void {
      for (const [chave, lista] of falhas) if (agora - lista[lista.length - 1] >= JANELA_MS) falhas.delete(chave);
      for (const [chave] of chaves(conta, ip)) falhas.set(chave, [...recentes(chave, agora), agora]);
    },
    /** Entrada certa: a conta recomeça e esta tentativa não conta para o endereço. */
    acertou(conta: string, ip: string): void {
      const [[daConta], [doEndereco]] = chaves(conta, ip);
      falhas.delete(daConta);
      const resto = (falhas.get(doEndereco) ?? []).slice(0, -1);
      if (resto.length > 0) falhas.set(doEndereco, resto);
      else falhas.delete(doEndereco);
    },
  };
}
