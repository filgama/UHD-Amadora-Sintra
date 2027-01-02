import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import {
  candidatoProcedimentos,
  candidatosSu,
  candidatoValidacoesPersonalizadas,
  doentes,
  mensagensHl7,
  moradasInternamento,
} from '../../db/esquema';
import type { CandidatoSU, TipoProcedimento } from '../../../src/types/uhd';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';
import { garantirDoente, idadeEm } from './doentes';
import { apagarMorada, atualizarMorada, inserirMorada, moradaDeLinha } from './moradas';
import { inserirSinais, sinaisDiferem, ultimosSinaisCandidatos } from './sinaisVitais';

/** `time` do Postgres devolve "08:00:00"; o domínio usa "HH:MM". */
const hhmm = (t: string) => t.slice(0, 5);

function linhaCandidato(c: CandidatoSU, doenteId: string) {
  return {
    doenteId,
    diagnostico: c.diagnostico,
    codigoDiagnostico: c.codigoDiagnostico,
    criterioExclusaoAbsoluta: c.criterioExclusaoAbsoluta ?? null,
    janelaInicio: c.janelaHorariaSugerida.inicio,
    janelaFim: c.janelaHorariaSugerida.fim,
    competenciaNecessaria: c.competenciaNecessaria,
    duracaoVisitaMin: c.duracaoVisitaMin,
    estadoTriagem: c.estadoTriagem,
    motivoRecusa: c.motivoRecusa ?? null,
    cuidador24h: c.validacao.cuidador24h,
    condicoesHabitacao: c.validacao.condicoesHabitacao,
    consentimentoInformado: c.validacao.consentimentoInformado,
    contactoValidado: c.validacao.contactoValidado,
    telefoneContacto: c.validacao.telefoneContacto,
    observacoesValidacao: c.validacao.observacoes,
  };
}

export async function carregarCandidatos(tx: Tx, agora: Date, filtro?: SQL): Promise<CandidatoSU[]> {
  const linhas = await tx
    .select({ c: candidatosSu, d: doentes, m: moradasInternamento })
    .from(candidatosSu)
    .innerJoin(doentes, eq(candidatosSu.doenteId, doentes.id))
    .innerJoin(moradasInternamento, eq(candidatosSu.moradaId, moradasInternamento.id))
    .where(filtro)
    .orderBy(asc(candidatosSu.ordemInsercao));
  if (linhas.length === 0) return [];
  const ids = linhas.map((l) => l.c.id);
  // Sequencial: uma transação usa uma só ligação.
  const procs = await tx.select().from(candidatoProcedimentos).where(inArray(candidatoProcedimentos.candidatoId, ids)).orderBy(asc(candidatoProcedimentos.ordem));
  const valids = await tx.select().from(candidatoValidacoesPersonalizadas).where(inArray(candidatoValidacoesPersonalizadas.candidatoId, ids)).orderBy(asc(candidatoValidacoesPersonalizadas.ordem));
  const hl7 = await tx.select().from(mensagensHl7).where(inArray(mensagensHl7.candidatoId, ids));
  const sinais = await ultimosSinaisCandidatos(tx, ids);
  return linhas.map(({ c, d, m }) => {
    const msg = hl7.find((h) => h.candidatoId === c.id);
    const sv = sinais.get(c.id);
    if (!msg || !sv) throw new Error(`Candidato ${c.id} sem mensagem HL7 ou sinais vitais.`);
    const personalizadas = valids.filter((v) => v.candidatoId === c.id);
    const candidato: CandidatoSU = {
      versao: c.versao,
      id: c.id,
      processo: d.processo,
      nome: d.nome,
      idade: idadeEm(d.dataNascimento, agora),
      sexo: d.sexo,
      diagnostico: c.diagnostico,
      codigoDiagnostico: c.codigoDiagnostico,
      ...(c.criterioExclusaoAbsoluta !== null && { criterioExclusaoAbsoluta: c.criterioExclusaoAbsoluta }),
      sinaisVitais: sv,
      moradaFiscalHL7: d.moradaFiscalHl7,
      moradaInternamento: moradaDeLinha(m),
      procedimentosPrevistos: procs.filter((p) => p.candidatoId === c.id).map((p) => p.procedimento as TipoProcedimento),
      janelaHorariaSugerida: { inicio: hhmm(c.janelaInicio), fim: hhmm(c.janelaFim) },
      competenciaNecessaria: c.competenciaNecessaria,
      duracaoVisitaMin: c.duracaoVisitaMin,
      hl7Tipo: msg.tipo,
      hl7Timestamp: hhmm(msg.hora),
      hl7Raw: msg.bruto,
      estadoTriagem: c.estadoTriagem,
      ...(c.motivoRecusa !== null && { motivoRecusa: c.motivoRecusa as CandidatoSU['motivoRecusa'] }),
      validacao: {
        cuidador24h: c.cuidador24h,
        condicoesHabitacao: c.condicoesHabitacao,
        consentimentoInformado: c.consentimentoInformado,
        contactoValidado: c.contactoValidado,
        telefoneContacto: c.telefoneContacto,
        observacoes: c.observacoesValidacao,
        ...(personalizadas.length > 0 && {
          validacoesPersonalizadas: Object.fromEntries(personalizadas.map((v) => [v.chave, v.valor])),
        }),
      },
    };
    return candidato;
  });
}

async function reescreverFilhos(tx: Tx, c: CandidatoSU) {
  await tx.delete(candidatoProcedimentos).where(eq(candidatoProcedimentos.candidatoId, c.id));
  await tx.delete(candidatoValidacoesPersonalizadas).where(eq(candidatoValidacoesPersonalizadas.candidatoId, c.id));
  await tx.delete(mensagensHl7).where(eq(mensagensHl7.candidatoId, c.id));
  if (c.procedimentosPrevistos.length > 0) {
    await tx
      .insert(candidatoProcedimentos)
      .values(c.procedimentosPrevistos.map((procedimento, i) => ({ candidatoId: c.id, procedimento, ordem: i + 1 })));
  }
  const personalizadas = Object.entries(c.validacao.validacoesPersonalizadas ?? {});
  if (personalizadas.length > 0) {
    await tx
      .insert(candidatoValidacoesPersonalizadas)
      .values(personalizadas.map(([chave, valor], i) => ({ candidatoId: c.id, chave, ordem: i + 1, valor })));
  }
  const [h, min] = c.hl7Timestamp.split(':');
  await tx.insert(mensagensHl7).values({
    candidatoId: c.id,
    tipo: c.hl7Tipo,
    hora: `${h}:${min}`,
    bruto: c.hl7Raw,
  });
}

function dadosDoente(c: CandidatoSU) {
  return { processo: c.processo, nome: c.nome, idade: c.idade, sexo: c.sexo, moradaFiscalHL7: c.moradaFiscalHL7 };
}

export async function gravarCandidato(
  tx: Tx,
  antes: CandidatoSU | undefined,
  depois: CandidatoSU | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (!antes) return;
    const [apagado] = await tx.delete(candidatosSu).where(eq(candidatosSu.id, antes.id)).returning({ moradaId: candidatosSu.moradaId });
    if (apagado) await apagarMorada(tx, apagado.moradaId); // filhos em cascata; sinais vitais ficam (candidato_id = null)
    return;
  }
  if (!antes) {
    const doenteId = await garantirDoente(tx, dadosDoente(depois), ctx.agora);
    const moradaId = await inserirMorada(tx, depois.moradaInternamento);
    await tx.insert(candidatosSu).values({
      id: depois.id,
      moradaId,
      ...linhaCandidato(depois, doenteId),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    await reescreverFilhos(tx, depois);
    await inserirSinais(tx, doenteId, { candidatoId: depois.id }, depois.sinaisVitais, ctx.agora);
    return;
  }
  if (antes.versao === undefined) {
    throw new Error('gravarCandidato: `antes` tem de incluir `versao`.');
  }
  const doenteId = await garantirDoente(tx, dadosDoente(depois), ctx.agora);
  const atualizadas = await tx
    .update(candidatosSu)
    .set({
      ...linhaCandidato(depois, doenteId),
      versao: sql`${candidatosSu.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(candidatosSu.id, antes.id), eq(candidatosSu.versao, antes.versao)))
    .returning({ moradaId: candidatosSu.moradaId });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('candidatos_su', antes.id);
  await atualizarMorada(tx, atualizadas[0].moradaId, depois.moradaInternamento);
  await reescreverFilhos(tx, { ...depois, id: antes.id });
  if (sinaisDiferem(antes.sinaisVitais, depois.sinaisVitais)) {
    await inserirSinais(tx, doenteId, { candidatoId: antes.id }, depois.sinaisVitais, ctx.agora);
  }
}
