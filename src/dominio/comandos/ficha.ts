import { z } from 'zod';
import type { DefinicaoComando } from '../../../shared/estado';
import { criarNota } from '../notas';
import { permitirClinico } from './permissoes';
import { baseTerreno, episodioDe, instante, type BaseTerreno } from './terreno';

export const MAX_NOTA = 2000;

// --- escreverNota ---
/** Uma nota não se edita: corrige-se com outra. */
export const escreverNota: DefinicaoComando<BaseTerreno & { episodioId: string; texto: string }> = {
  nome: 'escreverNota',
  entrada: z.object({
    ...baseTerreno,
    episodioId: z.string().min(1).max(100),
    texto: z.string().trim().min(1, 'Escreva a nota.').max(MAX_NOTA, `A nota tem mais de ${MAX_NOTA} caracteres.`),
  }) as unknown as z.ZodType<BaseTerreno & { episodioId: string; texto: string }>,
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, entrada, ctx) {
    const ep = episodioDe(estado, entrada.episodioId);
    const nota = criarNota(entrada.texto, { ...ctx, agora: instante(entrada, ctx) });
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === ep.id ? { ...e, notasEvolucao: [nota, ...e.notasEvolucao] } : e,
        ),
      },
    };
  },
};

export const comandosFicha = [escreverNota];
