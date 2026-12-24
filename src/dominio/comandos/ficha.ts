import { z } from 'zod';
import { DESTINOS_ALTA, type DestinoAlta } from '../../../shared/alta';
import { dataLisboa, diasEntre, somarDias } from '../../../shared/datas';
import { ErroComando, type ContextoComando, type DefinicaoComando, type EstadoDominio } from '../../../shared/estado';
import {
  ESTADOS_ALERGIAS,
  ESTADOS_LIMITES,
  RESPOSTAS_REGRESSO,
  type AlergiasDoente,
  type Autoria,
  type EstadoAlergias,
  type PlanoCuidados,
  type PlanoEscalada,
} from '../../../shared/ficha';
import type { EpisodioUHD } from '../../types/uhd';
import { criarNota } from '../notas';
import { eMedico, permitirClinico } from './permissoes';
import { baseTerreno, instante, type BaseTerreno } from './terreno';

export const MAX_NOTA = 2000;
const id100 = z.string().min(1).max(100);
export const textoFicha = z.string().trim().max(MAX_NOTA, `O texto tem mais de ${MAX_NOTA} caracteres.`);
export const dataCivil = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(d)) && somarDias(d, 0) === d, 'Data inválida.');

export const autoria = (ctx: ContextoComando): Autoria => ({
  autorId: ctx.perfil.id,
  autorNome: ctx.perfil.nome,
  em: ctx.agora.toISOString(),
});

function episodio(estado: EstadoDominio, id: string): EpisodioUHD {
  const ep = estado.episodios.find((e) => e.id === id);
  if (!ep) throw new ErroComando('nao_encontrado', 'Doente não encontrado.');
  return ep;
}

/** Depois da alta a ficha é só de leitura. */
export function internado(estado: EstadoDominio, id: string): EpisodioUHD {
  const ep = episodio(estado, id);
  if (ep.estado === 'alta_concluida') throw new ErroComando('conflito', 'Este doente já teve alta: a ficha é só de leitura.');
  return ep;
}
export const comEpisodio = (estado: EstadoDominio, novo: EpisodioUHD): EstadoDominio => ({
  ...estado,
  episodios: estado.episodios.map((e) => (e.id === novo.id ? novo : e)),
});

/** Muda a data prevista de alta. Rever a data, mesmo sem a mudar, deixa-a confirmada; `null` põe-na por definir. */
export function comPrevisaoAlta(ep: EpisodioUHD, data: string | null, agora: Date): EpisodioUHD {
  const dias = data === null ? null : diasEntre(dataLisboa(agora), data);
  if (dias !== null && dias < 0) throw new ErroComando('invalido', 'A data prevista de alta já passou. Escolha outra ou deixe por definir.');
  const altaHoje = dias === 0;
  return {
    ...ep,
    previsaoAltaDias: dias,
    previsaoAltaConfirmada: dias === null ? undefined : true,
    altaHoje,
    // Um alerta ou uma reavaliação pesam mais do que a alta prevista e não se mexem aqui.
    estado: ep.estado === 'ativo' || ep.estado === 'alta_prevista' ? (altaHoje ? 'alta_prevista' : 'ativo') : ep.estado,
  };
}

// --- escreverNota ---
/** Uma nota não se edita: corrige-se com outra. Aceita-se depois da alta, para não perder a que ficou sem rede. */
export const escreverNota: DefinicaoComando<BaseTerreno & { episodioId: string; texto: string }> = {
  nome: 'escreverNota',
  entrada: z.object({
    ...baseTerreno,
    episodioId: id100,
    texto: textoFicha.min(1, 'Escreva a nota.'),
  }) as unknown as z.ZodType<BaseTerreno & { episodioId: string; texto: string }>,
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, entrada, ctx) {
    const ep = episodio(estado, entrada.episodioId);
    const nota = criarNota(entrada.texto, { ...ctx, agora: instante(entrada, ctx) });
    return { estado: comEpisodio(estado, { ...ep, notasEvolucao: [nota, ...ep.notasEvolucao] }) };
  },
};

// --- registarAlergias ---
export interface EntradaAlergias {
  episodioId: string;
  versao: number;
  estado: EstadoAlergias;
  itens: { substancia: string; reacao: string }[];
}
export const registarAlergias: DefinicaoComando<EntradaAlergias> = {
  nome: 'registarAlergias',
  entrada: z.object({
    episodioId: id100,
    versao: z.number().int().min(0),
    estado: z.enum(ESTADOS_ALERGIAS),
    itens: z
      .array(z.object({ substancia: z.string().trim().min(1, 'Indique a que é alérgico.').max(100), reacao: z.string().trim().max(200) }))
      .max(30),
  }),
  tipo: 'edicao_registo',
  versaoAtual: (estado, e) => {
    const ep = estado.episodios.find((x) => x.id === e.episodioId);
    return ep && (ep.alergias?.versao ?? 0);
  },
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId, versao, estado: novo, itens }, ctx) {
    const ep = internado(estado, episodioId);
    if (novo === 'com_alergias' && itens.length === 0) throw new ErroComando('invalido', 'Indique pelo menos uma alergia.');
    if (novo !== 'com_alergias' && itens.length > 0) throw new ErroComando('invalido', 'Há alergias escritas: confirme se o doente as tem.');
    const alergias: AlergiasDoente = { versao: versao + 1, estado: novo, itens, ...autoria(ctx) };
    return { estado: comEpisodio(estado, { ...ep, alergias }), mensagem: 'Alergias registadas.' };
  },
};

// --- atualizarPlanoCuidados ---
export interface EntradaPlanoCuidados {
  episodioId: string;
  versao: number;
  problemas: string;
  objetivos: string;
  criteriosAlta: string;
  destinoPrevisto?: DestinoAlta;
  /** Só vai quando alguém reviu a data; `null` = por definir. Sem ela, a previsão fica como estava. */
  previsaoAlta?: string | null;
}
export const atualizarPlanoCuidados: DefinicaoComando<EntradaPlanoCuidados> = {
  nome: 'atualizarPlanoCuidados',
  entrada: z.object({
    episodioId: id100,
    versao: z.number().int().min(0),
    problemas: textoFicha,
    objetivos: textoFicha,
    criteriosAlta: textoFicha,
    destinoPrevisto: z.enum(DESTINOS_ALTA).optional(),
    previsaoAlta: dataCivil.nullable().optional(),
  }),
  tipo: 'edicao_registo',
  versaoAtual: (estado, e) => {
    const ep = estado.episodios.find((x) => x.id === e.episodioId);
    return ep && (ep.planoCuidados?.versao ?? 0);
  },
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId, versao, previsaoAlta, ...campos }, ctx) {
    const atual = internado(estado, episodioId);
    const ep = previsaoAlta === undefined ? atual : comPrevisaoAlta(atual, previsaoAlta, ctx.agora);
    const planoCuidados: PlanoCuidados = { versao: versao + 1, ...campos, ...(previsaoAlta && { previsaoAlta }), ...autoria(ctx) };
    return { estado: comEpisodio(estado, { ...ep, planoCuidados }), mensagem: 'Plano de cuidados gravado.' };
  },
};

// --- atualizarPlanoEscalada ---
export interface EntradaPlanoEscalada
  extends Pick<PlanoEscalada, 'sinaisAlarme' | 'oQueFazer' | 'contacto' | 'desejos' | 'aceitaRegresso' | 'limites' | 'limitesTexto'> {
  episodioId: string;
  versao: number;
}
export const atualizarPlanoEscalada: DefinicaoComando<EntradaPlanoEscalada> = {
  nome: 'atualizarPlanoEscalada',
  entrada: z.object({
    episodioId: id100,
    versao: z.number().int().min(0),
    sinaisAlarme: textoFicha,
    oQueFazer: textoFicha,
    contacto: z.string().trim().max(200),
    desejos: textoFicha,
    aceitaRegresso: z.enum(RESPOSTAS_REGRESSO),
    limites: z.enum(ESTADOS_LIMITES),
    limitesTexto: textoFicha,
  }),
  tipo: 'edicao_registo',
  versaoAtual: (estado, e) => {
    const ep = estado.episodios.find((x) => x.id === e.episodioId);
    return ep && (ep.planoEscalada?.versao ?? 0);
  },
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId, versao, ...campos }, ctx) {
    const ep = internado(estado, episodioId);
    const anterior = ep.planoEscalada;
    if (campos.limites === 'com_limites' && !campos.limitesTexto) throw new ErroComando('invalido', 'Escreva quais são os limites ao tratamento.');
    if (campos.limites !== 'com_limites' && campos.limitesTexto) {
      throw new ErroComando('invalido', 'Há limites escritos: escolha «com limites» ou apague o texto.');
    }
    const mudouLimites =
      campos.limites !== (anterior?.limites ?? 'por_definir') || campos.limitesTexto !== (anterior?.limitesTexto ?? '');
    if (mudouLimites && !eMedico(ctx.perfil)) {
      throw new ErroComando('proibido', 'Só um médico define ou altera os limites ao tratamento.');
    }
    const autor = autoria(ctx);
    const decisao =
      campos.limites === 'por_definir'
        ? {}
        : mudouLimites
          ? { limitesPor: autor.autorNome, limitesEm: autor.em }
          : { limitesPor: anterior?.limitesPor, limitesEm: anterior?.limitesEm };
    const planoEscalada: PlanoEscalada = { versao: versao + 1, ...campos, ...decisao, ...autor };
    return { estado: comEpisodio(estado, { ...ep, planoEscalada }), mensagem: 'Plano se piorar gravado.' };
  },
};

// --- definirAlvoOxigenio ---
/** Alvo de 88 a 92% (escala 2 do NEWS2), para insuficiência respiratória hipercápnica. Só vale para as medições seguintes. */
export const definirAlvoOxigenio: DefinicaoComando<{ episodioId: string; baixo: boolean; motivo: string }> = {
  nome: 'definirAlvoOxigenio',
  entrada: z.object({ episodioId: id100, baixo: z.boolean(), motivo: z.string().trim().min(1, 'Escreva o motivo.').max(500) }),
  tipo: 'intencao',
  permitido: (perfil) => eMedico(perfil),
  executar(estado, { episodioId, baixo, motivo }, ctx) {
    const ep = internado(estado, episodioId);
    if ((ep.escalaSpo2 === 2) === baixo) throw new ErroComando('conflito', 'O alvo de oxigénio já estava assim. Os dados foram atualizados.');
    const nota = criarNota(`Alvo de oxigénio ${baixo ? '88 a 92%' : 'habitual'} (NEWS2). Motivo: ${motivo}`, ctx);
    return {
      estado: comEpisodio(estado, { ...ep, escalaSpo2: baixo ? 2 : undefined, notasEvolucao: [nota, ...ep.notasEvolucao] }),
      mensagem: 'Alvo de oxigénio alterado. Vale a partir da próxima medição.',
    };
  },
};

export const comandosFicha = [definirAlvoOxigenio, escreverNota, registarAlergias, atualizarPlanoCuidados, atualizarPlanoEscalada] as const;
