import { isDeepStrictEqual } from 'node:util';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import { conflitosSync, doentes, episodiosUhd, eventosClinicos, prescricoes } from '../../db/esquema';
import type { ConflitoSync, EventoClinicoLog, PrescricaoAtiva } from '../../../src/types/uhd';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';

/** `time` do Postgres devolve "08:00:00"; o domínio usa "HH:MM". */
const hhmm = (t: string) => t.slice(0, 5);

// ------------------------------------------------------------------ eventos

type LinhaEvento = typeof eventosClinicos.$inferSelect;

function eventoDeLinha(l: LinhaEvento): EventoClinicoLog {
  return {
    versao: l.versao,
    id: l.id,
    episodioId: l.episodioId,
    equipaId: l.equipaId,
    tipo: l.tipo,
    timestamp: l.timestampRotulo,
    criadoOffline: l.criadoOffline,
    sincronizado: l.sincronizado,
    basePrescricaoVersao: l.basePrescricaoVersao,
    payload: l.payload as Record<string, unknown>,
    resumo: l.resumo,
  };
}

function linhaEvento(e: EventoClinicoLog) {
  return {
    episodioId: e.episodioId,
    equipaId: e.equipaId,
    tipo: e.tipo,
    timestampRotulo: e.timestamp,
    criadoOffline: e.criadoOffline,
    sincronizado: e.sincronizado,
    basePrescricaoVersao: e.basePrescricaoVersao,
    payload: e.payload,
    resumo: e.resumo,
  };
}

/** Ordem de gravação (ascendente), como nos restantes mapeadores. */
export async function carregarEventos(tx: Tx, _agora: Date, filtro?: SQL): Promise<EventoClinicoLog[]> {
  const linhas = await tx.select().from(eventosClinicos).where(filtro).orderBy(asc(eventosClinicos.ordemInsercao));
  return linhas.map(eventoDeLinha);
}

/** Os eventos são imutáveis depois de gravados; a única alteração permitida é `sincronizado` false → true. */
export async function gravarEvento(
  tx: Tx,
  antes: EventoClinicoLog | undefined,
  depois: EventoClinicoLog | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(eventosClinicos).where(eq(eventosClinicos.id, antes.id));
    return;
  }
  if (!antes) {
    await tx.insert(eventosClinicos).values({
      id: depois.id,
      ...linhaEvento(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    return;
  }
  if (antes.versao === undefined) throw new Error('gravarEvento: `antes` tem de incluir `versao`.');
  const { sincronizado: sAntes, ...restoAntes } = linhaEvento(antes);
  const { sincronizado: sDepois, ...restoDepois } = linhaEvento(depois);
  if (antes.id !== depois.id || !isDeepStrictEqual(restoAntes, restoDepois) || (sAntes && !sDepois)) {
    throw new Error(
      `Os eventos clínicos são imutáveis: só \`sincronizado\` pode passar a true (evento ${antes.id}).`
    );
  }
  const atualizadas = await tx
    .update(eventosClinicos)
    .set({
      sincronizado: sDepois,
      versao: sql`${eventosClinicos.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(eventosClinicos.id, antes.id), eq(eventosClinicos.versao, antes.versao)))
    .returning({ id: eventosClinicos.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('eventos_clinicos', antes.id);
}

// ---------------------------------------------------------------- conflitos

function prescricaoDeLinha(p: typeof prescricoes.$inferSelect): PrescricaoAtiva {
  return {
    versao: p.versao,
    descricao: p.descricao,
    janelaInicio: hhmm(p.janelaInicio),
    janelaFim: hhmm(p.janelaFim),
    atualizadoPor: p.atualizadoPor,
    atualizadoEm: p.atualizadoEmRotulo,
  };
}

/**
 * `eventoLocal` = evento referido com `sincronizado: true` (a cópia que o motor guarda no conflito só difere
 * do evento em `sincronizado`); `prescricaoServidor` = prescrição referida pela FK composta; `nomeDoente` por
 * episódio → doente.
 */
export async function carregarConflitos(tx: Tx, _agora: Date): Promise<ConflitoSync[]> {
  const linhas = await tx
    .select({ c: conflitosSync, ev: eventosClinicos, p: prescricoes, nomeDoente: doentes.nome })
    .from(conflitosSync)
    .innerJoin(eventosClinicos, eq(conflitosSync.eventoId, eventosClinicos.id))
    .innerJoin(
      prescricoes,
      and(
        eq(conflitosSync.prescricaoEpisodioId, prescricoes.episodioId),
        eq(conflitosSync.prescricaoVersao, prescricoes.versao)
      )
    )
    .innerJoin(episodiosUhd, eq(conflitosSync.episodioId, episodiosUhd.id))
    .innerJoin(doentes, eq(episodiosUhd.doenteId, doentes.id))
    .orderBy(asc(conflitosSync.ordemInsercao));
  return linhas.map(({ c, ev, p, nomeDoente }) => {
    const { versao: _v, ...eventoLocal } = eventoDeLinha(ev);
    return {
      versao: c.versao,
      id: c.id,
      episodioId: c.episodioId,
      nomeDoente,
      eventoLocal: { ...eventoLocal, sincronizado: true },
      prescricaoServidor: prescricaoDeLinha(p),
      detetadoEm: c.detetadoEm.toISOString(),
      resolvido: c.resolvido,
      ...(c.resolucao !== null && { resolucao: c.resolucao }),
    };
  });
}

function detetadoEmDe(c: ConflitoSync): Date {
  const d = new Date(c.detetadoEm);
  if (Number.isNaN(d.getTime()) || d.toISOString() !== c.detetadoEm) {
    throw new Error(`gravarConflito: detetadoEm tem de ser um instante ISO 8601 em UTC (recebido "${c.detetadoEm}").`);
  }
  return d;
}

/** Só se guarda o que identifica o evento e a prescrição; confirma que as cópias embutidas são reproduzíveis. */
async function validarCopias(tx: Tx, c: ConflitoSync): Promise<void> {
  const [ev] = await tx.select().from(eventosClinicos).where(eq(eventosClinicos.id, c.eventoLocal.id));
  // Evento inexistente ou de outro episódio: deixa a FK composta responder (23503).
  if (ev && ev.episodioId === c.episodioId) {
    const { versao: _v, ...guardado } = eventoDeLinha(ev);
    const { versao: _w, ...embutido } = c.eventoLocal;
    if (!isDeepStrictEqual({ ...guardado, sincronizado: true }, { ...embutido, sincronizado: true }) || !embutido.sincronizado) {
      throw new Error(
        `gravarConflito: eventoLocal difere do evento ${ev.id} em mais do que \`sincronizado\` (que tem de ser true).`
      );
    }
  }
  const [p] = await tx
    .select()
    .from(prescricoes)
    .where(and(eq(prescricoes.episodioId, c.episodioId), eq(prescricoes.versao, c.prescricaoServidor.versao)));
  if (p && !isDeepStrictEqual(prescricaoDeLinha(p), c.prescricaoServidor)) {
    throw new Error(`gravarConflito: prescricaoServidor difere da prescrição v${p.versao} guardada.`);
  }
}

function linhaConflito(c: ConflitoSync) {
  if (c.resolucao !== undefined && !c.resolvido) throw new Error('gravarConflito: resolução definida num conflito por resolver.');
  return {
    episodioId: c.episodioId,
    eventoId: c.eventoLocal.id,
    prescricaoEpisodioId: c.episodioId,
    prescricaoVersao: c.prescricaoServidor.versao,
    detetadoEm: detetadoEmDe(c),
    resolvido: c.resolvido,
    resolucao: c.resolucao ?? null,
  };
}

/** Depois de criado, só `resolvido`/`resolucao` mudam. */
export async function gravarConflito(
  tx: Tx,
  antes: ConflitoSync | undefined,
  depois: ConflitoSync | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(conflitosSync).where(eq(conflitosSync.id, antes.id));
    return;
  }
  const linha = linhaConflito(depois);
  if (!antes) {
    await validarCopias(tx, depois);
    await tx.insert(conflitosSync).values({
      id: depois.id,
      ...linha,
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    return;
  }
  if (antes.versao === undefined) throw new Error('gravarConflito: `antes` tem de incluir `versao`.');
  const imutavel = (c: ConflitoSync) => {
    const { versao: _v, resolvido: _r, resolucao: _s, ...resto } = c;
    return resto;
  };
  if (antes.id !== depois.id || !isDeepStrictEqual(imutavel(antes), imutavel(depois))) {
    throw new Error(`Os conflitos de sincronização são imutáveis, exceto a resolução (conflito ${antes.id}).`);
  }
  const atualizadas = await tx
    .update(conflitosSync)
    .set({
      resolvido: linha.resolvido,
      resolucao: linha.resolucao,
      versao: sql`${conflitosSync.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(conflitosSync.id, antes.id), eq(conflitosSync.versao, antes.versao)))
    .returning({ id: conflitosSync.id });
  if (atualizadas.length === 0) throw new ConflitoVersaoError('conflitos_sync', antes.id);
}
