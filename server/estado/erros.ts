export interface ContextoGravacao {
  utilizadorId: string | null;
  agora: Date;
}

export class ConflitoVersaoError extends Error {
  constructor(
    readonly tabela: string,
    readonly id: string
  ) {
    super(`Conflito de versão em ${tabela} (${id}): o registo foi alterado entretanto.`);
    this.name = 'ConflitoVersaoError';
  }
}
