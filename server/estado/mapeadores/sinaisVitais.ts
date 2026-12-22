import { desc, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import { sinaisVitais } from '../../db/esquema';
import type { SinaisVitais } from '../../../src/types/uhd';

type LinhaSinais = typeof sinaisVitais.$inferSelect;
type Dono = { candidatoId: string } | { episodioId: string };

export function sinaisDeLinha(s: LinhaSinais): SinaisVitais {
  return {
    pas: s.pas,
    pad: s.pad,
    fc: s.fc,
    spo2: s.spo2,
    temp: s.temp,
    ...(s.lactato !== null && { lactato: s.lactato }),
    ...(s.pcr !== null && { pcr: s.pcr }),
    registadoEm: s.registadoEmRotulo,
    ...(s.medidoEm !== null && { medidoEm: s.medidoEm.toISOString() }),
  };
}

/** Qualquer campo diferente (incluindo o rótulo `registadoEm`) conta como nova leitura. */
export function sinaisDiferem(a: SinaisVitais, b: SinaisVitais): boolean {
  return (
    a.pas !== b.pas || a.pad !== b.pad || a.fc !== b.fc || a.spo2 !== b.spo2 || a.temp !== b.temp ||
    (a.lactato ?? null) !== (b.lactato ?? null) || (a.pcr ?? null) !== (b.pcr ?? null) ||
    a.registadoEm !== b.registadoEm || (a.medidoEm ?? null) !== (b.medidoEm ?? null)
  );
}

export async function inserirSinais(tx: Tx, doenteId: string, dono: Dono, s: SinaisVitais, agora: Date): Promise<void> {
  await tx.insert(sinaisVitais).values({
    doenteId,
    ...dono,
    pas: s.pas,
    pad: s.pad,
    fc: s.fc,
    spo2: s.spo2,
    temp: s.temp,
    lactato: s.lactato ?? null,
    pcr: s.pcr ?? null,
    registadoEmRotulo: s.registadoEm,
    registadoEm: agora,
    medidoEm: s.medidoEm ? new Date(s.medidoEm) : null,
  });
}

/** Última leitura (por `registado_em`, `ordem_insercao`) de cada candidato, indexada pelo id. */
export async function ultimosSinaisCandidatos(tx: Tx, ids: string[]): Promise<Map<string, SinaisVitais>> {
  const linhas = await tx
    .selectDistinctOn([sinaisVitais.candidatoId])
    .from(sinaisVitais)
    .where(inArray(sinaisVitais.candidatoId, ids))
    .orderBy(sinaisVitais.candidatoId, desc(sinaisVitais.registadoEm), desc(sinaisVitais.ordemInsercao));
  return new Map(linhas.map((l) => [l.candidatoId!, sinaisDeLinha(l)]));
}

/**
 * Leitura atual de cada episódio, indexada pelo id: a medida mais recentemente (uma leitura feita sem rede pode
 * chegar depois de outra mais nova). As leituras sem hora de medição são as da admissão ou anteriores a este campo.
 */
export async function ultimosSinaisEpisodios(tx: Tx, ids: string[]): Promise<Map<string, SinaisVitais>> {
  const linhas = await tx
    .selectDistinctOn([sinaisVitais.episodioId])
    .from(sinaisVitais)
    .where(inArray(sinaisVitais.episodioId, ids))
    .orderBy(
      sinaisVitais.episodioId,
      sql`${sinaisVitais.medidoEm} desc nulls last`,
      desc(sinaisVitais.registadoEm),
      desc(sinaisVitais.ordemInsercao),
    );
  return new Map(linhas.map((l) => [l.episodioId!, sinaisDeLinha(l)]));
}
