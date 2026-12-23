import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import { utilizadorGruposAd, utilizadores } from '../../db/esquema';
import { resolverRBACPorGruposAD } from '../../../src/engine/policyPermissions';
import type { PerfilUtilizador } from '../../../src/types/uhd';

export type PerfilComVersao = PerfilUtilizador & { versao: number };

type LinhaUtilizador = typeof utilizadores.$inferSelect;

function paraPerfil(linha: LinhaUtilizador, gruposAD: string[]): PerfilComVersao {
  // `podeEditarPolitica` / `podeAcederBackoffice` não são guardados: derivam dos grupos AD.
  const rbac = resolverRBACPorGruposAD(gruposAD);
  return {
    id: linha.id,
    nome: linha.nome,
    cargo: linha.cargo,
    upn: linha.upn,
    samAccountName: linha.samAccountName,
    numeroMecanografico: linha.numeroMecanografico,
    gruposAD,
    role: linha.role,
    podeEditarPolitica: rbac.podeEditarPolitica,
    podeAcederBackoffice: rbac.podeAcederBackoffice,
    versao: linha.versao,
  };
}

async function gruposPorUtilizador(tx: Tx, ids: string[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>();
  if (ids.length === 0) return mapa;
  const linhas = await tx
    .select()
    .from(utilizadorGruposAd)
    .where(inArray(utilizadorGruposAd.utilizadorId, ids))
    .orderBy(asc(utilizadorGruposAd.utilizadorId), asc(utilizadorGruposAd.ordem));
  for (const l of linhas) {
    const lista = mapa.get(l.utilizadorId) ?? [];
    lista.push(l.grupoAd);
    mapa.set(l.utilizadorId, lista);
  }
  return mapa;
}

/** Insere ou atualiza perfis (por `id`), substituindo os respetivos grupos AD. */
export async function gravarUtilizadores(tx: Tx, perfis: PerfilUtilizador[]): Promise<void> {
  for (const p of perfis) {
    const valores = {
      nome: p.nome,
      cargo: p.cargo,
      upn: p.upn,
      samAccountName: p.samAccountName,
      numeroMecanografico: p.numeroMecanografico,
      role: p.role,
    };
    await tx
      .insert(utilizadores)
      .values({ id: p.id, ...valores })
      .onConflictDoUpdate({
        target: utilizadores.id,
        set: { ...valores, versao: sql`${utilizadores.versao} + 1`, atualizadoEm: sql`now()` },
      });
    await tx.delete(utilizadorGruposAd).where(eq(utilizadorGruposAd.utilizadorId, p.id));
    if (p.gruposAD.length > 0) {
      await tx
        .insert(utilizadorGruposAd)
        .values(p.gruposAD.map((grupoAd, ordem) => ({ utilizadorId: p.id, grupoAd, ordem })));
    }
  }
}

export async function carregarUtilizadores(tx: Tx): Promise<PerfilComVersao[]> {
  const linhas = await tx.select().from(utilizadores).orderBy(asc(utilizadores.criadoEm), asc(utilizadores.id));
  const grupos = await gruposPorUtilizador(tx, linhas.map((l) => l.id));
  return linhas.map((l) => paraPerfil(l, grupos.get(l.id) ?? []));
}

/** Procura por UPN, samAccountName, nome curto (antes do @) ou nº mecanográfico, como `autenticarUtilizadorAD`. */
export async function carregarPerfilPorIdentificador(
  tx: Tx,
  id: string
): Promise<PerfilComVersao | null> {
  const idLimpo = id.trim().toLowerCase();
  if (!idLimpo) return null;
  const [linha] = await tx
    .select()
    .from(utilizadores)
    .where(
      sql`lower(${utilizadores.upn}) = ${idLimpo}
        or lower(${utilizadores.samAccountName}) = ${idLimpo}
        or lower(split_part(${utilizadores.upn}, '@', 1)) = ${idLimpo}
        or ${utilizadores.numeroMecanografico} = ${idLimpo}`
    )
    .limit(1);
  if (!linha) return null;
  const grupos = await gruposPorUtilizador(tx, [linha.id]);
  return paraPerfil(linha, grupos.get(linha.id) ?? []);
}

export async function carregarPerfilPorId(tx: Tx, id: string): Promise<PerfilComVersao | null> {
  const [linha] = await tx.select().from(utilizadores).where(eq(utilizadores.id, id)).limit(1);
  if (!linha) return null;
  const grupos = await gruposPorUtilizador(tx, [linha.id]);
  return paraPerfil(linha, grupos.get(linha.id) ?? []);
}
