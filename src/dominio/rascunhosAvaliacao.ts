/** Avaliações UHD começadas e não gravadas. Ficam na aplicação para não se perderem ao mudar de doente ou de ecrã. */
import type { CandidatoSU, RascunhoAvaliacaoUHD } from '../types/uhd';

export interface RascunhoAvaliacaoGuardado {
  /** Última avaliação do doente quando se começou a escrever: se mudar, outra pessoa avaliou entretanto. */
  avaliacaoAnteriorId: string | undefined;
  rascunho: RascunhoAvaliacaoUHD;
}

export type RascunhosAvaliacao = Map<string, RascunhoAvaliacaoGuardado>;

export const chaveRascunhoAvaliacao = (perfilId: string, candidatoId: string) => `${perfilId}|${candidatoId}`;

/**
 * O candidato aberto só muda quando a pessoa escolhe outro: mantém-se mesmo que alguém o avalie entretanto e ele saia
 * da lista. Sem escolha, o primeiro da lista visível.
 */
export function candidatoAberto(
  candidatos: CandidatoSU[],
  escolhidoId: string,
  visiveis: CandidatoSU[],
): CandidatoSU | null {
  return candidatos.find((c) => c.id === escolhidoId) ?? visiveis[0] ?? null;
}

/** Aviso ao sair ou limpar o dispositivo; `null` se não há nada por gravar. */
export function textoPorGravar(doentesTerreno: number, avaliacoes: number): string | null {
  const partes = [
    ...(doentesTerreno > 0 ? [`no Modo Terreno (${doentesTerreno} doente(s))`] : []),
    ...(avaliacoes > 0 ? [`em Avaliações UHD (${avaliacoes})`] : []),
  ];
  return partes.length > 0 ? `Há texto ou valores por gravar ${partes.join(' e ')}.` : null;
}
