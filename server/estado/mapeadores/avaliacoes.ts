import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import {
  avaliacoesUhd,
  recusaMotivos,
  registosRecusa,
} from '../../db/esquema';
import type {
  MotivoIncumprimentoHFF,
  RegistoAvaliacaoUHD,
  RegistoRecusa,
} from '../../../src/types/uhd';
import { esquemaDadosAvaliacao, type DadosAvaliacao } from './esquemaFormularios';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';

/** '' (por responder) no domínio ↔ NULL na base. */
const paraBd = (s: string): string | null => (s === '' ? null : s);
const doBd = (s: string | null): string => s ?? '';

// ------------------------------------------------------------- avaliações

/** Campos de `RegistoAvaliacaoUHD` sem coluna própria: vão para `dados` (jsonb). */
function dadosDe(a: RegistoAvaliacaoUHD): DadosAvaliacao {
  return esquemaDadosAvaliacao.parse({
    dataConsentimentoInformado: a.dataConsentimentoInformado,
    contactoDoente: a.contactoDoente,
    cuidadorNaoAplicavelAutonomo: a.cuidadorNaoAplicavelAutonomo,
    cuidadorNome: a.cuidadorNome,
    cuidadorParentesco: a.cuidadorParentesco,
    cuidadorTelefone: a.cuidadorTelefone,
    cuidadorTelemovel: a.cuidadorTelemovel,
    condicoesHabitabilidade: a.condicoesHabitabilidade,
    condicoesHabitabilidadeJustificacao: a.condicoesHabitabilidadeJustificacao,
    ruaAvTravessa: a.ruaAvTravessa,
    numeroAndar: a.numeroAndar,
    freguesiaLocalidadeCP: a.freguesiaLocalidadeCP,
    pontoReferencia: a.pontoReferencia,
    terapeuticaDisponivel: a.terapeuticaDisponivel,
    terapeuticaJustificacao: a.terapeuticaJustificacao,
    mcdtsProgramados: a.mcdtsProgramados,
    mcdtsJustificacao: a.mcdtsJustificacao,
    articulacaoOutrasEspecialidades: a.articulacaoOutrasEspecialidades,
    articulacaoJustificacao: a.articulacaoJustificacao,
    dispositivosMedicosDisponiveis: a.dispositivosMedicosDisponiveis,
    dispositivosJustificacao: a.dispositivosJustificacao,
    estabilidadeClinica: a.estabilidadeClinica,
    tipoTransporte: a.tipoTransporte,
    outroTipoTransporte: a.outroTipoTransporte,
    motivosIncumprimento: a.motivosIncumprimento,
    outrosMotivosTexto: a.outrosMotivosTexto,
    observacoes: a.observacoes,
    ...(a.excecaoAdmissao ? { excecaoAdmissao: a.excecaoAdmissao } : {}),
  });
}

function linhaAvaliacao(a: RegistoAvaliacaoUHD) {
  const dados = dadosDe(a);
  return {
    candidatoId: a.candidatoId,
    episodioId: a.episodioId ?? null,
    processo: a.processo,
    nomeDoente: a.nomeDoente,
    diagnostico: a.diagnostico,
    registadoEmRotulo: a.registadoEm,
    registadoPorNome: a.registadoPorNome,
    registadoPorMecanografico: a.registadoPorMecanografico,
    tipoAvaliacao: a.tipoAvaliacao,
    admissaoUhd: a.admissaoUHD,
    dataTransferenciaPrevista: paraBd(a.dataTransferenciaPrevista),
    avaliadorMedicoNome: paraBd(a.avaliadorMedico.nome),
    avaliadorMedicoMecanografico: paraBd(a.avaliadorMedico.numeroMecanografico),
    avaliadorEnfermeiroNome: paraBd(a.avaliadorEnfermeiro.nome),
    avaliadorEnfermeiroMecanografico: paraBd(a.avaliadorEnfermeiro.numeroMecanografico),
    dados,
  };
}

export async function carregarAvaliacoes(tx: Tx, _agora: Date): Promise<RegistoAvaliacaoUHD[]> {
  const linhas = await tx.select().from(avaliacoesUhd).orderBy(asc(avaliacoesUhd.ordemInsercao));
  return linhas.map((l) => {
    const r = esquemaDadosAvaliacao.safeParse(l.dados);
    if (!r.success) throw r.error;
    return {
      versao: l.versao,
      id: l.id,
      candidatoId: l.candidatoId,
      ...(l.episodioId !== null ? { episodioId: l.episodioId } : {}),
      processo: l.processo,
      nomeDoente: l.nomeDoente,
      diagnostico: l.diagnostico,
      registadoEm: l.registadoEmRotulo,
      registadoPorNome: l.registadoPorNome,
      registadoPorMecanografico: l.registadoPorMecanografico,
      tipoAvaliacao: l.tipoAvaliacao,
      admissaoUHD: l.admissaoUhd,
      dataTransferenciaPrevista: doBd(l.dataTransferenciaPrevista),
      avaliadorMedico: {
        nome: doBd(l.avaliadorMedicoNome),
        numeroMecanografico: doBd(l.avaliadorMedicoMecanografico),
      },
      avaliadorEnfermeiro: {
        nome: doBd(l.avaliadorEnfermeiroNome),
        numeroMecanografico: doBd(l.avaliadorEnfermeiroMecanografico),
      },
      ...r.data,
    };
  });
}

export async function gravarAvaliacao(
  tx: Tx,
  antes: RegistoAvaliacaoUHD | undefined,
  depois: RegistoAvaliacaoUHD | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(avaliacoesUhd).where(eq(avaliacoesUhd.id, antes.id));
    return;
  }
  if (!antes) {
    await tx.insert(avaliacoesUhd).values({
      id: depois.id,
      ...linhaAvaliacao(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    return;
  }
  if (antes.versao === undefined) throw new Error('gravarAvaliacao: `antes` tem de incluir `versao`.');
  const atualizadas = await tx
    .update(avaliacoesUhd)
    .set({
      ...linhaAvaliacao(depois),
      versao: sql`${avaliacoesUhd.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(avaliacoesUhd.id, antes.id), eq(avaliacoesUhd.versao, antes.versao)))
    .returning({ id: avaliacoesUhd.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('avaliacoes_uhd', antes.id);
}

// ----------------------------------------------------------------- recusas

function linhaRecusa(r: RegistoRecusa) {
  return {
    candidatoId: r.candidatoId ?? null,
    avaliacaoId: r.avaliacaoId ?? null,
    candidatoNome: r.candidatoNome,
    diagnostico: r.diagnostico,
    freguesia: r.freguesia,
    motivo: r.motivo,
    outroMotivoTexto: r.outroMotivoTexto ?? null,
    dataRotulo: r.data,
  };
}

export async function carregarRecusas(tx: Tx, _agora: Date): Promise<RegistoRecusa[]> {
  const linhas = await tx.select().from(registosRecusa).orderBy(asc(registosRecusa.ordemInsercao));
  if (linhas.length === 0) return [];
  const motivos = await tx
    .select()
    .from(recusaMotivos)
    .where(inArray(recusaMotivos.recusaId, linhas.map((l) => l.id)))
    .orderBy(asc(recusaMotivos.ordem));
  return linhas.map((l) => {
    const lista = motivos.filter((m) => m.recusaId === l.id).map((m) => m.motivo as MotivoIncumprimentoHFF);
    return {
      versao: l.versao,
      id: l.id,
      ...(l.candidatoId !== null ? { candidatoId: l.candidatoId } : {}),
      ...(l.avaliacaoId !== null ? { avaliacaoId: l.avaliacaoId } : {}),
      candidatoNome: l.candidatoNome,
      diagnostico: l.diagnostico,
      freguesia: l.freguesia,
      motivo: l.motivo as MotivoIncumprimentoHFF,
      ...(lista.length > 0 ? { motivos: lista } : {}),
      ...(l.outroMotivoTexto !== null ? { outroMotivoTexto: l.outroMotivoTexto } : {}),
      data: l.dataRotulo,
    };
  });
}

async function reescreverMotivosRecusa(tx: Tx, r: RegistoRecusa) {
  await tx.delete(recusaMotivos).where(eq(recusaMotivos.recusaId, r.id));
  if (r.motivos && r.motivos.length > 0) {
    await tx.insert(recusaMotivos).values(r.motivos.map((motivo, ordem) => ({ recusaId: r.id, motivo, ordem })));
  }
}

export async function gravarRecusa(
  tx: Tx,
  antes: RegistoRecusa | undefined,
  depois: RegistoRecusa | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(registosRecusa).where(eq(registosRecusa.id, antes.id));
    return;
  }
  if (!antes) {
    await tx.insert(registosRecusa).values({
      id: depois.id,
      ...linhaRecusa(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    await reescreverMotivosRecusa(tx, depois);
    return;
  }
  if (antes.versao === undefined) throw new Error('gravarRecusa: `antes` tem de incluir `versao`.');
  const atualizadas = await tx
    .update(registosRecusa)
    .set({
      ...linhaRecusa(depois),
      versao: sql`${registosRecusa.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(registosRecusa.id, antes.id), eq(registosRecusa.versao, antes.versao)))
    .returning({ id: registosRecusa.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('registos_recusa', antes.id);
  await reescreverMotivosRecusa(tx, depois);
}
