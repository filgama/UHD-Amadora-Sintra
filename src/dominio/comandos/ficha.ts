import { z } from 'zod';
import { dataLisboa, diasEntre, somarDias } from '../../../shared/datas';
import { ErroComando, type DefinicaoComando } from '../../../shared/estado';
import { formatarDataAlta } from '../altaUi';
import { criarNota } from '../notas';
import { episodioInternado } from './episodio';
import { permitirClinico } from './permissoes';

export const MAX_NOTA_CHARS = 2000;
/** Uma previsão mais longe do que isto é quase de certeza um engano no ano ou no mês. */
export const MAX_DIAS_PREVISAO_ALTA = 90;

const id100 = z.string().min(1).max(100);

export const adicionarNota: DefinicaoComando<{ episodioId: string; texto: string }> = {
  nome: 'adicionarNota',
  entrada: z.object({ episodioId: id100, texto: z.string().trim().min(1, 'Escreva a nota.').max(MAX_NOTA_CHARS) }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId, texto }, ctx) {
    const ep = episodioInternado(estado, episodioId);
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === ep.id ? { ...e, notasEvolucao: [criarNota(texto, ctx), ...e.notasEvolucao] } : e,
        ),
      },
      mensagem: `Nota de ${ep.nome} gravada.`,
    };
  },
};

export const alterarPrevisaoAlta: DefinicaoComando<{ episodioId: string; data: string }> = {
  nome: 'alterarPrevisaoAlta',
  entrada: z.object({ episodioId: id100, data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId, data }, ctx) {
    const ep = episodioInternado(estado, episodioId);
    // `somarDias` normaliza datas que não existem (30 de fevereiro → 2 de março).
    if (somarDias(data, 0) !== data) throw new ErroComando('invalido', 'Data inválida.');
    const dias = diasEntre(dataLisboa(ctx.agora), data);
    if (dias < 0) throw new ErroComando('invalido', 'A previsão de alta não pode ser uma data passada.');
    if (dias > MAX_DIAS_PREVISAO_ALTA) {
      throw new ErroComando('invalido', `A previsão de alta não pode passar de ${MAX_DIAS_PREVISAO_ALTA} dias.`);
    }
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === ep.id
            ? {
                ...e,
                previsaoAltaDias: dias,
                altaHoje: dias === 0,
                // Os estados de alerta mantêm-se; só «ativo» e «alta prevista» dependem da data.
                estado: e.estado === 'ativo' || e.estado === 'alta_prevista' ? (dias === 0 ? 'alta_prevista' : 'ativo') : e.estado,
              }
            : e,
        ),
      },
      mensagem: `Previsão de alta de ${ep.nome}: ${formatarDataAlta(data)}.`,
    };
  },
};

export const comandosFicha = [adicionarNota, alterarPrevisaoAlta] as const;
