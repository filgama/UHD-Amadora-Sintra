import { z } from 'zod';
import { dataLisboa, horaLisboa } from '../../../shared/datas';
import { ErroComando, type DefinicaoComando } from '../../../shared/estado';
import { comSituacaoClinica } from '../../engine/situacaoClinica';
import { dataPt } from '../fichaUi';
import { novoId } from '../id';
import { autoria, comEpisodio, internado } from './ficha';
import { permitirClinico } from './permissoes';

const id100 = z.string().min(1).max(100);
const MARGEM_FUTURO_MS = 5 * 60_000;

// --- registarIdaSU ---
/** Ida não programada à urgência. O doente sai da rota até voltar a casa ou ficar internado no hospital. */
export const registarIdaSU: DefinicaoComando<{ episodioId: string; em: string; causa: string }> = {
  nome: 'registarIdaSU',
  entrada: z.object({
    episodioId: id100,
    /** Hora a que saiu para o hospital. */
    em: z.string().datetime({ offset: true }),
    causa: z.string().trim().min(1, 'Escreva a causa.').max(500),
  }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId, em, causa }, ctx) {
    const ep = internado(estado, episodioId);
    if (ep.estado === 'alerta_su') throw new ErroComando('conflito', 'Já está registado que o doente foi para o hospital.');
    const d = new Date(em);
    if (d.getTime() > ctx.agora.getTime() + MARGEM_FUTURO_MS) throw new ErroComando('invalido', 'A hora de saída não pode ser futura.');
    if (ep.idaSu?.voltouEm && d.getTime() < Date.parse(ep.idaSu.voltouEm)) {
      throw new ErroComando('invalido', 'A hora de saída é anterior à última volta a casa.');
    }
    // Dia 1 é o da admissão.
    const diasDesde = Math.round((Date.parse(dataLisboa(ctx.agora)) - Date.parse(dataLisboa(d))) / 86_400_000);
    if (diasDesde > ep.diaInternamento - 1) throw new ErroComando('invalido', 'A hora de saída é anterior à admissão.');
    return {
      estado: comEpisodio(estado, {
        ...ep,
        estado: 'alerta_su',
        riscoPrioridade: 1,
        alertaSuDetalhe: `Saiu a ${dataPt(dataLisboa(d)).slice(0, 5)} às ${horaLisboa(d)}: ${causa}`,
        reavaliacaoAte: undefined,
        idaSu: { ...autoria(ctx), id: novoId(), em: d.toISOString(), causa, registadaEm: ctx.agora.toISOString() },
      }),
      mensagem: `${ep.nome}: ida ao hospital registada. Saiu da rota.`,
    };
  },
};

// --- registarVoltaCasa ---
export const registarVoltaCasa: DefinicaoComando<{ episodioId: string }> = {
  nome: 'registarVoltaCasa',
  entrada: z.object({ episodioId: id100 }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId }, ctx) {
    const ep = internado(estado, episodioId);
    if (ep.estado !== 'alerta_su') throw new ErroComando('conflito', 'O doente não está registado como tendo ido para o hospital.');
    const { alertaSuDetalhe: _detalhe, idaSu, ...resto } = ep;
    return {
      estado: comEpisodio(
        estado,
        comSituacaoClinica({
          ...resto,
          estado: 'ativo',
          ...(idaSu && { idaSu: idaSu.voltouEm ? idaSu : { ...idaSu, voltouEm: ctx.agora.toISOString(), voltouPor: ctx.perfil.nome } }),
        }),
      ),
      mensagem: `${ep.nome} voltou a casa e está de novo na rota.`,
    };
  },
};

// --- registarRastreioNutricional ---
export const registarRastreioNutricional: DefinicaoComando<{ episodioId: string; emRisco: boolean; rastreioAnteriorId: string | null }> = {
  nome: 'registarRastreioNutricional',
  entrada: z.object({ episodioId: id100, emRisco: z.boolean(), rastreioAnteriorId: id100.nullable() }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId, emRisco, rastreioAnteriorId }, ctx) {
    const ep = internado(estado, episodioId);
    if ((ep.rastreioNutricional?.id ?? null) !== rastreioAnteriorId) {
      throw new ErroComando('conflito', 'Um colega registou entretanto um rastreio. Veja-o antes de registar outro.');
    }
    return {
      estado: comEpisodio(estado, { ...ep, rastreioNutricional: { id: novoId(), emRisco, ...autoria(ctx) } }),
      mensagem: 'Rastreio nutricional registado.',
    };
  },
};

// --- registarSatisfacao ---
/** Anónima: guarda só o mês e quem respondeu (doente ou cuidador). Nunca o doente, o dia ou quem a registou. */
export const registarSatisfacao: DefinicaoComando<{ respondente: 'doente' | 'cuidador'; nota: number }> = {
  nome: 'registarSatisfacao',
  entrada: z.object({ respondente: z.enum(['doente', 'cuidador']), nota: z.number().int().min(1).max(5) }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { respondente, nota }, ctx) {
    return {
      estado: {
        ...estado,
        respostasSatisfacao: [...estado.respostasSatisfacao, { id: novoId(), mes: `${dataLisboa(ctx.agora).slice(0, 7)}-01`, respondente, nota }],
      },
      mensagem: 'Resposta registada.',
    };
  },
};

export const comandosSeguimento = [registarIdaSU, registarVoltaCasa, registarRastreioNutricional, registarSatisfacao] as const;
