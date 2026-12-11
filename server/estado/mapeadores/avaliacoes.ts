import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import {
  avaliacaoMotivosIncumprimento,
  avaliacoesUhd,
  recusaMotivos,
  registosRecusa,
} from '../../db/esquema';
import type {
  MotivoIncumprimentoHFF,
  RegistoAvaliacaoUHD,
  RegistoRecusa,
} from '../../../src/types/uhd';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';

/** '' (por responder) no domínio ↔ NULL na base. */
const paraBd = (s: string): string | null => (s === '' ? null : s);
const doBd = (s: string | null): string => s ?? '';

// ------------------------------------------------------------- avaliações

function linhaAvaliacao(a: RegistoAvaliacaoUHD) {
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
    dataConsentimentoInformado: paraBd(a.dataConsentimentoInformado),
    contactoDoente: paraBd(a.contactoDoente),
    cuidadorNaoAplicavelAutonomo: a.cuidadorNaoAplicavelAutonomo,
    cuidadorNome: paraBd(a.cuidadorNome),
    cuidadorParentesco: a.cuidadorParentesco || null,
    cuidadorTelefone: paraBd(a.cuidadorTelefone),
    cuidadorTelemovel: paraBd(a.cuidadorTelemovel),
    condicoesHabitabilidade: a.condicoesHabitabilidade || null,
    condicoesHabitabilidadeJustificacao: paraBd(a.condicoesHabitabilidadeJustificacao),
    ruaAvTravessa: paraBd(a.ruaAvTravessa),
    numeroAndar: paraBd(a.numeroAndar),
    freguesiaLocalidadeCp: paraBd(a.freguesiaLocalidadeCP),
    pontoReferencia: paraBd(a.pontoReferencia),
    terapeuticaDisponivel: a.terapeuticaDisponivel || null,
    terapeuticaJustificacao: paraBd(a.terapeuticaJustificacao),
    mcdtsProgramados: a.mcdtsProgramados || null,
    mcdtsJustificacao: paraBd(a.mcdtsJustificacao),
    articulacaoOutrasEspecialidades: a.articulacaoOutrasEspecialidades || null,
    articulacaoJustificacao: paraBd(a.articulacaoJustificacao),
    dispositivosMedicosDisponiveis: a.dispositivosMedicosDisponiveis || null,
    dispositivosJustificacao: paraBd(a.dispositivosJustificacao),
    estabilidadeClinica: a.estabilidadeClinica || null,
    admissaoUhd: a.admissaoUHD,
    dataTransferenciaPrevista: paraBd(a.dataTransferenciaPrevista),
    tipoTransporte: a.tipoTransporte || null,
    outroTipoTransporte: paraBd(a.outroTipoTransporte),
    outrosMotivosTexto: paraBd(a.outrosMotivosTexto),
    observacoes: paraBd(a.observacoes),
    avaliadorMedicoNome: paraBd(a.avaliadorMedico.nome),
    avaliadorMedicoMecanografico: paraBd(a.avaliadorMedico.numeroMecanografico),
    avaliadorEnfermeiroNome: paraBd(a.avaliadorEnfermeiro.nome),
    avaliadorEnfermeiroMecanografico: paraBd(a.avaliadorEnfermeiro.numeroMecanografico),
  };
}

export async function carregarAvaliacoes(tx: Tx, _agora: Date): Promise<RegistoAvaliacaoUHD[]> {
  const linhas = await tx.select().from(avaliacoesUhd).orderBy(asc(avaliacoesUhd.ordemInsercao));
  if (linhas.length === 0) return [];
  const motivos = await tx
    .select()
    .from(avaliacaoMotivosIncumprimento)
    .where(inArray(avaliacaoMotivosIncumprimento.avaliacaoId, linhas.map((l) => l.id)))
    .orderBy(asc(avaliacaoMotivosIncumprimento.ordem));
  return linhas.map((l) => ({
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
    dataConsentimentoInformado: doBd(l.dataConsentimentoInformado),
    contactoDoente: doBd(l.contactoDoente),
    cuidadorNaoAplicavelAutonomo: l.cuidadorNaoAplicavelAutonomo,
    cuidadorNome: doBd(l.cuidadorNome),
    cuidadorParentesco: l.cuidadorParentesco ?? '',
    cuidadorTelefone: doBd(l.cuidadorTelefone),
    cuidadorTelemovel: doBd(l.cuidadorTelemovel),
    condicoesHabitabilidade: l.condicoesHabitabilidade ?? '',
    condicoesHabitabilidadeJustificacao: doBd(l.condicoesHabitabilidadeJustificacao),
    ruaAvTravessa: doBd(l.ruaAvTravessa),
    numeroAndar: doBd(l.numeroAndar),
    freguesiaLocalidadeCP: doBd(l.freguesiaLocalidadeCp),
    pontoReferencia: doBd(l.pontoReferencia),
    terapeuticaDisponivel: l.terapeuticaDisponivel ?? '',
    terapeuticaJustificacao: doBd(l.terapeuticaJustificacao),
    mcdtsProgramados: l.mcdtsProgramados ?? '',
    mcdtsJustificacao: doBd(l.mcdtsJustificacao),
    articulacaoOutrasEspecialidades: l.articulacaoOutrasEspecialidades ?? '',
    articulacaoJustificacao: doBd(l.articulacaoJustificacao),
    dispositivosMedicosDisponiveis: l.dispositivosMedicosDisponiveis ?? '',
    dispositivosJustificacao: doBd(l.dispositivosJustificacao),
    estabilidadeClinica: l.estabilidadeClinica ?? '',
    admissaoUHD: l.admissaoUhd,
    dataTransferenciaPrevista: doBd(l.dataTransferenciaPrevista),
    tipoTransporte: l.tipoTransporte ?? '',
    outroTipoTransporte: doBd(l.outroTipoTransporte),
    motivosIncumprimento: motivos
      .filter((m) => m.avaliacaoId === l.id)
      .map((m) => m.motivo as MotivoIncumprimentoHFF),
    outrosMotivosTexto: doBd(l.outrosMotivosTexto),
    observacoes: doBd(l.observacoes),
    avaliadorMedico: {
      nome: doBd(l.avaliadorMedicoNome),
      numeroMecanografico: doBd(l.avaliadorMedicoMecanografico),
    },
    avaliadorEnfermeiro: {
      nome: doBd(l.avaliadorEnfermeiroNome),
      numeroMecanografico: doBd(l.avaliadorEnfermeiroMecanografico),
    },
  }));
}

async function reescreverMotivosAvaliacao(tx: Tx, a: RegistoAvaliacaoUHD) {
  await tx.delete(avaliacaoMotivosIncumprimento).where(eq(avaliacaoMotivosIncumprimento.avaliacaoId, a.id));
  if (a.motivosIncumprimento.length > 0) {
    await tx.insert(avaliacaoMotivosIncumprimento).values(
      a.motivosIncumprimento.map((motivo, ordem) => ({ avaliacaoId: a.id, motivo, ordem }))
    );
  }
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
    await reescreverMotivosAvaliacao(tx, depois);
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
  await reescreverMotivosAvaliacao(tx, depois);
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
