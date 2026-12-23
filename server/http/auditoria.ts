import type { Tx } from '../db/cliente';
import { auditoriaAcessos } from '../db/esquema';

export interface AcessoRegistado {
  utilizadorId: string | null;
  acao: string;
  entidade?: string;
  entidadeId?: string;
  ip?: string;
}

export async function registarAcesso(tx: Tx, acesso: AcessoRegistado): Promise<void> {
  await tx.insert(auditoriaAcessos).values({
    utilizadorId: acesso.utilizadorId,
    acao: acesso.acao,
    entidade: acesso.entidade ?? null,
    entidadeId: acesso.entidadeId ?? null,
    ip: acesso.ip ?? null,
  });
}
