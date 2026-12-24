import { isDeepStrictEqual } from 'node:util';
import { count, sql } from 'drizzle-orm';
import type { Db, Tx } from '../db/cliente';
import { BLOQUEIO_SEED } from '../db/bloqueios';
import {
  ambienteBase, candidatosSu, configuracaoIt, episodiosUhd, equipas as equipasTabela, politicasElegibilidade, utilizadores } from '../db/esquema';
import type { EstadoDominio } from '../../shared/estado';
import { POLITICA_DGS_BASE } from '../../src/engine/dgsRules';
import { CONFIG_INTEGRACAO_IT_BASE } from '../../src/engine/policyPermissions';
import type { ContextoGravacao } from './erros';
import { carregarAvaliacoes, carregarRecusas, gravarAvaliacao, gravarRecusa } from './mapeadores/avaliacoes';
import { carregarCandidatos, gravarCandidato } from './mapeadores/candidatos';
import { carregarConfiguracaoIT, gravarConfiguracaoIT } from './mapeadores/configuracaoIt';
import { carregarEpisodios, gravarEpisodio } from './mapeadores/episodios';
import { carregarEquipas, gravarEquipa } from './mapeadores/equipas';
import { carregarConflitos, carregarEventos, gravarConflito, gravarEvento } from './mapeadores/eventos';
import {
  carregarAmostras,
  carregarEquipamentos,
  carregarKmPoupados,
  carregarMala,
  gravarAmostra,
  gravarEquipamento,
  gravarKmPoupados,
  gravarMala,
} from './mapeadores/logistica';
import { carregarMonitorizacoes, carregarPedidosNaoProgramados, gravarMonitorizacao, gravarPedidoNaoProgramado } from './mapeadores/monitorizacoes';
import { carregarAuditoriaPolitica, carregarPolitica, gravarEntradaAuditoriaPolitica, gravarPolitica } from './mapeadores/politica';
import {
  carregarReunioes,
  carregarTarefas,
  carregarTransportes,
  gravarRespostaSatisfacao,
  gravarReuniao,
  gravarTarefa,
  gravarTransporte,
} from './mapeadores/ficha';
import { gravarUtilizadores } from './mapeadores/utilizadores';
import { estadoSeedDemo, PERFIS_PILOTO } from './seed';
import { seedHistoricoMetricas } from './seedHistorico';
import { semVersao } from './versao';

export function estadoVazio(): EstadoDominio {
  return {
    candidatos: [],
    episodios: [],
    equipas: [],
    amostras: [],
    equipamentos: [],
    recusas: [],
    eventosLog: [],
    conflitos: [],
    monitorizacoes: [],
    avaliacoesUHD: [],
    pedidosNaoProgramados: [],
    reunioes: [],
    tarefas: [],
    transportes: [],
    respostasSatisfacao: [],
    malaCheckedIds: {},
    kmPoupadosHoje: 0,
    politicaElegibilidade: POLITICA_DGS_BASE,
    auditoriaPolitica: [],
    configuracaoIT: CONFIG_INTEGRACAO_IT_BASE,
  };
}

export function comTransacao<T>(db: Db, fn: (tx: Tx) => Promise<T>, opcoes?: { isolamento?: 'repeatable read' | 'serializable' }): Promise<T> {
  return db.transaction((tx) => fn(tx), opcoes?.isolamento ? { isolationLevel: opcoes.isolamento } : undefined);
}

/**
 * Os mapeadores carregam por `ordem_insercao` ASC; a aplicação acrescenta ao INÍCIO destas coleções
 * (App.tsx), pelo que o estado carregado as devolve invertidas (mais recente primeiro) e
 * `persistirDiferencas` insere as entidades novas pela ordem inversa. equipas e equipamentos ficam ASC.
 */
const MAIS_RECENTE_PRIMEIRO = [
  'candidatos',
  'episodios',
  'recusas',
  'avaliacoesUHD',
  'eventosLog',
  'amostras',
  'monitorizacoes',
  'pedidosNaoProgramados',
  'conflitos',
  'auditoriaPolitica',
] as const satisfies readonly (keyof EstadoDominio)[];

export async function carregarEstado(tx: Tx, agora: Date): Promise<EstadoDominio> {
  // Sequencial: uma transação usa uma só ligação.
  const politica = await carregarPolitica(tx);
  const config = await carregarConfiguracaoIT(tx);
  const auditoria = await carregarAuditoriaPolitica(tx);
  const estado: EstadoDominio = {
    candidatos: await carregarCandidatos(tx, agora),
    episodios: await carregarEpisodios(tx, agora),
    equipas: await carregarEquipas(tx, agora),
    amostras: await carregarAmostras(tx, agora),
    equipamentos: await carregarEquipamentos(tx, agora),
    recusas: await carregarRecusas(tx, agora),
    eventosLog: await carregarEventos(tx, agora),
    conflitos: await carregarConflitos(tx, agora),
    monitorizacoes: await carregarMonitorizacoes(tx, agora),
    avaliacoesUHD: await carregarAvaliacoes(tx, agora),
    pedidosNaoProgramados: await carregarPedidosNaoProgramados(tx, agora),
    reunioes: await carregarReunioes(tx),
    tarefas: await carregarTarefas(tx, agora),
    transportes: await carregarTransportes(tx, agora),
    respostasSatisfacao: [],
    malaCheckedIds: await carregarMala(tx, agora),
    kmPoupadosHoje: await carregarKmPoupados(tx, agora),
    politicaElegibilidade: politica ?? POLITICA_DGS_BASE,
    auditoriaPolitica: auditoria,
    configuracaoIT: config ?? CONFIG_INTEGRACAO_IT_BASE,
  };
  for (const k of MAIS_RECENTE_PRIMEIRO) (estado[k] as unknown[]).reverse();
  return estado;
}

type Gravar<T> = (tx: Tx, antes: T | undefined, depois: T | undefined, ctx: ContextoGravacao) => Promise<void>;
interface Agregado<K extends keyof EstadoDominio> {
  chave: K;
  id: (x: EstadoDominio[K] extends (infer T)[] ? T : never) => string;
  gravar: Gravar<EstadoDominio[K] extends (infer T)[] ? T : never>;
}
const agregado = <K extends keyof EstadoDominio>(a: Agregado<K>) => a;

/**
 * Ordem de inserção (respeita as FK): doentes (dentro dos mapeadores de candidatos/episódios) → equipas →
 * candidatos → reuniões → episódios (com as decisões) → tarefas e transportes → avaliações/recusas → monitorizações → pedidos → amostras/equipamentos → eventos →
 * conflitos. Os apagamentos fazem-se primeiro e pela ordem inversa.
 */
const AGREGADOS = [
  agregado({ chave: 'equipas', id: (x) => x.id, gravar: gravarEquipa }),
  agregado({ chave: 'candidatos', id: (x) => x.id, gravar: gravarCandidato }),
  agregado({ chave: 'reunioes', id: (x) => x.id, gravar: gravarReuniao }),
  agregado({ chave: 'episodios', id: (x) => x.id, gravar: gravarEpisodio }),
  agregado({ chave: 'tarefas', id: (x) => x.id, gravar: gravarTarefa }),
  agregado({ chave: 'transportes', id: (x) => x.id, gravar: gravarTransporte }),
  agregado({ chave: 'respostasSatisfacao', id: (x) => x.id, gravar: gravarRespostaSatisfacao }),
  agregado({ chave: 'avaliacoesUHD', id: (x) => x.id, gravar: gravarAvaliacao }),
  agregado({ chave: 'recusas', id: (x) => x.id, gravar: gravarRecusa }),
  agregado({ chave: 'monitorizacoes', id: (x) => x.id, gravar: gravarMonitorizacao }),
  agregado({ chave: 'pedidosNaoProgramados', id: (x) => x.id, gravar: gravarPedidoNaoProgramado }),
  agregado({ chave: 'amostras', id: (x) => x.id, gravar: gravarAmostra }),
  agregado({ chave: 'equipamentos', id: (x) => x.id, gravar: gravarEquipamento }),
  agregado({ chave: 'eventosLog', id: (x) => x.id, gravar: gravarEvento }),
  agregado({ chave: 'conflitos', id: (x) => x.id, gravar: gravarConflito }),
];

const diferem = (a: unknown, b: unknown) => !isDeepStrictEqual(semVersao(a), semVersao(b));

/**
 * Grava a diferença entre dois estados. `antes === null` é a base vazia (seed/reposição): nada existe,
 * nem política nem configuração. Devolve os ids alterados (coleções e `policyId` da política).
 */
async function persistir(tx: Tx, antes: EstadoDominio | null, depois: EstadoDominio, ctx: ContextoGravacao): Promise<string[]> {
  const base = antes ?? estadoVazio();
  const ids: string[] = [];

  // Apagamentos (ordem inversa das FK).
  for (const a of [...AGREGADOS].reverse()) {
    const lista = base[a.chave] as { id: string }[];
    const ficam = new Set((depois[a.chave] as { id: string }[]).map((x) => x.id));
    for (const velho of [...lista].reverse()) {
      if (ficam.has(velho.id)) continue;
      await (a.gravar as Gravar<unknown>)(tx, velho, undefined, ctx);
      ids.push(velho.id);
    }
  }

  // Singulares sem FK para o resto.
  if (!antes || diferem(antes.politicaElegibilidade, depois.politicaElegibilidade)) {
    await gravarPolitica(tx, antes?.politicaElegibilidade, depois.politicaElegibilidade, ctx);
    ids.push(depois.politicaElegibilidade.policyId);
  }
  if (!antes || diferem(antes.configuracaoIT, depois.configuracaoIT)) {
    await gravarConfiguracaoIT(tx, antes?.configuracaoIT, depois.configuracaoIT, ctx);
  }
  const auditoriaAntes = new Set(base.auditoriaPolitica.map((x) => x.id));
  for (const nova of [...depois.auditoriaPolitica].reverse()) {
    if (auditoriaAntes.has(nova.id)) continue;
    await gravarEntradaAuditoriaPolitica(tx, undefined, nova, ctx);
    ids.push(nova.id);
  }

  // Criações e alterações.
  for (const a of AGREGADOS) {
    const g = a.gravar as Gravar<{ id: string }>;
    const antigos = new Map((base[a.chave] as { id: string }[]).map((x) => [x.id, x]));
    const recentePrimeiro = (MAIS_RECENTE_PRIMEIRO as readonly string[]).includes(a.chave);
    const novos = (depois[a.chave] as { id: string }[]).filter((x) => !antigos.has(x.id));
    for (const novo of recentePrimeiro ? [...novos].reverse() : novos) {
      await g(tx, undefined, novo, ctx);
      // O registo de acessos junta ids a pessoas e horas: com este, a resposta deixava de ser anónima.
      if (a.chave !== 'respostasSatisfacao') ids.push(novo.id);
    }
    for (const atual of depois[a.chave] as { id: string }[]) {
      const velho = antigos.get(atual.id);
      if (!velho || !diferem(velho, atual)) continue;
      await g(tx, velho, atual, ctx);
      ids.push(atual.id);
    }
  }

  await gravarMala(tx, base.malaCheckedIds, depois.malaCheckedIds, ctx);
  if (base.kmPoupadosHoje !== depois.kmPoupadosHoje) await gravarKmPoupados(tx, base.kmPoupadosHoje, depois.kmPoupadosHoje, ctx);
  return ids;
}

/** Compara por `id` em cada coleção (ignorando `versao`) e grava só o que mudou; os mapeadores lançam nas transições proibidas. */
export function persistirDiferencas(tx: Tx, antes: EstadoDominio, depois: EstadoDominio, ctx: ContextoGravacao): Promise<string[]> {
  return persistir(tx, antes, depois, ctx);
}

/**
 * Grava o seed clínico com o histórico de Métricas ANTES dos dados operacionais: as listas carregam-se
 * por `ordem_insercao` e o estado devolve o mais recente primeiro, pelo que o histórico tem de ter
 * `ordem_insercao` inferior ao seed para não aparecer no topo do Radar SU e da Gestão. Só as equipas
 * (FK dos episódios históricos) são gravadas antes do histórico.
 */
async function persistirDemoComHistorico(tx: Tx, antes: EstadoDominio | null, depois: EstadoDominio, agora: Date): Promise<void> {
  const ctx = { utilizadorId: null, agora };
  const soEquipas: EstadoDominio = {
    ...depois,
    candidatos: [], episodios: [], recusas: [], eventosLog: [], conflitos: [], monitorizacoes: [],
    avaliacoesUHD: [], pedidosNaoProgramados: [], amostras: [], equipamentos: [],
    malaCheckedIds: {}, kmPoupadosHoje: 0,
  };
  await persistir(tx, antes, soEquipas, ctx);
  await seedHistoricoMetricas(tx, agora);
  await persistir(tx, soEquipas, depois, ctx);
}

async function carregarSeed(tx: Tx, agora: Date): Promise<void> {
  await gravarUtilizadores(tx, PERFIS_PILOTO);
  await persistirDemoComHistorico(tx, null, estadoSeedDemo(), agora);
}

/**
 * Mínimo para a aplicação funcionar, com ou sem dados de demonstração: utilizadores do piloto, configuração IT
 * base e política de elegibilidade base ativa. Cada parte só é gravada se a respetiva tabela estiver vazia.
 */
async function garantirBootstrap(tx: Tx, agora: Date): Promise<void> {
  const ctx = { utilizadorId: null, agora };
  const vazia = async (tabela: typeof utilizadores | typeof configuracaoIt | typeof politicasElegibilidade) =>
    (await tx.select({ n: count() }).from(tabela))[0]!.n === 0;
  if (await vazia(utilizadores)) await gravarUtilizadores(tx, PERFIS_PILOTO);
  if (await vazia(configuracaoIt)) await gravarConfiguracaoIT(tx, undefined, CONFIG_INTEGRACAO_IT_BASE, ctx);
  if (await vazia(politicasElegibilidade)) await gravarPolitica(tx, undefined, POLITICA_DGS_BASE, ctx);
}

/**
 * Carrega os dados clínicos de demonstração se a base ainda não tem nenhuns (sem equipas, candidatos nem
 * episódios). A política e a configuração IT já gravadas mantêm-se. Devolve `true` se carregou.
 */
async function carregarDemoSeSemDadosClinicos(tx: Tx, agora: Date): Promise<boolean> {
  for (const tabela of [equipasTabela, candidatosSu, episodiosUhd]) {
    if ((await tx.select({ n: count() }).from(tabela))[0]!.n > 0) return false;
  }
  const antes = await carregarEstado(tx, agora);
  const demo = estadoSeedDemo();
  const depois: EstadoDominio = { ...demo, politicaElegibilidade: antes.politicaElegibilidade, configuracaoIT: antes.configuracaoIT };
  await persistirDemoComHistorico(tx, antes, depois, agora);
  return true;
}

/**
 * O treino e o real nunca partilham a base. O primeiro arranque marca-a; depois, arrancar no outro modo é recusado,
 * porque o treino deixa apagar tudo («Repor dados do piloto») e o real não pode ter doentes inventados.
 */
export async function confirmarAmbiente(db: Db, treino: boolean): Promise<void> {
  await db.insert(ambienteBase).values({ treino }).onConflictDoNothing();
  const [marca] = await db.select().from(ambienteBase);
  if (marca!.treino === treino) return;
  throw new Error(
    marca!.treino
      ? 'Esta base de dados é de treino e tem doentes inventados. Para dados reais, usar uma base nova.'
      : 'Esta base de dados é a real. Não arranca com MODO_DEMO=true, que permitiria apagar tudo.',
  );
}

/**
 * Preparação da base no arranque (idempotente; várias instâncias serializadas pelo bloqueio consultivo):
 * sempre o bootstrap; os dados clínicos de demonstração só com `seedDemo` (SEED_DEMO=true).
 * Devolve `true` se carregou os dados de demonstração.
 */
export async function prepararBase(db: Db, agora: Date, opcoes: { seedDemo: boolean }): Promise<boolean> {
  return comTransacao(db, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${BLOQUEIO_SEED})`);
    await garantirBootstrap(tx, agora);
    return opcoes.seedDemo ? carregarDemoSeSemDadosClinicos(tx, agora) : false;
  });
}

/** Bootstrap + seed de demonstração se a base ainda não tem dados clínicos. Devolve `true` se carregou o seed. */
export function seedDemoSeVazia(db: Db, agora: Date): Promise<boolean> {
  return prepararBase(db, agora, { seedDemo: true });
}

/**
 * Apaga todos os dados de domínio e recarrega o seed. Mantém utilizadores, catálogos, sessões,
 * comandos processados e auditoria de acessos. (`persistirDiferencas` não consegue repor: auditoria e eventos são append-only.)
 */
export async function reporEstadoDemo(tx: Tx, agora: Date): Promise<void> {
  await tx.execute(sql`
    truncate table doentes, equipas, candidatos_su, episodios_uhd, avaliacoes_uhd, registos_recusa,
      monitorizacoes_visita, pedidos_visita_nao_programada, amostras_biologicas, equipamentos,
      eventos_clinicos, conflitos_sync, politicas_elegibilidade, auditoria_politica, configuracao_it,
      mala_verificacoes, indicadores_diarios, mensagens_hl7, moradas_internamento, sinais_vitais, reunioes, tarefas, respostas_satisfacao
    cascade`);
  await carregarSeed(tx, agora);
}

