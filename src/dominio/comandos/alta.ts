import { z } from 'zod';
import { DESTINOS_ALTA, TIPOS_FECHO, podeAnularAlta, type DestinoAlta, type RegistoAlta, type TipoFecho } from '../../../shared/alta';
import { dataLisboa, somarDias } from '../../../shared/datas';
import { ErroComando, type DefinicaoComando, type EstadoDominio } from '../../../shared/estado';
import { comSituacaoClinica } from '../../engine/situacaoClinica';
import type { EpisodioUHD } from '../../types/uhd';
import { permitirClinico } from './permissoes';

export const MAX_OBSERVACAO_ALTA_CHARS = 300;

export interface EntradaRegistarAlta {
  episodioId: string;
  data: string;
  tipoFecho: TipoFecho;
  destino?: DestinoAlta;
  observacao?: string;
}

const id100 = z.string().min(1).max(100);

function episodio(estado: EstadoDominio, id: string): EpisodioUHD {
  const ep = estado.episodios.find((e) => e.id === id);
  if (!ep) throw new ErroComando('nao_encontrado', `Episódio ${id.slice(0, 100)} não encontrado.`);
  return ep;
}

const substituir = (estado: EstadoDominio, novo: EpisodioUHD) => estado.episodios.map((e) => (e.id === novo.id ? novo : e));

export const registarAlta: DefinicaoComando<EntradaRegistarAlta> = {
  nome: 'registarAlta',
  entrada: z.object({
    episodioId: id100,
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    tipoFecho: z.enum(TIPOS_FECHO),
    destino: z.enum(DESTINOS_ALTA).optional(),
    observacao: z.string().max(MAX_OBSERVACAO_ALTA_CHARS).optional(),
  }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId, data, tipoFecho, destino, observacao }, ctx) {
    const ep = episodio(estado, episodioId);
    if (ep.estado === 'alta_concluida') throw new ErroComando('conflito', 'Este episódio já teve alta.');
    const hoje = dataLisboa(ctx.agora);
    // O formato já vem validado; `somarDias` normaliza datas que não existem (30 de fevereiro → 2 de março).
    if (somarDias(data, 0) !== data) throw new ErroComando('invalido', 'Data de alta inválida.');
    if (data > hoje) throw new ErroComando('invalido', 'A data de alta não pode ser futura.');
    if (data < somarDias(hoje, -(ep.diaInternamento - 1))) {
      throw new ErroComando('invalido', 'A data de alta não pode ser anterior à admissão.');
    }
    if (tipoFecho === 'alta_clinica' && !destino) throw new ErroComando('invalido', 'Indique o destino do doente.');
    if (tipoFecho !== 'alta_clinica' && destino) throw new ErroComando('invalido', 'Só a alta clínica tem destino.');

    const texto = observacao?.trim();
    const alta: RegistoAlta = {
      data,
      tipoFecho,
      ...(destino && { destino }),
      ...(texto && { observacao: texto }),
      origem: 'manual',
      registadaPorId: ctx.perfil.id,
      registadaPor: ctx.perfil.nome,
      registadaEm: ctx.agora.toISOString(),
    };
    return {
      estado: {
        ...estado,
        episodios: substituir(estado, { ...ep, estado: 'alta_concluida', alta, visitaNaoProgramadaPendente: false }),
        pedidosNaoProgramados: estado.pedidosNaoProgramados.map((p) =>
          p.episodioId === ep.id && p.estado !== 'resolvida' ? { ...p, estado: 'resolvida' } : p,
        ),
      },
      mensagem: `Alta de ${ep.nome} registada.`,
    };
  },
};

/** A única forma de reabrir um episódio. Os pedidos fechados pela alta não reabrem. */
export const anularAlta: DefinicaoComando<{ episodioId: string }> = {
  nome: 'anularAlta',
  entrada: z.object({ episodioId: id100 }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId }, ctx) {
    const ep = episodio(estado, episodioId);
    if (ep.estado !== 'alta_concluida') throw new ErroComando('conflito', 'Este episódio não tem alta para anular.');
    if (!ep.alta) {
      throw new ErroComando('conflito', 'Esta alta é anterior ao registo de altas e não pode ser anulada na app.');
    }
    if (!podeAnularAlta(ep.alta, ctx.agora)) {
      throw new ErroComando('conflito', 'Esta alta já não pode ser anulada (só no próprio dia ou no dia seguinte ao registo).');
    }
    if (estado.episodios.some((e) => e.id !== ep.id && e.processo === ep.processo && e.estado !== 'alta_concluida')) {
      throw new ErroComando('conflito', 'O doente já tem outro internamento ativo.');
    }
    const { alta: _alta, alertaSuDetalhe, reavaliacaoAte: _reavaliacao, ...resto } = ep;
    // Se foi para o hospital e ainda não voltou, reabre como estava.
    const noHospital = ep.idaSu !== undefined && !ep.idaSu.voltouEm;
    return {
      estado: { ...estado, episodios: substituir(estado, comSituacaoClinica({ ...resto, ...(noHospital ? { estado: 'alerta_su', alertaSuDetalhe } : { estado: 'ativo' }) })) },
      mensagem: `Alta de ${ep.nome} anulada.`,
    };
  },
};

export const comandosAlta = [registarAlta, anularAlta] as const;
