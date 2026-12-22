import { z } from 'zod';
import {
  ErroComando,
  type DefinicaoComando,
  type EstadoDominio,
} from '../../../shared/estado';
import { gerarMalaEquipa, proximoEstadoEquipamento } from '../../engine/clinicalOps';
import { otimizarRotasVRP } from '../../engine/geoRouting';
import type { EquipaTurno } from '../../types/uhd';
import { episodioInternado } from './episodio';
import { permitirClinico } from './permissoes';
import { dataHoraLisboa, horaHHMM } from './tempo';

/** Fator de trânsito por omissão (valor inicial do App; o App deixa o utilizador alterá-lo, por isso é opcional na entrada). */
const FATOR_TRANSITO = 1.1;
const id100 = z.string().min(1).max(100);
const permitido = (perfil: Parameters<typeof permitirClinico>[0]) => permitirClinico(perfil);

function equipaDe(estado: EstadoDominio, id: string): EquipaTurno {
  const eq = estado.equipas.find((e) => e.id === id);
  if (!eq) throw new ErroComando('nao_encontrado', `Equipa ${id.slice(0, 100)} não encontrada.`);
  return eq;
}

// --- toggleEquipaAtiva ---
export const toggleEquipaAtiva: DefinicaoComando<{ equipaId: string }> = {
  nome: 'toggleEquipaAtiva',
  entrada: z.object({ equipaId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { equipaId }) {
    equipaDe(estado, equipaId);
    return {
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
  executar(estado, entrada) {
    const res = otimizarRotasVRP(estado.equipas, estado.episodios, entrada.fatorTransito ?? FATOR_TRANSITO);
    const detalheJanelas =
      res.violacoesResolvidas > 0 ? ` · ${res.violacoesResolvidas} conflito(s) de janela resolvido(s)` : '';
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
    const alvo = episodioInternado(estado, episodioId);
    const mesmaEquipa = estado.episodios
      .filter((e) => e.equipaId === alvo.equipaId && e.estado !== 'alta_concluida' && e.estado !== 'alerta_su')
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
    episodioInternado(estado, episodioId);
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
      mensagem: 'Doente mudado de equipa. As horas previstas e a mala foram atualizadas.',
    };
  },
};

// --- resolverLoneWorker ---
export const resolverLoneWorker: DefinicaoComando<{ episodioId: string }> = {
  nome: 'resolverLoneWorker',
  entrada: z.object({ episodioId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { episodioId }) {
    episodioInternado(estado, episodioId);
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) => (e.id === episodioId ? { ...e, loneWorkerOverdue: false } : e)),
      },
      mensagem: 'Contacto com a equipa confirmado.',
    };
  },
};

// --- toggleItemMala ---
/** itemId = `${equipaId}::${nome do item}` (a mesma chave que a vista da mala usa). */
export const toggleItemMala: DefinicaoComando<{ itemId: string }> = {
  nome: 'toggleItemMala',
  entrada: z.object({ itemId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { itemId }) {
    const sep = itemId.indexOf('::');
    if (sep <= 0 || sep + 2 >= itemId.length) {
      throw new ErroComando('invalido', 'Identificador de item da mala inválido.');
    }
    const equipaId = itemId.slice(0, sep);
    const nome = itemId.slice(sep + 2);
    equipaDe(estado, equipaId);
    // Um item já assinalado mas entretanto removido da mala (ex.: transferência) pode sempre ser desmarcado.
    const existe =
      gerarMalaEquipa(equipaId, estado.episodios).some((i) => i.nome === nome) ||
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
                ultimaAtualizacao: dataHoraLisboa(ctx.agora),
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
