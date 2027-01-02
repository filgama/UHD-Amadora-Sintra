import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import {
  amostrasBiologicas,
  doentes,
  episodiosUhd,
  equipamentos,
  indicadoresDiarios,
  malaVerificacoes,
} from '../../db/esquema';
import type { AmostraBiologica, EquipamentoHospitalar } from '../../../src/types/uhd';
import { dataLisboa } from '../datas';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';

/** `time` do Postgres devolve "08:00:00"; o domínio usa "HH:MM". */
const hhmm = (t: string) => t.slice(0, 5);

/** `nomeDoente` único ponto de verdade: episódio → doente. */
async function nomesPorEpisodio(tx: Tx, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const linhas = await tx
    .select({ id: episodiosUhd.id, nome: doentes.nome })
    .from(episodiosUhd)
    .innerJoin(doentes, eq(doentes.id, episodiosUhd.doenteId))
    .where(inArray(episodiosUhd.id, ids));
  return new Map(linhas.map((l) => [l.id, l.nome]));
}

// ---------------------------------------------------------------- amostras

function linhaAmostra(a: AmostraBiologica) {
  return {
    episodioId: a.episodioId,
    equipaId: a.equipaId,
    tipoAnalise: a.tipoAnalise,
    refrigerada: a.refrigerada,
    colhidaEm: new Date(a.colhidaEmMs),
    limiteEstabilidadeMin: a.limiteEstabilidadeMin,
    estado: a.estado,
    entregueEm: a.entregueEm ?? null,
  };
}

export async function carregarAmostras(tx: Tx, _agora: Date, filtro?: SQL): Promise<AmostraBiologica[]> {
  const linhas = await tx.select().from(amostrasBiologicas).where(filtro).orderBy(asc(amostrasBiologicas.ordemInsercao));
  const nomes = await nomesPorEpisodio(tx, [...new Set(linhas.map((l) => l.episodioId))]);
  return linhas.map((l) => ({
    versao: l.versao,
    id: l.id,
    episodioId: l.episodioId,
    nomeDoente: nomes.get(l.episodioId) ?? '',
    equipaId: l.equipaId,
    tipoAnalise: l.tipoAnalise,
    refrigerada: l.refrigerada,
    colhidaEmMs: l.colhidaEm.getTime(),
    limiteEstabilidadeMin: l.limiteEstabilidadeMin,
    estado: l.estado,
    ...(l.entregueEm !== null ? { entregueEm: hhmm(l.entregueEm) } : {}),
  }));
}

export async function gravarAmostra(
  tx: Tx,
  antes: AmostraBiologica | undefined,
  depois: AmostraBiologica | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(amostrasBiologicas).where(eq(amostrasBiologicas.id, antes.id));
    return;
  }
  if (!antes) {
    await tx.insert(amostrasBiologicas).values({
      id: depois.id,
      ...linhaAmostra(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    return;
  }
  if (antes.versao === undefined) throw new Error('gravarAmostra: `antes` tem de incluir `versao`.');
  const atualizadas = await tx
    .update(amostrasBiologicas)
    .set({
      ...linhaAmostra(depois),
      versao: sql`${amostrasBiologicas.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(amostrasBiologicas.id, antes.id), eq(amostrasBiologicas.versao, antes.versao)))
    .returning({ id: amostrasBiologicas.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('amostras_biologicas', antes.id);
}

// ------------------------------------------------------------ equipamentos

function linhaEquipamento(e: EquipamentoHospitalar) {
  return {
    codigoPatrimonio: e.codigoPatrimonio,
    nome: e.nome,
    episodioId: e.episodioId ?? null,
    equipaId: e.equipaId ?? null,
    estado: e.estado,
    ultimaAtualizacaoRotulo: e.ultimaAtualizacao,
  };
}

export async function carregarEquipamentos(tx: Tx, _agora: Date): Promise<EquipamentoHospitalar[]> {
  const linhas = await tx.select().from(equipamentos).orderBy(asc(equipamentos.ordemInsercao));
  const nomes = await nomesPorEpisodio(
    tx,
    [...new Set(linhas.map((l) => l.episodioId).filter((x): x is string => x !== null))]
  );
  return linhas.map((l) => ({
    versao: l.versao,
    id: l.id,
    codigoPatrimonio: l.codigoPatrimonio,
    nome: l.nome,
    ...(l.episodioId !== null ? { episodioId: l.episodioId } : {}),
    ...(l.episodioId !== null && nomes.has(l.episodioId) ? { nomeDoente: nomes.get(l.episodioId) } : {}),
    ...(l.equipaId !== null ? { equipaId: l.equipaId } : {}),
    estado: l.estado,
    ultimaAtualizacao: l.ultimaAtualizacaoRotulo,
  }));
}

export async function gravarEquipamento(
  tx: Tx,
  antes: EquipamentoHospitalar | undefined,
  depois: EquipamentoHospitalar | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(equipamentos).where(eq(equipamentos.id, antes.id));
    return;
  }
  if (!antes) {
    await tx.insert(equipamentos).values({
      id: depois.id,
      ...linhaEquipamento(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    return;
  }
  if (antes.versao === undefined) throw new Error('gravarEquipamento: `antes` tem de incluir `versao`.');
  const atualizadas = await tx
    .update(equipamentos)
    .set({
      ...linhaEquipamento(depois),
      versao: sql`${equipamentos.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(equipamentos.id, antes.id), eq(equipamentos.versao, antes.versao)))
    .returning({ id: equipamentos.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('equipamentos', antes.id);
}

// -------------------------------------------------------------------- mala

/** Verificações do dia (Europe/Lisbon) de `agora`; outros dias não aparecem. */
export async function carregarMala(tx: Tx, agora: Date): Promise<Record<string, boolean>> {
  const linhas = await tx
    .select({ chave: malaVerificacoes.itemChave, verificado: malaVerificacoes.verificado })
    .from(malaVerificacoes)
    .where(eq(malaVerificacoes.data, dataLisboa(agora)))
    .orderBy(asc(malaVerificacoes.itemChave));
  return Object.fromEntries(linhas.map((l) => [l.chave, l.verificado]));
}

/** Aplica só a diferença: chaves novas/alteradas fazem upsert, chaves removidas apagam a linha. */
export async function gravarMala(
  tx: Tx,
  antes: Record<string, boolean>,
  depois: Record<string, boolean>,
  ctx: ContextoGravacao
): Promise<void> {
  const data = dataLisboa(ctx.agora);
  const removidas = Object.keys(antes).filter((k) => !(k in depois));
  if (removidas.length > 0) {
    await tx
      .delete(malaVerificacoes)
      .where(and(eq(malaVerificacoes.data, data), inArray(malaVerificacoes.itemChave, removidas)));
  }
  const alteradas = Object.entries(depois).filter(([k, v]) => !(k in antes) || antes[k] !== v);
  if (alteradas.length === 0) return;
  await tx
    .insert(malaVerificacoes)
    .values(
      alteradas.map(([itemChave, verificado]) => ({
        data,
        itemChave,
        verificado,
        verificadoPor: ctx.utilizadorId,
        verificadoEm: ctx.agora,
      }))
    )
    .onConflictDoUpdate({
      target: [malaVerificacoes.data, malaVerificacoes.itemChave],
      set: {
        verificado: sql`excluded.verificado`,
        verificadoPor: sql`excluded.verificado_por`,
        verificadoEm: sql`excluded.verificado_em`,
      },
    });
}

// -------------------------------------------------------------- indicadores

export async function carregarKmPoupados(tx: Tx, agora: Date): Promise<number> {
  const [l] = await tx
    .select({ km: indicadoresDiarios.kmPoupados })
    .from(indicadoresDiarios)
    .where(eq(indicadoresDiarios.data, dataLisboa(agora)));
  return l ? Number(l.km) : 0;
}

/**
 * Compare-and-set: só grava se o valor de hoje ainda for `antes` (0 se ainda não há linha); caso contrário
 * lança `ConflitoVersaoError` (duas otimizações de rota concorrentes não perdem um incremento).
 */
export async function gravarKmPoupados(tx: Tx, antes: number, km: number, ctx: ContextoGravacao): Promise<void> {
  const data = dataLisboa(ctx.agora);
  const valor = km.toFixed(1);
  const atualizadas = await tx
    .update(indicadoresDiarios)
    .set({ kmPoupados: valor, atualizadoEm: ctx.agora, atualizadoPor: ctx.utilizadorId })
    .where(and(eq(indicadoresDiarios.data, data), eq(indicadoresDiarios.kmPoupados, antes.toFixed(1))))
    .returning({ data: indicadoresDiarios.data });
  if (atualizadas.length > 0) return;
  if (antes === 0) {
    const inseridas = await tx
      .insert(indicadoresDiarios)
      .values({ data, kmPoupados: valor, atualizadoEm: ctx.agora, atualizadoPor: ctx.utilizadorId })
      .onConflictDoNothing()
      .returning({ data: indicadoresDiarios.data });
    if (inseridas.length > 0) return;
  }
  throw new ConflitoVersaoError('indicadores_diarios', data);
}
