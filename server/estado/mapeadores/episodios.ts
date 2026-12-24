import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { RegistoAlta } from '../../../shared/alta';
import type { Tx } from '../../db/cliente';
import {
  candidatosSu,
  doentes,
  episodioProcedimentos,
  episodiosUhd,
  fichasSobrevivencia,
  moradasInternamento,
  notasEvolucao,
  prescricoes,
  visitas,
} from '../../db/esquema';
import type { EpisodioUHD, NotaEvolucao, PrescricaoAtiva, TipoProcedimento, VisitaTardia } from '../../../src/types/uhd';
import { dataLisboa, diasEntre, somarDias } from '../datas';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';
import { carregarFichas, gravarFicha } from './ficha';
import { garantirDoente, idadeEm } from './doentes';
import { apagarMorada, atualizarMorada, inserirMorada, moradaDeLinha } from './moradas';
import { inserirSinais, sinaisDiferem, ultimosSinaisEpisodios } from './sinaisVitais';

/** `time` do Postgres devolve "08:00:00"; o domínio usa "HH:MM". */
const hhmm = (t: string) => t.slice(0, 5);

function linhaEpisodio(e: EpisodioUHD) {
  return {
    candidatoOrigemId: e.candidatoOrigemId ?? null,
    previsaoAltaConfirmada: e.previsaoAltaConfirmada ?? false,
    alvoOxigenioBaixo: e.escalaSpo2 === 2,
    equipaId: e.equipaId,
    diagnostico: e.diagnostico,
    estado: e.estado,
    riscoPrioridade: e.riscoPrioridade,
    competenciaNecessaria: e.competenciaNecessaria,
    duracaoVisitaMin: e.duracaoVisitaMin,
    visitaNaoProgramadaPendente: e.visitaNaoProgramadaPendente ?? null,
    ultimoNivelPrevencao: e.ultimoNivelPrevencao ?? null,
    reavaliacaoAte: e.reavaliacaoAte ?? null,
    alertaSuDetalhe: e.alertaSuDetalhe ?? null,
    dataTransferenciaPrevista: e.dataTransferenciaPrevista ?? null,
    tipoTransporteAdmissao: e.tipoTransporteAdmissao ?? null,
    outroTipoTransporte: e.outroTipoTransporte ?? null,
    tipoFecho: e.alta?.tipoFecho ?? null,
    destinoAlta: e.alta?.destino ?? null,
    origemAlta: e.alta?.origem ?? null,
    altaRegistadaPorId: e.alta?.registadaPorId ?? null,
    altaRegistadaPor: e.alta?.registadaPor ?? null,
    altaRegistadaEm: e.alta ? new Date(e.alta.registadaEm) : null,
    observacaoAlta: e.alta?.observacao ?? null,
  };
}

/** Inverso dos derivados: `data_admissao` e `data_alta_prevista` a partir do dia de `agora`. */
function datasEpisodio(e: EpisodioUHD, agora: Date) {
  const hoje = dataLisboa(agora);
  return { dataAdmissao: somarDias(hoje, -(e.diaInternamento - 1)), dataAltaPrevista: e.previsaoAltaDias === null ? null : somarDias(hoje, e.previsaoAltaDias) };
}

/** `data_alta` só existe em `alta_concluida`: a data do registo ou, sem registo, o dia de Lisboa de `agora`. */
function dataAltaDe(e: EpisodioUHD, agora: Date): string | null {
  return e.estado === 'alta_concluida' ? (e.alta?.data ?? dataLisboa(agora)) : null;
}

/** As altas anteriores ao registo (colunas nulas) carregam sem `alta`. */
function altaDeLinha(e: typeof episodiosUhd.$inferSelect): RegistoAlta | undefined {
  if (e.dataAlta === null || e.tipoFecho === null || e.origemAlta === null) return undefined;
  if (e.altaRegistadaPor === null || e.altaRegistadaEm === null) return undefined;
  return {
    data: e.dataAlta,
    tipoFecho: e.tipoFecho,
    ...(e.destinoAlta !== null && { destino: e.destinoAlta }),
    ...(e.observacaoAlta !== null && { observacao: e.observacaoAlta }),
    origem: e.origemAlta,
    ...(e.altaRegistadaPorId !== null && { registadaPorId: e.altaRegistadaPorId }),
    registadaPor: e.altaRegistadaPor,
    registadaEm: e.altaRegistadaEm.toISOString(),
  };
}

function linhaFicha(e: EpisodioUHD) {
  const f = e.fichaSobrevivencia;
  return {
    episodioId: e.id,
    codigoPredio: f.codigoPredio,
    andarElevador: f.andarElevador,
    estacionamento: f.estacionamento,
    notaEstacionamento: f.notaEstacionamento,
    campainha: f.campainha,
    animais: f.animais,
    cuidadorSecundario: f.cuidadorSecundario,
    pontoReferencia: f.pontoReferencia ?? null,
    doenteAutonomo: f.doenteAutonomo ?? null,
    cuidadorPrincipalResumo: f.cuidadorPrincipalResumo ?? null,
  };
}

function linhaVisita(e: EpisodioUHD) {
  return {
    numero: e.numeroVisitaHoje ?? 1,
    ordemNaRota: e.ordemNaRota,
    tempoPrevistoMin: e.tempoPrevistoMin,
    concluida: e.visitaConcluidaHoje,
    checkInAt: e.checkInAt ?? null,
    checkInModo: e.checkInModo ?? null,
    checkOutAt: e.checkOutAt ?? null,
    atrasoAcumuladoMin: e.atrasoAcumuladoMin,
    loneWorkerOverdue: e.loneWorkerOverdue ?? null,
    equipaSeguraEm: e.equipaSeguraEm ? new Date(e.equipaSeguraEm) : null,
  };
}

function visitaDiferente(a: EpisodioUHD, b: EpisodioUHD): boolean {
  return JSON.stringify(linhaVisita(a)) !== JSON.stringify(linhaVisita(b));
}

function linhaPrescricao(episodioId: string, p: PrescricaoAtiva) {
  return {
    episodioId,
    versao: p.versao,
    descricao: p.descricao,
    janelaInicio: p.janelaInicio,
    janelaFim: p.janelaFim,
    atualizadoPor: p.atualizadoPor,
    atualizadoEmRotulo: p.atualizadoEm,
  };
}

/** `criadaEm` só em notas com autor: nas antigas, `criado_em` não é a hora em que a nota foi escrita. */
function notaDeLinha(n: typeof notasEvolucao.$inferSelect): NotaEvolucao {
  return {
    texto: n.texto,
    ...(n.autorId !== null && { autorId: n.autorId }),
    ...(n.autorNome !== null && { autorNome: n.autorNome, criadaEm: n.criadoEm.toISOString() }),
    ...(n.perfil !== null && { perfil: n.perfil }),
  };
}

const chaveNota = (n: NotaEvolucao) => JSON.stringify([n.texto, n.autorId ?? null, n.criadaEm ?? null]);

export async function carregarEpisodios(tx: Tx, agora: Date): Promise<EpisodioUHD[]> {
  const hoje = dataLisboa(agora);
  const linhas = await tx
    .select({ e: episodiosUhd, d: doentes, m: moradasInternamento })
    .from(episodiosUhd)
    .innerJoin(doentes, eq(episodiosUhd.doenteId, doentes.id))
    .innerJoin(moradasInternamento, eq(episodiosUhd.moradaId, moradasInternamento.id))
    .orderBy(asc(episodiosUhd.ordemInsercao));
  if (linhas.length === 0) return [];
  const ids = linhas.map((l) => l.e.id);
  // Sequencial: uma transação usa uma só ligação.
  const fichas = await tx.select().from(fichasSobrevivencia).where(inArray(fichasSobrevivencia.episodioId, ids));
  const procs = await tx.select().from(episodioProcedimentos).where(inArray(episodioProcedimentos.episodioId, ids)).orderBy(asc(episodioProcedimentos.ordem));
  const prescs = await tx
    .selectDistinctOn([prescricoes.episodioId])
    .from(prescricoes)
    .where(inArray(prescricoes.episodioId, ids))
    .orderBy(prescricoes.episodioId, desc(prescricoes.versao));
  const notas = await tx.select().from(notasEvolucao).where(inArray(notasEvolucao.episodioId, ids)).orderBy(asc(notasEvolucao.ordem));
  // última visita até hoje por episódio: se não for de hoje, só serve para a posição na rota
  const vis = await tx
    .selectDistinctOn([visitas.episodioId])
    .from(visitas)
    .where(and(inArray(visitas.episodioId, ids), lte(visitas.data, hoje)))
    .orderBy(visitas.episodioId, desc(visitas.data), desc(visitas.numero));
  const sinais = await ultimosSinaisEpisodios(tx, ids);
  const fichasDoente = await carregarFichas(tx, linhas.map((l) => ({ id: l.e.id, doenteId: l.e.doenteId })), agora);
  return linhas.map(({ e, d, m }) => {
    const ficha = fichas.find((f) => f.episodioId === e.id);
    const presc = prescs.find((p) => p.episodioId === e.id);
    const sinaisAtuais = sinais.get(e.id);
    if (!ficha || !presc || !sinaisAtuais) throw new Error(`Episódio ${e.id} sem ficha de sobrevivência, prescrição ou sinais vitais.`);
    const ultima = vis.find((v) => v.episodioId === e.id);
    const v = ultima && ultima.data === hoje ? ultima : undefined;
    const previsaoAltaDias = e.dataAltaPrevista === null ? null : diasEntre(hoje, e.dataAltaPrevista);
    const alta = altaDeLinha(e);
    const episodio: EpisodioUHD = {
      versao: e.versao,
      id: e.id,
      processo: e.numeroProcessoUhd ?? d.processo,
      nome: d.nome,
      idade: idadeEm(d.dataNascimento, agora),
      sexo: d.sexo,
      diagnostico: e.diagnostico,
      diaInternamento: diasEntre(e.dataAdmissao, hoje) + 1,
      previsaoAltaDias,
      ...(e.previsaoAltaConfirmada && { previsaoAltaConfirmada: true }),
      ...(e.alvoOxigenioBaixo && { escalaSpo2: 2 as const }),
      altaHoje: previsaoAltaDias === 0,
      estado: e.estado,
      riscoPrioridade: e.riscoPrioridade as EpisodioUHD['riscoPrioridade'],
      moradaFiscalHL7: d.moradaFiscalHl7,
      moradaInternamento: moradaDeLinha(m),
      fichaSobrevivencia: {
        codigoPredio: ficha.codigoPredio,
        andarElevador: ficha.andarElevador,
        estacionamento: ficha.estacionamento,
        notaEstacionamento: ficha.notaEstacionamento,
        campainha: ficha.campainha,
        animais: ficha.animais,
        cuidadorSecundario: ficha.cuidadorSecundario,
        ...(ficha.pontoReferencia !== null && { pontoReferencia: ficha.pontoReferencia }),
        ...(ficha.doenteAutonomo !== null && { doenteAutonomo: ficha.doenteAutonomo }),
        ...(ficha.cuidadorPrincipalResumo !== null && { cuidadorPrincipalResumo: ficha.cuidadorPrincipalResumo }),
      },
      sinaisVitaisAtuais: sinaisAtuais,
      procedimentos: procs.filter((p) => p.episodioId === e.id).map((p) => p.procedimento as TipoProcedimento),
      prescricao: {
        versao: presc.versao,
        descricao: presc.descricao,
        janelaInicio: hhmm(presc.janelaInicio),
        janelaFim: hhmm(presc.janelaFim),
        atualizadoPor: presc.atualizadoPor,
        atualizadoEm: presc.atualizadoEmRotulo,
      },
      competenciaNecessaria: e.competenciaNecessaria,
      duracaoVisitaMin: e.duracaoVisitaMin,
      equipaId: e.equipaId,
      ordemNaRota: ultima?.ordemNaRota ?? 0,
      ...(v && v.numero > 1 && { numeroVisitaHoje: v.numero }),
      visitaConcluidaHoje: v?.concluida ?? false,
      ...(e.visitaNaoProgramadaPendente !== null && { visitaNaoProgramadaPendente: e.visitaNaoProgramadaPendente }),
      ...(e.ultimoNivelPrevencao !== null && { ultimoNivelPrevencao: e.ultimoNivelPrevencao }),
      ...(v?.checkInAt != null && { checkInAt: hhmm(v.checkInAt) }),
      ...(v?.checkInModo != null && { checkInModo: v.checkInModo }),
      ...(v?.checkOutAt != null && { checkOutAt: hhmm(v.checkOutAt) }),
      tempoPrevistoMin: v?.tempoPrevistoMin ?? e.duracaoVisitaMin,
      atrasoAcumuladoMin: v?.atrasoAcumuladoMin ?? 0,
      ...(v?.loneWorkerOverdue != null && { loneWorkerOverdue: v.loneWorkerOverdue }),
      ...(v?.equipaSeguraEm != null && { equipaSeguraEm: v.equipaSeguraEm.toISOString() }),
      ...(e.reavaliacaoAte !== null && { reavaliacaoAte: hhmm(e.reavaliacaoAte) }),
      ...(e.alertaSuDetalhe !== null && { alertaSuDetalhe: e.alertaSuDetalhe }),
      ...(alta && { alta }),
      notasEvolucao: notas.filter((n) => n.episodioId === e.id).map(notaDeLinha),
      ...fichasDoente.get(e.id),
      ...(e.candidatoOrigemId !== null && { candidatoOrigemId: e.candidatoOrigemId }),
      ...(e.dataTransferenciaPrevista !== null && { dataTransferenciaPrevista: e.dataTransferenciaPrevista }),
      ...(e.tipoTransporteAdmissao !== null && { tipoTransporteAdmissao: e.tipoTransporteAdmissao }),
      ...(e.outroTipoTransporte !== null && { outroTipoTransporte: e.outroTipoTransporte }),
    };
    return episodio;
  });
}

async function reescreverFilhos(tx: Tx, e: EpisodioUHD) {
  await tx.delete(fichasSobrevivencia).where(eq(fichasSobrevivencia.episodioId, e.id));
  await tx.insert(fichasSobrevivencia).values(linhaFicha(e));
  await tx.delete(episodioProcedimentos).where(eq(episodioProcedimentos.episodioId, e.id));
  if (e.procedimentos.length > 0) {
    await tx
      .insert(episodioProcedimentos)
      .values(e.procedimentos.map((procedimento, i) => ({ episodioId: e.id, procedimento, ordem: i + 1 })));
  }
}

async function gravarVisitaDeHoje(tx: Tx, e: EpisodioUHD, agora: Date) {
  const valores = linhaVisita(e);
  await tx
    .insert(visitas)
    .values({ episodioId: e.id, data: dataLisboa(agora), ...valores })
    .onConflictDoUpdate({ target: [visitas.episodioId, visitas.data, visitas.numero], set: valores });
}

/**
 * Registo de uma visita de outro dia: cria a linha desse dia ou preenche só o que o registo traz. Uma hora já
 * gravada só é substituída por uma posterior, e o atraso soma-se.
 */
async function gravarVisitaTardia(tx: Tx, e: EpisodioUHD, v: VisitaTardia) {
  const modo = v.checkInModo ?? null;
  await tx
    .insert(visitas)
    .values({
      episodioId: e.id,
      data: v.data,
      ordemNaRota: e.ordemNaRota,
      tempoPrevistoMin: e.duracaoVisitaMin,
      concluida: v.concluida ?? false,
      checkInAt: v.checkInAt ?? null,
      checkInModo: modo,
      checkOutAt: v.checkOutAt ?? null,
      atrasoAcumuladoMin: v.atrasoMin ?? 0,
    })
    .onConflictDoUpdate({
      target: [visitas.episodioId, visitas.data, visitas.numero],
      set: {
        ...(v.concluida && { concluida: true }),
        ...(v.checkInAt !== undefined && {
          checkInAt: sql`greatest(${visitas.checkInAt}, ${v.checkInAt}::time)`,
          checkInModo: sql`case when ${visitas.checkInAt} > ${v.checkInAt}::time then ${visitas.checkInModo} else excluded.check_in_modo end`,
        }),
        ...(v.checkOutAt !== undefined && { checkOutAt: sql`greatest(${visitas.checkOutAt}, ${v.checkOutAt}::time)` }),
        ...(v.atrasoMin !== undefined && { atrasoAcumuladoMin: sql`${visitas.atrasoAcumuladoMin} + ${v.atrasoMin}` }),
      },
    });
}

/**
 * As notas são só de acrescentar (nunca mudam); a identidade é texto + autor + hora. `ordem` acompanha a posição
 * na lista do domínio, pelo que as notas existentes podem mudar de posição quando uma nova entra à frente.
 */
async function sincronizarNotas(tx: Tx, antes: NotaEvolucao[], depois: NotaEvolucao[], episodioId: string, agora: Date) {
  const contagem = (xs: NotaEvolucao[]) =>
    xs.reduce((m, x) => m.set(chaveNota(x), (m.get(chaveNota(x)) ?? 0) + 1), new Map<string, number>());
  const c = contagem(depois);
  for (const [chave, n] of contagem(antes)) {
    if ((c.get(chave) ?? 0) < n) throw new Error('notasEvolucao é só de acrescentar: não se removem nem editam notas.');
  }
  const existentes = await tx.select().from(notasEvolucao).where(eq(notasEvolucao.episodioId, episodioId)).orderBy(asc(notasEvolucao.ordem));
  const usadas = new Set<string>();
  for (const [i, nota] of depois.entries()) {
    const ordem = i + 1;
    const chave = chaveNota(nota);
    const linha = existentes.find((n) => !usadas.has(n.id) && chaveNota(notaDeLinha(n)) === chave);
    if (!linha) {
      await tx.insert(notasEvolucao).values({
        episodioId,
        ordem,
        texto: nota.texto,
        autorId: nota.autorId ?? null,
        autorNome: nota.autorNome ?? null,
        perfil: nota.perfil ?? null,
        criadoEm: nota.criadaEm !== undefined ? new Date(nota.criadaEm) : agora,
      });
      continue;
    }
    usadas.add(linha.id);
    if (linha.ordem !== ordem) await tx.update(notasEvolucao).set({ ordem }).where(eq(notasEvolucao.id, linha.id));
  }
}

/**
 * Doente de um episódio novo. Admitido a partir de um candidato → o doente do candidato (a identidade não se
 * divide entre o processo HFF e o UHD; o número UHD fica em `numero_processo_uhd`). Sem candidato → upsert por
 * `processo`. Depois de criado, o doente do episódio não muda: a identidade vem sempre da base de dados.
 */
async function doenteDoNovoEpisodio(
  tx: Tx,
  e: EpisodioUHD,
  agora: Date
): Promise<{ doenteId: string; numeroProcessoUhd: string | null }> {
  if (e.candidatoOrigemId !== undefined) {
    const [doente] = await tx
      .select({ id: doentes.id, processo: doentes.processo })
      .from(candidatosSu)
      .innerJoin(doentes, eq(candidatosSu.doenteId, doentes.id))
      .where(eq(candidatosSu.id, e.candidatoOrigemId));
    if (doente) return { doenteId: doente.id, numeroProcessoUhd: e.processo !== doente.processo ? e.processo : null };
  }
  return { doenteId: await garantirDoente(tx, e, agora), numeroProcessoUhd: null };
}

export async function gravarEpisodio(
  tx: Tx,
  antes: EpisodioUHD | undefined,
  depois: EpisodioUHD | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (!antes) return;
    const [apagado] = await tx.delete(episodiosUhd).where(eq(episodiosUhd.id, antes.id)).returning({ moradaId: episodiosUhd.moradaId });
    if (apagado) await apagarMorada(tx, apagado.moradaId); // filhos em cascata; sinais vitais ficam (episodio_id = null)
    return;
  }
  if (!antes) {
    const { doenteId, numeroProcessoUhd } = await doenteDoNovoEpisodio(tx, depois, ctx.agora);
    const moradaId = await inserirMorada(tx, depois.moradaInternamento);
    await tx.insert(episodiosUhd).values({
      id: depois.id,
      moradaId,
      doenteId,
      numeroProcessoUhd,
      ...linhaEpisodio(depois),
      ...datasEpisodio(depois, ctx.agora),
      dataAlta: dataAltaDe(depois, ctx.agora),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    await reescreverFilhos(tx, depois);
    await tx.insert(prescricoes).values({ ...linhaPrescricao(depois.id, depois.prescricao), criadoEm: ctx.agora });
    await sincronizarNotas(tx, [], depois.notasEvolucao, depois.id, ctx.agora);
    await gravarVisitaDeHoje(tx, depois, ctx.agora);
    await inserirSinais(tx, doenteId, { episodioId: depois.id }, depois.sinaisVitaisAtuais, ctx.agora);
    await gravarFicha(tx, undefined, depois, depois.id, doenteId);
    return;
  }
  if (antes.versao === undefined) {
    throw new Error('gravarEpisodio: `antes` tem de incluir `versao`.');
  }
  const pAntes = antes.prescricao;
  const pDepois = depois.prescricao;
  const novaPrescricao = pDepois.versao !== pAntes.versao;
  if (!novaPrescricao && JSON.stringify(linhaPrescricao(antes.id, pAntes)) !== JSON.stringify(linhaPrescricao(antes.id, pDepois))) {
    throw new Error('A prescrição mudou sem aumentar a versão: o histórico de prescrições é só de acrescentar.');
  }
  // Só recalcula as datas se o derivado correspondente foi alterado (evita deriva entre dias).
  const datas = datasEpisodio(depois, ctx.agora);
  const atualizadas = await tx
    .update(episodiosUhd)
    .set({
      ...linhaEpisodio(depois),
      ...(depois.diaInternamento !== antes.diaInternamento && { dataAdmissao: datas.dataAdmissao }),
      ...(depois.previsaoAltaDias !== antes.previsaoAltaDias && { dataAltaPrevista: datas.dataAltaPrevista }),
      // Noutras gravações `data_alta` fica como está (as altas sem registo não a têm no domínio).
      ...((depois.estado !== antes.estado || depois.alta?.data !== antes.alta?.data) && {
        dataAlta: dataAltaDe(depois, ctx.agora),
      }),
      versao: sql`${episodiosUhd.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(episodiosUhd.id, antes.id), eq(episodiosUhd.versao, antes.versao)))
    .returning({ moradaId: episodiosUhd.moradaId, doenteId: episodiosUhd.doenteId });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('episodios_uhd', antes.id);
  const { doenteId } = atualizadas[0];
  await atualizarMorada(tx, atualizadas[0].moradaId, depois.moradaInternamento);
  await reescreverFilhos(tx, { ...depois, id: antes.id });
  if (novaPrescricao) {
    await tx.insert(prescricoes).values({ ...linhaPrescricao(antes.id, pDepois), criadoEm: ctx.agora });
  }
  if (JSON.stringify(antes.notasEvolucao) !== JSON.stringify(depois.notasEvolucao)) {
    await sincronizarNotas(tx, antes.notasEvolucao, depois.notasEvolucao, antes.id, ctx.agora);
  }
  if (visitaDiferente(antes, depois)) await gravarVisitaDeHoje(tx, { ...depois, id: antes.id }, ctx.agora);
  if (sinaisDiferem(antes.sinaisVitaisAtuais, depois.sinaisVitaisAtuais)) {
    await inserirSinais(tx, doenteId, { episodioId: antes.id }, depois.sinaisVitaisAtuais, ctx.agora);
  }
  await gravarFicha(tx, antes, depois, antes.id, doenteId);
  for (const v of depois.visitasTardias ?? []) {
    await gravarVisitaTardia(tx, { ...depois, id: antes.id }, v);
  }
  for (const s of depois.leiturasTardias ?? []) {
    await inserirSinais(tx, doenteId, { episodioId: antes.id }, s, ctx.agora);
  }
}
