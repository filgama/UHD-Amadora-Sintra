import { and, asc, eq, sql } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import { equipaCompetencias, equipaMembros, equipas } from '../../db/esquema';
import type { EquipaTurno } from '../../../src/types/uhd';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';

type Linha = typeof equipas.$inferSelect;

/** `time` do Postgres devolve "08:00:00"; o domínio usa "HH:MM". */
const hhmm = (t: string) => t.slice(0, 5);

function paraLinha(e: EquipaTurno) {
  return {
    nome: e.nome,
    viatura: e.viatura,
    turno: e.turno,
    horaSaida: e.horaSaida,
    horaFimTurno: e.horaFimTurno,
    ativa: e.ativa,
    telefone: e.telefoneDireto,
    ultimaLat: e.ultimaCoord.lat,
    ultimaLon: e.ultimaCoord.lon,
  };
}

function paraDominio(l: Linha, profissionais: string[], competencias: EquipaTurno['competencias']): EquipaTurno {
  return {
    versao: l.versao,
    id: l.id,
    nome: l.nome,
    viatura: l.viatura,
    turno: l.turno,
    horaSaida: hhmm(l.horaSaida),
    horaFimTurno: hhmm(l.horaFimTurno),
    ativa: l.ativa,
    profissionais,
    competencias,
    telefoneDireto: l.telefone,
    ultimaCoord: { lat: l.ultimaLat, lon: l.ultimaLon },
  };
}

export async function carregarEquipas(tx: Tx, _agora: Date): Promise<EquipaTurno[]> {
  // Sequencial: uma transação usa uma só ligação.
  const linhas = await tx.select().from(equipas).orderBy(asc(equipas.ordemInsercao));
  const membros = await tx.select().from(equipaMembros).orderBy(asc(equipaMembros.equipaId), asc(equipaMembros.ordem));
  const comps = await tx.select().from(equipaCompetencias).orderBy(asc(equipaCompetencias.equipaId), asc(equipaCompetencias.ordem));
  return linhas.map((l) =>
    paraDominio(
      l,
      membros.filter((m) => m.equipaId === l.id).map((m) => m.nome),
      comps.filter((c) => c.equipaId === l.id).map((c) => c.competencia)
    )
  );
}

async function reescreverFilhos(tx: Tx, e: EquipaTurno) {
  await tx.delete(equipaMembros).where(eq(equipaMembros.equipaId, e.id));
  await tx.delete(equipaCompetencias).where(eq(equipaCompetencias.equipaId, e.id));
  if (e.profissionais.length > 0) {
    await tx
      .insert(equipaMembros)
      .values(e.profissionais.map((nome, i) => ({ equipaId: e.id, ordem: i + 1, nome })));
  }
  if (e.competencias.length > 0) {
    await tx
      .insert(equipaCompetencias)
      .values(e.competencias.map((competencia, i) => ({ equipaId: e.id, competencia, ordem: i + 1 })));
  }
}

export async function gravarEquipa(
  tx: Tx,
  antes: EquipaTurno | undefined,
  depois: EquipaTurno | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(equipas).where(eq(equipas.id, antes.id)); // filhos em cascata
    return;
  }
  if (!antes) {
    await tx.insert(equipas).values({
      id: depois.id,
      ...paraLinha(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    await reescreverFilhos(tx, depois);
    return;
  }
  if (antes.versao === undefined) {
    throw new Error('gravarEquipa: `antes` tem de incluir `versao`.');
  }
  const atualizadas = await tx
    .update(equipas)
    .set({
      ...paraLinha(depois),
      versao: sql`${equipas.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(equipas.id, antes.id), eq(equipas.versao, antes.versao)))
    .returning({ id: equipas.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('equipas', antes.id);
  await reescreverFilhos(tx, { ...depois, id: antes.id });
}
