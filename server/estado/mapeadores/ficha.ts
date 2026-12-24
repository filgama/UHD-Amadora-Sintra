import { and, asc, desc, eq, gte, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import type {
  AlergiasDoente,
  DecisaoReuniao,
  IdaSU,
  PedidoTransporte,
  PlanoCuidados,
  PlanoEscalada,
  RastreioNutricional,
  RespostaSatisfacao,
  Reuniao,
  Tarefa,
} from '../../../shared/ficha';
import type { EpisodioUHD } from '../../../src/types/uhd';
import type { Tx } from '../../db/cliente';
import {
  alergiasDoente,
  idasSu,
  pedidosTransporte,
  planosCuidados,
  planosEscalada,
  rastreiosNutricionais,
  respostasSatisfacao,
  reuniaoDecisoes,
  reunioes,
  tarefas,
} from '../../db/esquema';
import { dataLisboa } from '../datas';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';

/** Tarefas e transportes concluídos deixam de vir no estado ao fim deste tempo; continuam na ficha do doente. */
const DIAS_CONCLUIDOS = 7;
const desde = (agora: Date) => new Date(agora.getTime() - DIAS_CONCLUIDOS * 86_400_000);

const autoria = (l: { autorId: string | null; autorNome: string; criadoEm: Date }) => ({
  ...(l.autorId !== null && { autorId: l.autorId }),
  autorNome: l.autorNome,
  em: l.criadoEm.toISOString(),
});
const linhaAutoria = (a: { autorId?: string; autorNome: string; em: string }) => ({
  autorId: a.autorId ?? null,
  autorNome: a.autorNome,
  criadoEm: new Date(a.em),
});

export const alergiasDeLinha = (l: typeof alergiasDoente.$inferSelect): AlergiasDoente => ({
  versao: l.versao,
  estado: l.estado,
  itens: l.itens,
  ...autoria(l),
});
export const planoDeLinha = (l: typeof planosCuidados.$inferSelect): PlanoCuidados => ({
  versao: l.versao,
  problemas: l.problemas,
  objetivos: l.objetivos,
  criteriosAlta: l.criteriosAlta,
  ...(l.destinoPrevisto !== null && { destinoPrevisto: l.destinoPrevisto }),
  ...(l.previsaoAlta !== null && { previsaoAlta: l.previsaoAlta }),
  ...autoria(l),
});
export const escaladaDeLinha = (l: typeof planosEscalada.$inferSelect): PlanoEscalada => ({
  versao: l.versao,
  sinaisAlarme: l.sinaisAlarme,
  oQueFazer: l.oQueFazer,
  contacto: l.contacto,
  desejos: l.desejos,
  aceitaRegresso: l.aceitaRegresso,
  limites: l.limites,
  limitesTexto: l.limitesTexto,
  ...(l.limitesPor !== null && { limitesPor: l.limitesPor }),
  ...(l.limitesEm !== null && { limitesEm: l.limitesEm.toISOString() }),
  ...autoria(l),
});
export const decisaoDeLinha = (l: typeof reuniaoDecisoes.$inferSelect): DecisaoReuniao => ({
  id: l.id,
  reuniaoId: l.reuniaoId,
  data: l.data,
  visita: l.visita,
  ...(l.motivo !== null && { motivo: l.motivo }),
  emAlerta: l.emAlerta,
  ...(l.equipaId !== null && { equipaId: l.equipaId }),
  ...(l.previsaoAlta !== null && { previsaoAlta: l.previsaoAlta }),
  ...(l.nota !== null && { nota: l.nota }),
  depoisDeFechada: l.depoisDeFechada,
  ...autoria(l),
});

const idaDeLinha = (l: typeof idasSu.$inferSelect): IdaSU => ({
  ...autoria(l),
  id: l.id,
  em: l.saiuEm.toISOString(),
  causa: l.causa,
  registadaEm: l.criadoEm.toISOString(),
  ...(l.voltouEm !== null && { voltouEm: l.voltouEm.toISOString() }),
  ...(l.voltouPor !== null && { voltouPor: l.voltouPor }),
});
const rastreioDeLinha = (l: typeof rastreiosNutricionais.$inferSelect): RastreioNutricional => ({
  id: l.id,
  emRisco: l.emRisco,
  ...autoria(l),
});

export type FichaDeEpisodio = Pick<
  EpisodioUHD,
  'alergias' | 'planoCuidados' | 'planoEscalada' | 'decisaoHoje' | 'idaSu' | 'rastreioNutricional'
>;

/** O que vale agora para cada episódio (o histórico só se lê na ficha). */
export async function carregarFichas(tx: Tx, episodios: { id: string; doenteId: string }[], agora: Date): Promise<Map<string, FichaDeEpisodio>> {
  const ids = episodios.map((e) => e.id);
  const alergias = await tx
    .selectDistinctOn([alergiasDoente.doenteId])
    .from(alergiasDoente)
    .where(inArray(alergiasDoente.doenteId, episodios.map((e) => e.doenteId)))
    .orderBy(alergiasDoente.doenteId, desc(alergiasDoente.versao));
  const planos = await tx
    .selectDistinctOn([planosCuidados.episodioId])
    .from(planosCuidados)
    .where(inArray(planosCuidados.episodioId, ids))
    .orderBy(planosCuidados.episodioId, desc(planosCuidados.versao));
  const escaladas = await tx
    .selectDistinctOn([planosEscalada.episodioId])
    .from(planosEscalada)
    .where(inArray(planosEscalada.episodioId, ids))
    .orderBy(planosEscalada.episodioId, desc(planosEscalada.versao));
  const decisoes = await tx
    .selectDistinctOn([reuniaoDecisoes.episodioId])
    .from(reuniaoDecisoes)
    .where(and(inArray(reuniaoDecisoes.episodioId, ids), eq(reuniaoDecisoes.data, dataLisboa(agora))))
    .orderBy(reuniaoDecisoes.episodioId, desc(reuniaoDecisoes.ordemInsercao));
  const idas = await tx
    .selectDistinctOn([idasSu.episodioId])
    .from(idasSu)
    .where(inArray(idasSu.episodioId, ids))
    .orderBy(idasSu.episodioId, desc(idasSu.ordemInsercao));
  const rastreios = await tx
    .selectDistinctOn([rastreiosNutricionais.episodioId])
    .from(rastreiosNutricionais)
    .where(inArray(rastreiosNutricionais.episodioId, ids))
    .orderBy(rastreiosNutricionais.episodioId, desc(rastreiosNutricionais.ordemInsercao));
  return new Map(
    episodios.map((e) => {
      const i = idas.find((l) => l.episodioId === e.id);
      const n = rastreios.find((l) => l.episodioId === e.id);
      const a = alergias.find((l) => l.doenteId === e.doenteId);
      const p = planos.find((l) => l.episodioId === e.id);
      const s = escaladas.find((l) => l.episodioId === e.id);
      const d = decisoes.find((l) => l.episodioId === e.id);
      return [
        e.id,
        {
          ...(a && { alergias: alergiasDeLinha(a) }),
          ...(p && { planoCuidados: planoDeLinha(p) }),
          ...(s && { planoEscalada: escaladaDeLinha(s) }),
          ...(d && { decisaoHoje: decisaoDeLinha(d) }),
          ...(i && { idaSu: idaDeLinha(i) }),
          ...(n && { rastreioNutricional: rastreioDeLinha(n) }),
        },
      ];
    })
  );
}

/** Acrescenta a versão nova de cada registo que mudou. Mudar sem versão nova é um erro de programação. */
export async function gravarFicha(tx: Tx, antes: FichaDeEpisodio | undefined, depois: FichaDeEpisodio, episodioId: string, doenteId: string): Promise<void> {
  const mudou = (a: { versao: number } | undefined, d: { versao: number } | undefined): boolean => {
    if (JSON.stringify(a) === JSON.stringify(d)) return false;
    if (!d || d.versao !== (a?.versao ?? 0) + 1) throw new Error('A ficha do doente é só de acrescentar: falta uma versão nova.');
    return true;
  };
  if (mudou(antes?.alergias, depois.alergias)) {
    const { versao, estado, itens, ...a } = depois.alergias!;
    await tx.insert(alergiasDoente).values({ doenteId, versao, estado, itens, ...linhaAutoria(a) });
  }
  if (mudou(antes?.planoCuidados, depois.planoCuidados)) {
    const { em: _em, ...p } = depois.planoCuidados!;
    await tx.insert(planosCuidados).values({
      ...p,
      episodioId,
      destinoPrevisto: p.destinoPrevisto ?? null,
      previsaoAlta: p.previsaoAlta ?? null,
      ...linhaAutoria(depois.planoCuidados!),
    });
  }
  if (mudou(antes?.planoEscalada, depois.planoEscalada)) {
    const { em: _em, limitesEm, ...p } = depois.planoEscalada!;
    await tx.insert(planosEscalada).values({
      ...p,
      episodioId,
      limitesPor: p.limitesPor ?? null,
      limitesEm: limitesEm ? new Date(limitesEm) : null,
      ...linhaAutoria(depois.planoEscalada!),
    });
  }
  if (depois.decisaoHoje && depois.decisaoHoje.id !== antes?.decisaoHoje?.id) {
    const { em: _em, ...d } = depois.decisaoHoje;
    await tx.insert(reuniaoDecisoes).values({
      ...d,
      episodioId,
      motivo: d.motivo ?? null,
      equipaId: d.equipaId ?? null,
      previsaoAlta: d.previsaoAlta ?? null,
      nota: d.nota ?? null,
      ...linhaAutoria(depois.decisaoHoje),
    });
  }
  const ida = depois.idaSu;
  if (ida && ida.id !== antes?.idaSu?.id) {
    await tx.insert(idasSu).values({
      ...linhaAutoria({ ...ida, em: ida.registadaEm }),
      id: ida.id,
      episodioId,
      saiuEm: new Date(ida.em),
      causa: ida.causa,
      voltouEm: ida.voltouEm ? new Date(ida.voltouEm) : null,
      voltouPor: ida.voltouPor ?? null,
    });
  } else if (ida?.voltouEm && !antes?.idaSu?.voltouEm) {
    await tx.update(idasSu).set({ voltouEm: new Date(ida.voltouEm), voltouPor: ida.voltouPor }).where(eq(idasSu.id, ida.id));
  }
  const r = depois.rastreioNutricional;
  if (r && r.id !== antes?.rastreioNutricional?.id) {
    await tx.insert(rastreiosNutricionais).values({ id: r.id, episodioId, emRisco: r.emRisco, ...linhaAutoria(r) });
  }
}

export async function gravarRespostaSatisfacao(tx: Tx, _antes: RespostaSatisfacao | undefined, depois: RespostaSatisfacao | undefined): Promise<void> {
  semApagar(depois, 'respostas_satisfacao');
  await tx.insert(respostasSatisfacao).values(depois);
}

// ------------------------------------------------------------------ reuniões

/** As últimas 30, da mais recente para a mais antiga. */
export async function carregarReunioes(tx: Tx): Promise<Reuniao[]> {
  const linhas = await tx.select().from(reunioes).orderBy(desc(reunioes.data)).limit(30);
  return linhas.map((l) => ({
    versao: l.versao,
    id: l.id,
    data: l.data,
    presentes: l.presentes,
    iniciadaPor: l.iniciadaPor,
    iniciadaEm: l.iniciadaEm.toISOString(),
    ...(l.fechadaPor !== null && { fechadaPor: l.fechadaPor }),
    ...(l.fechadaEm !== null && { fechadaEm: l.fechadaEm.toISOString() }),
    semDecisao: l.semDecisao,
  }));
}

const auditoria = (ctx: ContextoGravacao) => ({
  criadoEm: ctx.agora,
  atualizadoEm: ctx.agora,
  criadoPor: ctx.utilizadorId,
  atualizadoPor: ctx.utilizadorId,
});

function semApagar(depois: unknown, tabela: string): asserts depois {
  if (!depois) throw new Error(`${tabela}: os registos não se apagam.`);
}

export async function gravarReuniao(tx: Tx, antes: Reuniao | undefined, depois: Reuniao | undefined, ctx: ContextoGravacao): Promise<void> {
  semApagar(depois, 'reunioes');
  if (!antes) {
    await tx.insert(reunioes).values({
      id: depois.id,
      data: depois.data,
      presentes: depois.presentes,
      iniciadaPor: depois.iniciadaPor,
      iniciadaEm: new Date(depois.iniciadaEm),
      fechadaPor: depois.fechadaPor ?? null,
      fechadaEm: depois.fechadaEm ? new Date(depois.fechadaEm) : null,
      semDecisao: depois.semDecisao,
      ...auditoria(ctx),
    });
    return;
  }
  const linhas = await tx
    .update(reunioes)
    .set({
      presentes: depois.presentes,
      fechadaPor: depois.fechadaPor ?? null,
      fechadaEm: depois.fechadaEm ? new Date(depois.fechadaEm) : null,
      semDecisao: depois.semDecisao,
      versao: sql`${reunioes.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(reunioes.id, antes.id), eq(reunioes.versao, antes.versao!), isNull(reunioes.fechadaEm)))
    .returning({ id: reunioes.id });
  if (linhas.length === 0) throw new ConflitoVersaoError('reunioes', antes.id);
}

// ------------------------------------------------------------------ tarefas

export const tarefaDeLinha = (l: typeof tarefas.$inferSelect): Tarefa => ({
  versao: l.versao,
  id: l.id,
  ...(l.episodioId !== null && { episodioId: l.episodioId }),
  texto: l.texto,
  responsavel: l.responsavel,
  ...(l.prazo !== null && { prazo: l.prazo }),
  ...(l.concluidaPor !== null && { concluidaPor: l.concluidaPor }),
  ...(l.concluidaEm !== null && { concluidaEm: l.concluidaEm.toISOString() }),
  ...autoria(l),
});

export async function carregarTarefas(tx: Tx, agora: Date): Promise<Tarefa[]> {
  const linhas = await tx
    .select()
    .from(tarefas)
    .where(or(isNull(tarefas.concluidaEm), gte(tarefas.concluidaEm, desde(agora))))
    .orderBy(asc(tarefas.ordemInsercao));
  return linhas.map(tarefaDeLinha);
}

export async function gravarTarefa(tx: Tx, antes: Tarefa | undefined, depois: Tarefa | undefined, ctx: ContextoGravacao): Promise<void> {
  semApagar(depois, 'tarefas');
  const conclusao = {
    concluidaPor: depois.concluidaPor ?? null,
    concluidaEm: depois.concluidaEm ? new Date(depois.concluidaEm) : null,
  };
  if (!antes) {
    await tx.insert(tarefas).values({
      ...auditoria(ctx),
      id: depois.id,
      episodioId: depois.episodioId ?? null,
      texto: depois.texto,
      responsavel: depois.responsavel,
      prazo: depois.prazo ?? null,
      ...linhaAutoria(depois),
      ...conclusao,
    });
    return;
  }
  const linhas = await tx
    .update(tarefas)
    .set({ ...conclusao, versao: sql`${tarefas.versao} + 1`, atualizadoEm: ctx.agora, atualizadoPor: ctx.utilizadorId })
    .where(and(eq(tarefas.id, antes.id), eq(tarefas.versao, antes.versao!)))
    .returning({ id: tarefas.id });
  if (linhas.length === 0) throw new ConflitoVersaoError('tarefas', antes.id);
}

// ------------------------------------------------------------------ transportes

export const transporteDeLinha = (l: typeof pedidosTransporte.$inferSelect): PedidoTransporte => ({
  versao: l.versao,
  id: l.id,
  episodioId: l.episodioId,
  motivo: l.motivo,
  destino: l.destino,
  tipo: l.tipo,
  urgente: l.urgente,
  estado: l.estado,
  passos: l.passos,
});

export async function carregarTransportes(tx: Tx, agora: Date): Promise<PedidoTransporte[]> {
  const linhas = await tx
    .select()
    .from(pedidosTransporte)
    .where(or(notInArray(pedidosTransporte.estado, ['concluido', 'cancelado']), gte(pedidosTransporte.atualizadoEm, desde(agora))))
    .orderBy(asc(pedidosTransporte.ordemInsercao));
  return linhas.map(transporteDeLinha);
}

export async function gravarTransporte(tx: Tx, antes: PedidoTransporte | undefined, depois: PedidoTransporte | undefined, ctx: ContextoGravacao): Promise<void> {
  semApagar(depois, 'pedidos_transporte');
  if (!antes) {
    const { versao: _v, ...valores } = depois;
    await tx.insert(pedidosTransporte).values({ ...valores, ...auditoria(ctx) });
    return;
  }
  const linhas = await tx
    .update(pedidosTransporte)
    .set({
      estado: depois.estado,
      passos: depois.passos,
      versao: sql`${pedidosTransporte.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(pedidosTransporte.id, antes.id), eq(pedidosTransporte.versao, antes.versao!)))
    .returning({ id: pedidosTransporte.id });
  if (linhas.length === 0) throw new ConflitoVersaoError('pedidos_transporte', antes.id);
}
