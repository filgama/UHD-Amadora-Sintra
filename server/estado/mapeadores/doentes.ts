import { eq, sql } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import { doentes } from '../../db/esquema';

export interface DadosDoente {
  processo: string;
  nome: string;
  idade: number;
  sexo: 'M' | 'F';
  moradaFiscalHL7: string;
}

/** Idade em anos completos de `dataNascimento` (YYYY-MM-DD) à data `agora` (UTC). */
export function idadeEm(dataNascimento: string, agora: Date): number {
  const [a, m, d] = dataNascimento.split('-').map(Number);
  let idade = agora.getUTCFullYear() - a;
  const mes = agora.getUTCMonth() + 1;
  if (mes < m || (mes === m && agora.getUTCDate() < d)) idade -= 1;
  return idade;
}

/**
 * Upsert por `processo`; devolve o `id` do doente. Os dados clínicos só trazem a idade,
 * por isso `data_nascimento` é 1 de janeiro de (ano(agora) − idade).
 */
export async function garantirDoente(tx: Tx, dados: DadosDoente, agora: Date): Promise<string> {
  const dataNascimento = `${String(agora.getUTCFullYear() - dados.idade).padStart(4, '0')}-01-01`;
  const valores = {
    nome: dados.nome,
    dataNascimento,
    sexo: dados.sexo,
    moradaFiscalHl7: dados.moradaFiscalHL7,
  };
  const [linha] = await tx
    .insert(doentes)
    .values({ processo: dados.processo, ...valores, criadoEm: agora, atualizadoEm: agora })
    .onConflictDoUpdate({
      target: doentes.processo,
      set: { ...valores, versao: sql`${doentes.versao} + 1`, atualizadoEm: agora },
      setWhere: sql`(${doentes.nome}, ${doentes.dataNascimento}, ${doentes.sexo}, ${doentes.moradaFiscalHl7}) is distinct from (excluded.nome, excluded.data_nascimento, excluded.sexo, excluded.morada_fiscal_hl7)`,
    })
    .returning({ id: doentes.id });
  if (linha) return linha.id;
  // Nada mudou: o DO UPDATE não correu e o RETURNING veio vazio.
  const [existente] = await tx.select({ id: doentes.id }).from(doentes).where(eq(doentes.processo, dados.processo));
  return existente.id;
}
