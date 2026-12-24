import type { ContextoComando, EstadoDominio } from '../../shared/estado';
import type { EpisodioUHD } from '../types/uhd';
import { novoId } from './id';

/**
 * Um pedido de visita novo vale mais do que o «não» da reunião: fica uma decisão nova e o doente volta à rota. A
 * anterior não se apaga.
 */
export function comVisitaDeNovo(estado: EstadoDominio, e: EpisodioUHD, nota: string, ctx: ContextoComando): EpisodioUHD {
  const d = e.decisaoHoje;
  if (!d || d.visita) return e;
  return {
    ...e,
    decisaoHoje: {
      id: novoId(),
      reuniaoId: d.reuniaoId,
      data: d.data,
      visita: true,
      emAlerta: false,
      nota,
      depoisDeFechada: estado.reunioes.some((r) => r.id === d.reuniaoId && r.fechadaEm !== undefined),
      autorId: ctx.perfil.id,
      autorNome: ctx.perfil.nome,
      em: ctx.agora.toISOString(),
    },
  };
}
