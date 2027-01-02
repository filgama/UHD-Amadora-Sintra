import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import {
  doentes,
  episodiosUhd,
  equipas,
  moradasInternamento,
  monitorizacoesVisita,
  pedidosVisitaNaoProgramada,
} from '../../db/esquema';
import type { PedidoVisitaNaoProgramada, RegistoMonitorizacaoVisita } from '../../../src/types/uhd';
import { esquemaDadosMonitorizacao, type DadosMonitorizacao } from './esquemaFormularios';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';

// ---------------------------------------------------------- monitorizações

/** Campos de `RegistoMonitorizacaoVisita` sem coluna própria: vão para `dados` (jsonb). */
function dadosDe(m: RegistoMonitorizacaoVisita): DadosMonitorizacao {
  return esquemaDadosMonitorizacao.parse({
    ...(m.presencial !== undefined ? { presencial: m.presencial } : {}),
    ...(m.telefonica !== undefined ? { telefonica: m.telefonica } : {}),
    observacoes: m.observacoes,
  });
}

function linhaMonitorizacao(m: RegistoMonitorizacaoVisita) {
  const dados = dadosDe(m);
  return {
    episodioId: m.episodioId,
    contextoOrigem: m.contextoOrigem,
    autorNome: m.autorNome,
    autorNumeroMecanografico: m.autorNumeroMecanografico,
    registadoEmRotulo: m.registadoEm,
    criadoOffline: m.criadoOffline,
    sincronizado: m.sincronizado,
    incluiPresencial: m.incluiPresencial,
    incluiTelefonica: m.incluiTelefonica,
    // Única fonte: o JSON. '' (ou ausente) → NULL.
    nivelPrevencao: dados.telefonica?.nivelPrevencao || null,
    dados,
  };
}

export async function carregarMonitorizacoes(tx: Tx, _agora: Date, filtro?: SQL): Promise<RegistoMonitorizacaoVisita[]> {
  const linhas = await tx
    .select({ m: monitorizacoesVisita, nomeDoente: doentes.nome })
    .from(monitorizacoesVisita)
    .innerJoin(episodiosUhd, eq(monitorizacoesVisita.episodioId, episodiosUhd.id))
    .innerJoin(doentes, eq(episodiosUhd.doenteId, doentes.id))
    .where(filtro)
    .orderBy(asc(monitorizacoesVisita.ordemInsercao));
  return linhas.map(({ m: l, nomeDoente }) => {
    const r = esquemaDadosMonitorizacao.safeParse(l.dados);
    if (!r.success) throw r.error;
    return {
      versao: l.versao,
      id: l.id,
      episodioId: l.episodioId,
      nomeDoente,
      registadoEm: l.registadoEmRotulo,
      contextoOrigem: l.contextoOrigem,
      autorNome: l.autorNome,
      autorNumeroMecanografico: l.autorNumeroMecanografico,
      criadoOffline: l.criadoOffline,
      sincronizado: l.sincronizado,
      incluiPresencial: l.incluiPresencial,
      incluiTelefonica: l.incluiTelefonica,
      ...r.data,
    };
  });
}

export async function gravarMonitorizacao(
  tx: Tx,
  antes: RegistoMonitorizacaoVisita | undefined,
  depois: RegistoMonitorizacaoVisita | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(monitorizacoesVisita).where(eq(monitorizacoesVisita.id, antes.id));
    return;
  }
  if (!antes) {
    await tx.insert(monitorizacoesVisita).values({
      id: depois.id,
      ...linhaMonitorizacao(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    return;
  }
  if (antes.versao === undefined) throw new Error('gravarMonitorizacao: `antes` tem de incluir `versao`.');
  const atualizadas = await tx
    .update(monitorizacoesVisita)
    .set({
      ...linhaMonitorizacao(depois),
      versao: sql`${monitorizacoesVisita.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(monitorizacoesVisita.id, antes.id), eq(monitorizacoesVisita.versao, antes.versao)))
    .returning({ id: monitorizacoesVisita.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('monitorizacoes_visita', antes.id);
}

// ------------------------------------------------- pedidos não programados

function linhaPedido(p: PedidoVisitaNaoProgramada) {
  return {
    episodioId: p.episodioId,
    monitorizacaoId: p.monitorizacaoId,
    nivelPrevencao: p.nivelPrevencao,
    competenciaRequerida: p.competenciaRequerida,
    equipaSugeridaId: p.equipaSugeridaId,
    tempoDeslocacaoEstMin: p.tempoDeslocacaoEstMin,
    motivoResumo: p.motivoResumo,
    criadoEmRotulo: p.criadoEm,
    estado: p.estado,
  };
}

export async function carregarPedidosNaoProgramados(tx: Tx, _agora: Date, filtro?: SQL): Promise<PedidoVisitaNaoProgramada[]> {
  const linhas = await tx
    .select({
      p: pedidosVisitaNaoProgramada,
      nomeDoente: doentes.nome,
      freguesia: moradasInternamento.freguesia,
      equipaNome: equipas.nome,
    })
    .from(pedidosVisitaNaoProgramada)
    .innerJoin(episodiosUhd, eq(pedidosVisitaNaoProgramada.episodioId, episodiosUhd.id))
    .innerJoin(doentes, eq(episodiosUhd.doenteId, doentes.id))
    .innerJoin(moradasInternamento, eq(episodiosUhd.moradaId, moradasInternamento.id))
    .innerJoin(equipas, eq(pedidosVisitaNaoProgramada.equipaSugeridaId, equipas.id))
    .where(filtro)
    .orderBy(asc(pedidosVisitaNaoProgramada.ordemInsercao));
  return linhas.map(({ p, nomeDoente, freguesia, equipaNome }) => ({
    versao: p.versao,
    id: p.id,
    episodioId: p.episodioId,
    nomeDoente,
    freguesia,
    monitorizacaoId: p.monitorizacaoId,
    nivelPrevencao: p.nivelPrevencao,
    competenciaRequerida: p.competenciaRequerida,
    equipaSugeridaId: p.equipaSugeridaId,
    equipaSugeridaNome: equipaNome,
    tempoDeslocacaoEstMin: p.tempoDeslocacaoEstMin,
    motivoResumo: p.motivoResumo,
    criadoEm: p.criadoEmRotulo,
    estado: p.estado,
  }));
}

export async function gravarPedidoNaoProgramado(
  tx: Tx,
  antes: PedidoVisitaNaoProgramada | undefined,
  depois: PedidoVisitaNaoProgramada | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(pedidosVisitaNaoProgramada).where(eq(pedidosVisitaNaoProgramada.id, antes.id));
    return;
  }
  if (!antes) {
    await tx.insert(pedidosVisitaNaoProgramada).values({
      id: depois.id,
      ...linhaPedido(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    return;
  }
  if (antes.versao === undefined) throw new Error('gravarPedidoNaoProgramado: `antes` tem de incluir `versao`.');
  const atualizadas = await tx
    .update(pedidosVisitaNaoProgramada)
    .set({
      ...linhaPedido(depois),
      versao: sql`${pedidosVisitaNaoProgramada.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(pedidosVisitaNaoProgramada.id, antes.id), eq(pedidosVisitaNaoProgramada.versao, antes.versao)))
    .returning({ id: pedidosVisitaNaoProgramada.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('pedidos_visita_nao_programada', antes.id);
}
