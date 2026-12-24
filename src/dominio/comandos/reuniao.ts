import { z } from 'zod';
import { dataLisboa, horaLisboa } from '../../../shared/datas';
import { ErroComando, type DefinicaoComando, type EstadoDominio } from '../../../shared/estado';
import {
  ESTADOS_TRANSPORTE,
  LABELS_ESTADO_TRANSPORTE,
  PASSO_SEGUINTE,
  type DecisaoReuniao,
  type EstadoTransporte,
  type PedidoTransporte,
  type Reuniao,
  type Tarefa,
} from '../../../shared/ficha';
import { precisaDeVisita } from '../../engine/rota';
import type { EpisodioUHD, TipoTransporteUHD } from '../../types/uhd';
import { novoId } from '../id';
import { autoria, comEpisodio, comPrevisaoAlta, dataCivil, internado, textoFicha } from './ficha';
import { eMedico, permitirClinico } from './permissoes';
import { contar } from '../../../shared/texto';

const id100 = z.string().min(1).max(100);
const permitido = (perfil: Parameters<typeof permitirClinico>[0]) => permitirClinico(perfil);

export const reuniaoDoDia = (estado: Pick<EstadoDominio, 'reunioes'>, dia: string): Reuniao | undefined =>
  estado.reunioes.find((r) => r.data === dia);

/** Internados sem decisão na reunião de hoje. Ficam na rota. */
export const semDecisao = (episodios: EpisodioUHD[]): EpisodioUHD[] =>
  episodios.filter((e) => e.estado !== 'alta_concluida' && !e.decisaoHoje);

// --- iniciarReuniao ---
/** Uma por dia: quem a tentar iniciar depois entra na mesma. */
export const iniciarReuniao: DefinicaoComando<{ presentes: string }> = {
  nome: 'iniciarReuniao',
  entrada: z.object({ presentes: z.string().trim().min(1, 'Indique quem está presente.').max(500) }),
  tipo: 'intencao',
  permitido,
  executar(estado, { presentes }, ctx) {
    const data = dataLisboa(ctx.agora);
    const existente = reuniaoDoDia(estado, data);
    if (existente) return { estado, mensagem: `A reunião de hoje já foi iniciada por ${existente.iniciadaPor}. Entrou na mesma.` };
    const nova: Reuniao = {
      id: novoId(),
      data,
      presentes,
      iniciadaPor: ctx.perfil.nome,
      iniciadaEm: ctx.agora.toISOString(),
      semDecisao: [],
    };
    return { estado: { ...estado, reunioes: [nova, ...estado.reunioes] }, mensagem: 'Reunião iniciada.' };
  },
};

// --- registarDecisaoReuniao ---
export interface EntradaDecisao {
  episodioId: string;
  /** A decisão que a pessoa tinha à frente (`null` se nenhuma), para não passar por cima da de um colega. */
  decisaoAnteriorId: string | null;
  visita: boolean;
  motivo?: string;
  equipaId?: string;
  /** Ausente = mantém. `null` = por definir. */
  previsaoAlta?: string | null;
  nota?: string;
}
export const registarDecisaoReuniao: DefinicaoComando<EntradaDecisao> = {
  nome: 'registarDecisaoReuniao',
  entrada: z.object({
    episodioId: id100,
    decisaoAnteriorId: id100.nullable(),
    visita: z.boolean(),
    motivo: z.string().trim().max(500).optional(),
    equipaId: id100.optional(),
    previsaoAlta: dataCivil.nullable().optional(),
    nota: textoFicha.optional(),
  }),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    let ep = internado(estado, entrada.episodioId);
    const hoje = dataLisboa(ctx.agora);
    const reuniao = reuniaoDoDia(estado, hoje);
    if (!reuniao) throw new ErroComando('conflito', 'Inicie primeiro a reunião de hoje.');
    const anterior = ep.decisaoHoje;
    if ((anterior?.id ?? null) !== entrada.decisaoAnteriorId) {
      throw new ErroComando(
        'conflito',
        anterior
          ? `${anterior.autorNome} já decidiu sobre este doente às ${horaLisboa(new Date(anterior.em))}. Veja a decisão antes de gravar a sua.`
          : 'A decisão que estava a ver já não existe. Confirme e grave de novo.',
      );
    }
    const emAlerta = !entrada.visita && precisaDeVisita(ep);
    if (!entrada.visita) {
      if (!entrada.motivo) throw new ErroComando('invalido', 'Indique o motivo para não haver visita hoje.');
      if (ep.checkInAt || ep.visitaConcluidaHoje) throw new ErroComando('conflito', 'A visita de hoje já começou ou já foi feita.');
      if (emAlerta && !eMedico(ctx.perfil)) {
        throw new ErroComando('proibido', 'O doente está em alerta ou tem um pedido de visita: só um médico pode decidir que não há visita hoje.');
      }
    }
    if (entrada.previsaoAlta !== undefined) ep = comPrevisaoAlta(ep, entrada.previsaoAlta, ctx.agora);
    if (entrada.visita && entrada.equipaId && entrada.equipaId !== ep.equipaId) {
      const equipa = estado.equipas.find((e) => e.id === entrada.equipaId);
      if (!equipa) throw new ErroComando('nao_encontrado', 'Equipa não encontrada.');
      if (!equipa.ativa) throw new ErroComando('invalido', 'Essa equipa não está ativa hoje.');
      if (ep.checkInAt || ep.visitaConcluidaHoje) throw new ErroComando('conflito', 'A visita de hoje já começou: já não muda de equipa.');
      const ultima = estado.episodios.filter((e) => e.equipaId === equipa.id).reduce((m, e) => Math.max(m, e.ordemNaRota), 0);
      ep = { ...ep, equipaId: equipa.id, ordemNaRota: ultima + 1 };
    }
    const decisao: DecisaoReuniao = {
      id: novoId(),
      reuniaoId: reuniao.id,
      data: hoje,
      visita: entrada.visita,
      ...(!entrada.visita && { motivo: entrada.motivo }),
      emAlerta,
      ...(entrada.visita && { equipaId: ep.equipaId }),
      ...(entrada.previsaoAlta && { previsaoAlta: entrada.previsaoAlta }),
      ...(entrada.nota && { nota: entrada.nota }),
      depoisDeFechada: reuniao.fechadaEm !== undefined,
      ...autoria(ctx),
    };
    return { estado: comEpisodio(estado, { ...ep, decisaoHoje: decisao }), mensagem: `Decisão registada: ${ep.nome}.` };
  },
};

// --- fecharReuniao ---
export const fecharReuniao: DefinicaoComando<{ reuniaoId: string; confirmarSemDecisao?: boolean }> = {
  nome: 'fecharReuniao',
  entrada: z.object({ reuniaoId: id100, confirmarSemDecisao: z.boolean().optional() }),
  tipo: 'intencao',
  permitido,
  executar(estado, { reuniaoId, confirmarSemDecisao }, ctx) {
    const reuniao = estado.reunioes.find((r) => r.id === reuniaoId);
    if (!reuniao) throw new ErroComando('nao_encontrado', 'Reunião não encontrada.');
    if (reuniao.fechadaEm) throw new ErroComando('conflito', `A reunião já foi fechada por ${reuniao.fechadaPor}.`);
    if (reuniao.data !== dataLisboa(ctx.agora)) throw new ErroComando('conflito', 'Esta reunião é de outro dia.');
    const faltam = semDecisao(estado.episodios);
    if (faltam.length > 0 && !confirmarSemDecisao) {
      throw new ErroComando('conflito', `Há ${contar(faltam.length, 'doente', 'doentes')} sem decisão. A visita mantém-se; confirme para fechar.`);
    }
    const fechada: Reuniao = {
      ...reuniao,
      fechadaPor: ctx.perfil.nome,
      fechadaEm: ctx.agora.toISOString(),
      semDecisao: faltam.map((e) => e.id),
    };
    return {
      estado: { ...estado, reunioes: estado.reunioes.map((r) => (r.id === reuniaoId ? fechada : r)) },
      mensagem: 'Reunião fechada.',
    };
  },
};

// --- tarefas ---
export interface EntradaTarefa {
  episodioId?: string;
  texto: string;
  responsavel: string;
  prazo?: string;
}
export const criarTarefa: DefinicaoComando<EntradaTarefa> = {
  nome: 'criarTarefa',
  entrada: z.object({
    episodioId: id100.optional(),
    texto: z.string().trim().min(1, 'Escreva a tarefa.').max(500),
    responsavel: z.string().trim().min(1, 'Indique quem fica responsável.').max(100),
    prazo: dataCivil.optional(),
  }),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    if (entrada.episodioId) internado(estado, entrada.episodioId);
    const tarefa: Tarefa = { id: novoId(), ...entrada, ...autoria(ctx) };
    return { estado: { ...estado, tarefas: [...estado.tarefas, tarefa] }, mensagem: 'Tarefa criada.' };
  },
};

export const concluirTarefa: DefinicaoComando<{ tarefaId: string }> = {
  nome: 'concluirTarefa',
  entrada: z.object({ tarefaId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { tarefaId }, ctx) {
    const tarefa = estado.tarefas.find((t) => t.id === tarefaId);
    if (!tarefa) throw new ErroComando('nao_encontrado', 'Tarefa não encontrada.');
    if (tarefa.concluidaEm) throw new ErroComando('conflito', `Esta tarefa já foi concluída por ${tarefa.concluidaPor}.`);
    const nova: Tarefa = { ...tarefa, concluidaPor: ctx.perfil.nome, concluidaEm: ctx.agora.toISOString() };
    return { estado: { ...estado, tarefas: estado.tarefas.map((t) => (t.id === tarefaId ? nova : t)) }, mensagem: 'Tarefa concluída.' };
  },
};

// --- transporte ---
export interface EntradaTransporte {
  episodioId: string;
  motivo: string;
  destino: string;
  tipo: TipoTransporteUHD;
  urgente: boolean;
}
export const pedirTransporte: DefinicaoComando<EntradaTransporte> = {
  nome: 'pedirTransporte',
  entrada: z.object({
    episodioId: id100,
    motivo: z.string().trim().min(1, 'Indique o motivo.').max(300),
    destino: z.string().trim().min(1, 'Indique o destino.').max(200),
    tipo: z.enum(['transporte_proprio', 'ambulancia_sentado', 'ambulancia_cadeira_rodas', 'ambulancia_maca', 'outro']),
    urgente: z.boolean(),
  }),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    internado(estado, entrada.episodioId);
    const pedido: PedidoTransporte = {
      id: novoId(),
      ...entrada,
      estado: 'pedido',
      passos: [{ estado: 'pedido', por: ctx.perfil.nome, em: ctx.agora.toISOString() }],
    };
    return {
      estado: { ...estado, transportes: [...estado.transportes, pedido] },
      mensagem: 'Pedido de transporte registado. A aplicação não chama ninguém: falta telefonar.',
    };
  },
};

/** `de` é o estado que a pessoa via: dois cliques, ou dois colegas, não avançam dois passos. */
export const atualizarTransporte: DefinicaoComando<{ transporteId: string; de: EstadoTransporte; para: EstadoTransporte }> = {
  nome: 'atualizarTransporte',
  entrada: z.object({ transporteId: id100, de: z.enum(ESTADOS_TRANSPORTE), para: z.enum(ESTADOS_TRANSPORTE) }),
  tipo: 'intencao',
  permitido,
  executar(estado, { transporteId, de, para }, ctx) {
    const t = estado.transportes.find((x) => x.id === transporteId);
    if (!t) throw new ErroComando('nao_encontrado', 'Pedido de transporte não encontrado.');
    if (t.estado !== de) {
      const ultimo = t.passos.at(-1)!;
      throw new ErroComando('conflito', `${ultimo.por} já mudou este transporte para «${LABELS_ESTADO_TRANSPORTE[t.estado]}».`);
    }
    if (!PASSO_SEGUINTE[de] || (para !== 'cancelado' && PASSO_SEGUINTE[de] !== para)) {
      throw new ErroComando('invalido', `Um transporte «${LABELS_ESTADO_TRANSPORTE[de]}» não pode passar a «${LABELS_ESTADO_TRANSPORTE[para]}».`);
    }
    const novo: PedidoTransporte = {
      ...t,
      estado: para,
      passos: [...t.passos, { estado: para, por: ctx.perfil.nome, em: ctx.agora.toISOString() }],
    };
    return {
      estado: { ...estado, transportes: estado.transportes.map((x) => (x.id === t.id ? novo : x)) },
      mensagem: `Transporte: ${LABELS_ESTADO_TRANSPORTE[para].toLowerCase()}.`,
    };
  },
};

export const comandosReuniao = [
  iniciarReuniao,
  registarDecisaoReuniao,
  fecharReuniao,
  criarTarefa,
  concluirTarefa,
  pedirTransporte,
  atualizarTransporte,
] as const;
