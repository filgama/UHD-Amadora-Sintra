import { z } from 'zod';
import {
  ErroComando,
  type DefinicaoComando,
  type EstadoDominio,
} from '../../../shared/estado';
import { chaveItemMala, gerarMalaEquipa, proximoEstadoEquipamento } from '../../engine/clinicalOps';
import { otimizarRotasVRP } from '../../engine/geoRouting';
import { naRota } from '../../engine/rota';
import { horaParaMinutos } from '../../engine/geoRouting';
import type { EpisodioUHD, EquipaTurno } from '../../types/uhd';
import { permitirClinico } from './permissoes';
import { diaHora, horaHHMM } from './tempo';
import { contar } from '../../../shared/texto';

/** Fator de trânsito por omissão (valor inicial do App; o App deixa o utilizador alterá-lo, por isso é opcional na entrada). */
const FATOR_TRANSITO = 1.1;
const id100 = z.string().min(1).max(100);
const permitido = (perfil: Parameters<typeof permitirClinico>[0]) => permitirClinico(perfil);

function equipaDe(estado: EstadoDominio, id: string): EquipaTurno {
  const eq = estado.equipas.find((e) => e.id === id);
  if (!eq) throw new ErroComando('nao_encontrado', `Equipa ${id.slice(0, 100)} não encontrada.`);
  return eq;
}

function episodioDe(estado: EstadoDominio, id: string): EpisodioUHD {
  const ep = estado.episodios.find((e) => e.id === id);
  if (!ep) throw new ErroComando('nao_encontrado', `Episódio ${id.slice(0, 100)} não encontrado.`);
  return ep;
}

// --- toggleEquipaAtiva ---
/** Doentes da equipa ainda por visitar hoje. */
export function porVisitar(episodios: EpisodioUHD[], equipaId: string): EpisodioUHD[] {
  return episodios.filter(
    (e) => e.equipaId === equipaId && naRota(e) && !e.visitaConcluidaHoje,
  );
}

export const toggleEquipaAtiva: DefinicaoComando<{ equipaId: string; confirmarSemEquipa?: boolean }> = {
  nome: 'toggleEquipaAtiva',
  entrada: z.object({ equipaId: id100, confirmarSemEquipa: z.boolean().optional() }),
  tipo: 'intencao',
  permitido,
  executar(estado, { equipaId, confirmarSemEquipa }) {
    const equipa = equipaDe(estado, equipaId);
    const doentes = equipa.ativa ? porVisitar(estado.episodios, equipaId) : [];
    if (doentes.length > 0 && !confirmarSemEquipa) {
      throw new ErroComando(
        'conflito',
        `${equipa.nome} tem ${contar(doentes.length, 'doente', 'doentes')} por visitar. Passe-os para outra equipa ou confirme que ficam sem equipa.`,
      );
    }
    return {
      ...(doentes.length > 0 && {
        mensagem: `${equipa.nome} indisponível: sem equipa ${contar(doentes.length, 'doente', 'doentes')} por visitar. Reotimize as rotas ou transfira-os.`,
      }),
      estado: {
        ...estado,
        equipas: estado.equipas.map((eq) => (eq.id === equipaId ? { ...eq, ativa: !eq.ativa } : eq)),
      },
    };
  },
};

// --- otimizarRotas ---
export interface ResumoOtimizacao {
  kmPoupados: number;
  minutosPoupados: number;
  violacoesResolvidas: number;
  equipasAtivas: number;
}
export const otimizarRotas: DefinicaoComando<{ fatorTransito?: number }, ResumoOtimizacao> = {
  nome: 'otimizarRotas',
  entrada: z.object({ fatorTransito: z.number().finite().min(0.5).max(3).optional() }),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const res = otimizarRotasVRP(
      estado.equipas,
      estado.episodios,
      entrada.fatorTransito ?? FATOR_TRANSITO,
      horaParaMinutos(horaHHMM(ctx.agora)),
    );
    const detalheJanelas =
      res.violacoesResolvidas > 0 ? ` · ${contar(res.violacoesResolvidas, 'conflito de horário resolvido', 'conflitos de horário resolvidos')}` : '';
    return {
      estado: {
        ...estado,
        episodios: res.episodiosOtimizados,
        kmPoupadosHoje: Number((estado.kmPoupadosHoje + res.kmPoupados).toFixed(1)),
      },
      mensagem: `Rotas otimizadas (${res.rotasDepois.length} equipas ativas · -${res.kmPoupados} km / -${res.minutosPoupados} min${detalheJanelas}).`,
      dados: {
        kmPoupados: res.kmPoupados,
        minutosPoupados: res.minutosPoupados,
        violacoesResolvidas: res.violacoesResolvidas,
        equipasAtivas: res.rotasDepois.length,
      },
    };
  },
};

// --- reordenarParagem ---
export const reordenarParagem: DefinicaoComando<{ episodioId: string; direcao: 'up' | 'down' }> = {
  nome: 'reordenarParagem',
  entrada: z.object({ episodioId: id100, direcao: z.enum(['up', 'down']) }),
  tipo: 'intencao',
  permitido,
  executar(estado, { episodioId, direcao }) {
    const alvo = episodioDe(estado, episodioId);
    const mesmaEquipa = estado.episodios
      .filter((e) => e.equipaId === alvo.equipaId && naRota(e))
      .sort((a, b) => a.ordemNaRota - b.ordemNaRota);
    const idx = mesmaEquipa.findIndex((e) => e.id === episodioId);
    if (idx < 0) throw new ErroComando('invalido', 'A paragem já não faz parte da rota ativa.');
    const swapIdx = direcao === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= mesmaEquipa.length) {
      throw new ErroComando('invalido', `Não é possível mover a paragem para ${direcao === 'up' ? 'cima' : 'baixo'}.`);
    }
    const reordenadas = [...mesmaEquipa];
    [reordenadas[idx], reordenadas[swapIdx]] = [reordenadas[swapIdx], reordenadas[idx]];
    const ordemMap = new Map(reordenadas.map((e, i) => [e.id, i + 1]));
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) => (ordemMap.has(e.id) ? { ...e, ordemNaRota: ordemMap.get(e.id)! } : e)),
      },
    };
  },
};

// --- transferirDoenteEquipa ---
export const transferirDoenteEquipa: DefinicaoComando<{ episodioId: string; novaEquipaId: string }> = {
  nome: 'transferirDoenteEquipa',
  entrada: z.object({ episodioId: id100, novaEquipaId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { episodioId, novaEquipaId }) {
    episodioDe(estado, episodioId);
    const destino = equipaDe(estado, novaEquipaId);
    if (!destino.ativa) throw new ErroComando('invalido', 'A equipa de destino não está ativa.');
    const maxOrdem = estado.episodios
      .filter((e) => e.equipaId === novaEquipaId && e.id !== episodioId)
      .reduce((m, e) => Math.max(m, e.ordemNaRota), 0);
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === episodioId ? { ...e, equipaId: novaEquipaId, ordemNaRota: maxOrdem + 1 } : e,
        ),
      },
      mensagem: 'Doente transferido de viatura com recálculo imediato de ETAs e mala.',
    };
  },
};

// --- resolverLoneWorker ---
export const resolverLoneWorker: DefinicaoComando<{ episodioId: string }> = {
  nome: 'resolverLoneWorker',
  entrada: z.object({ episodioId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { episodioId }, ctx) {
    episodioDe(estado, episodioId);
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === episodioId ? { ...e, loneWorkerOverdue: false, equipaSeguraEm: ctx.agora.toISOString() } : e,
        ),
      },
      mensagem: 'Contacto com a equipa confirmado.',
    };
  },
};

// --- toggleItemMala ---
/** itemId = `chaveItemMala(...)`: leva a quantidade, para a marca cair quando passa a ser precisa outra. */
export const toggleItemMala: DefinicaoComando<{ itemId: string }> = {
  nome: 'toggleItemMala',
  entrada: z.object({ itemId: z.string().min(1).max(200) }),
  tipo: 'intencao',
  permitido,
  executar(estado, { itemId }) {
    const sep = itemId.indexOf('::');
    if (sep <= 0 || sep + 2 >= itemId.length) {
      throw new ErroComando('invalido', 'Identificador de item da mala inválido.');
    }
    const equipaId = itemId.slice(0, sep);
    equipaDe(estado, equipaId);
    // Um item já assinalado mas entretanto removido da mala (ex.: transferência) pode sempre ser desmarcado.
    const existe =
      gerarMalaEquipa(equipaId, estado.episodios).some((i) => chaveItemMala(equipaId, i) === itemId) ||
      Object.prototype.hasOwnProperty.call(estado.malaCheckedIds, itemId);
    if (!existe) throw new ErroComando('nao_encontrado', 'Item da mala não encontrado.');
    return {
      estado: {
        ...estado,
        malaCheckedIds: { ...estado.malaCheckedIds, [itemId]: !estado.malaCheckedIds[itemId] },
      },
    };
  },
};

// --- entregarAmostraLab ---
export const entregarAmostraLab: DefinicaoComando<{ amostraId: string }> = {
  nome: 'entregarAmostraLab',
  entrada: z.object({ amostraId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { amostraId }, ctx) {
    if (!estado.amostras.some((a) => a.id === amostraId)) {
      throw new ErroComando('nao_encontrado', `Amostra ${amostraId.slice(0, 100)} não encontrada.`);
    }
    const hora = horaHHMM(ctx.agora);
    return {
      estado: {
        ...estado,
        amostras: estado.amostras.map((a) =>
          a.id === amostraId ? { ...a, estado: 'entregue_laboratorio', entregueEm: hora } : a,
        ),
      },
      mensagem: 'Entrega de amostra biológica confirmada no laboratório HFF.',
    };
  },
};

// --- avancarEstadoEquipamento ---
export const avancarEstadoEquipamento: DefinicaoComando<{ equipamentoId: string }> = {
  nome: 'avancarEstadoEquipamento',
  entrada: z.object({ equipamentoId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { equipamentoId }, ctx) {
    const eqp = estado.equipamentos.find((e) => e.id === equipamentoId);
    if (!eqp) throw new ErroComando('nao_encontrado', `Equipamento ${equipamentoId.slice(0, 100)} não encontrado.`);
    const next = proximoEstadoEquipamento(eqp.estado);
    if (next === eqp.estado) {
      throw new ErroComando('invalido', 'O equipamento já está pronto; não há estado seguinte.');
    }
    return {
      estado: {
        ...estado,
        equipamentos: estado.equipamentos.map((e) =>
          e.id !== equipamentoId
            ? e
            : {
                ...e,
                estado: next,
                episodioId: next === 'pronto' ? undefined : e.episodioId,
                nomeDoente: next === 'pronto' ? undefined : e.nomeDoente,
                ultimaAtualizacao: diaHora(ctx.agora),
              },
        ),
      },
    };
  },
};

export const comandosRotas = [
  toggleEquipaAtiva,
  otimizarRotas,
  reordenarParagem,
  transferirDoenteEquipa,
  resolverLoneWorker,
  toggleItemMala,
  entregarAmostraLab,
  avancarEstadoEquipamento,
] as const;
