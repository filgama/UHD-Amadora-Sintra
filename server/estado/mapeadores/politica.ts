import { and, asc, eq, sql } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import {
  auditoriaPolitica,
  criterioValoresPermitidos,
  criteriosElegibilidade,
  diagnosticosElegiveis,
  politicasElegibilidade,
} from '../../db/esquema';
import type {
  CriterioElegibilidade,
  EntradaAuditoriaPolitica,
  PoliticaElegibilidade,
} from '../../../src/types/uhd';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';

const TABELA = 'politicas_elegibilidade';

// ------------------------------------------------------------------ política

/** A política ativa (com `versao` da linha) ou `null` se ainda não há nenhuma. */
export async function carregarPolitica(tx: Tx): Promise<PoliticaElegibilidade | null> {
  const [p] = await tx.select().from(politicasElegibilidade).where(eq(politicasElegibilidade.ativa, true));
  if (!p) return null;
  // Sequencial: uma transação usa uma só ligação.
  const crit = await tx.select().from(criteriosElegibilidade).where(eq(criteriosElegibilidade.politicaId, p.id)).orderBy(asc(criteriosElegibilidade.ordem));
  const valores = await tx.select().from(criterioValoresPermitidos).where(eq(criterioValoresPermitidos.politicaId, p.id)).orderBy(asc(criterioValoresPermitidos.ordem));
  const diags = await tx.select().from(diagnosticosElegiveis).where(eq(diagnosticosElegiveis.politicaId, p.id)).orderBy(asc(diagnosticosElegiveis.ordem));
  const porCriterio = new Map<string, string[]>();
  for (const v of valores) {
    const lista = porCriterio.get(v.criterioId) ?? [];
    lista.push(v.valor);
    porCriterio.set(v.criterioId, lista);
  }
  return {
    versao: p.versao,
    policyId: p.id,
    nome: p.nome,
    normaReferencia: p.normaReferencia,
    atualizadoPor: p.atualizadoPorRotulo,
    atualizadoEm: p.atualizadoEmRotulo,
    diagnosticosElegiveis: diags.map((d) => ({ codigo: d.codigo, nome: d.nome })),
    criterios: crit.map((c): CriterioElegibilidade => {
      const permitidos = porCriterio.get(c.id);
      return {
        id: c.id,
        categoria: c.categoria as CriterioElegibilidade['categoria'],
        label: c.label,
        descricao: c.descricao,
        parametro: c.parametro as CriterioElegibilidade['parametro'],
        operador: c.operador as CriterioElegibilidade['operador'],
        ...(c.valorMin !== null && { valorMin: c.valorMin }),
        ...(c.valorMax !== null && { valorMax: c.valorMax }),
        ...(c.unidade !== null && { unidade: c.unidade }),
        ...(permitidos && { valoresPermitidos: permitidos }),
        severidadeFalha: c.severidadeFalha as CriterioElegibilidade['severidadeFalha'],
        ativo: c.ativo,
        origem: c.origem as CriterioElegibilidade['origem'],
      };
    }),
  };
}

function camposPolitica(p: PoliticaElegibilidade) {
  return {
    nome: p.nome,
    normaReferencia: p.normaReferencia,
    atualizadoPorRotulo: p.atualizadoPor,
    atualizadoEmRotulo: p.atualizadoEm,
  };
}

async function inserirFilhos(tx: Tx, p: PoliticaElegibilidade): Promise<void> {
  if (p.criterios.length > 0) {
    await tx.insert(criteriosElegibilidade).values(
      p.criterios.map((c, ordem) => ({
        politicaId: p.policyId,
        id: c.id,
        ordem,
        categoria: c.categoria,
        label: c.label,
        descricao: c.descricao,
        parametro: c.parametro,
        operador: c.operador,
        valorMin: c.valorMin ?? null,
        valorMax: c.valorMax ?? null,
        unidade: c.unidade ?? null,
        severidadeFalha: c.severidadeFalha,
        ativo: c.ativo,
        origem: c.origem,
      }))
    );
    const valores = p.criterios.flatMap((c) =>
      (c.valoresPermitidos ?? []).map((valor, ordem) => ({
        politicaId: p.policyId,
        criterioId: c.id,
        ordem,
        valor,
      }))
    );
    if (valores.length > 0) await tx.insert(criterioValoresPermitidos).values(valores);
  }
  if (p.diagnosticosElegiveis.length > 0) {
    await tx.insert(diagnosticosElegiveis).values(
      p.diagnosticosElegiveis.map((d, ordem) => ({ politicaId: p.policyId, codigo: d.codigo, ordem, nome: d.nome }))
    );
  }
}

async function apagarFilhos(tx: Tx, policyId: string): Promise<void> {
  // criterio_valores_permitidos cai em cascata com os critérios.
  await tx.delete(criteriosElegibilidade).where(eq(criteriosElegibilidade.politicaId, policyId));
  await tx.delete(diagnosticosElegiveis).where(eq(diagnosticosElegiveis.politicaId, policyId));
}

/**
 * `antes` = política ativa carregada (com `versao`); `depois` = nova política.
 * - sem `antes`: insere `depois` como ativa (falha com 23505 se já existir uma ativa);
 * - `policyId` diferente: publicação — a linha anterior passa a `ativa = false` (verificando a `versao`) e `depois`
 *   entra como nova linha ativa; o histórico (e os critérios) das versões anteriores mantém-se;
 * - mesmo `policyId`: edição no local da linha ativa, com verificação de `versao`;
 * - sem `depois`: apaga a linha de `antes` (e filhos).
 * Chamar dentro da transação do comando.
 */
export async function gravarPolitica(
  tx: Tx,
  antes: PoliticaElegibilidade | undefined,
  depois: PoliticaElegibilidade | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(politicasElegibilidade).where(eq(politicasElegibilidade.id, antes.policyId));
    return;
  }
  const inserir = async () => {
    await tx.insert(politicasElegibilidade).values({
      id: depois.policyId,
      ativa: true,
      ...camposPolitica(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    await inserirFilhos(tx, depois);
  };
  if (!antes) return inserir();
  if (antes.versao === undefined) throw new Error('gravarPolitica: `antes` tem de incluir `versao`.');

  const publicar = depois.policyId !== antes.policyId;
  const atualizadas = await tx
    .update(politicasElegibilidade)
    .set({
      ...(publicar ? { ativa: false } : camposPolitica(depois)),
      versao: sql`${politicasElegibilidade.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(
      and(
        eq(politicasElegibilidade.id, antes.policyId),
        eq(politicasElegibilidade.ativa, true),
        eq(politicasElegibilidade.versao, antes.versao)
      )
    )
    .returning({ id: politicasElegibilidade.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError(TABELA, antes.policyId);

  if (publicar) {
    await inserir();
  } else {
    await apagarFilhos(tx, antes.policyId);
    await inserirFilhos(tx, depois);
  }
}

// ----------------------------------------------------------------- auditoria

export async function carregarAuditoriaPolitica(tx: Tx): Promise<EntradaAuditoriaPolitica[]> {
  const linhas = await tx.select().from(auditoriaPolitica).orderBy(asc(auditoriaPolitica.ordemInsercao));
  return linhas.map((l) => ({
    id: l.id,
    versao: l.versaoPolitica,
    autorNome: l.autorNome,
    autorCargo: l.autorCargo,
    timestamp: l.timestampRotulo,
    resumoAlteracao: l.resumoAlteracao,
  }));
}

/** Append-only: só aceita `antes` indefinido e `depois` definido; qualquer update/delete lança. */
export async function gravarEntradaAuditoriaPolitica(
  tx: Tx,
  antes: EntradaAuditoriaPolitica | undefined,
  depois: EntradaAuditoriaPolitica | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (antes) {
    throw new Error(`auditoria_politica é append-only: não se altera nem apaga a entrada ${antes.id}.`);
  }
  if (!depois) return;
  await tx.insert(auditoriaPolitica).values({
    id: depois.id,
    versaoPolitica: depois.versao,
    autorNome: depois.autorNome,
    autorCargo: depois.autorCargo,
    timestampRotulo: depois.timestamp,
    resumoAlteracao: depois.resumoAlteracao,
    criadoEm: ctx.agora,
    criadoPor: ctx.utilizadorId,
  });
}
