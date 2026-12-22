/**
 * Que doente mostra o Modo Terreno. O estado é atualizado a cada 20 s: o doente no ecrã só muda quando o
 * utilizador escolhe outro, para o que escreveu não passar de um doente para outro.
 */
import type { EpisodioUHD } from '../types/uhd';

/** Paragens da rota de uma equipa, por ordem. */
export function visitasDaEquipa(episodios: EpisodioUHD[], equipaId: string): EpisodioUHD[] {
  return episodios
    .filter((e) => e.equipaId === equipaId && e.estado !== 'alta_concluida' && e.estado !== 'alerta_su')
    .sort((a, b) => a.ordemNaRota - b.ordemNaRota);
}

/**
 * O doente escolhido mantém-se mesmo com alta, mudado de equipa ou noutra posição da rota; sem escolha (ou se
 * o episódio deixou de existir), a primeira paragem da equipa.
 */
export function visitaAtiva(episodios: EpisodioUHD[], equipaId: string, escolhidoId: string): EpisodioUHD | null {
  return episodios.find((e) => e.id === escolhidoId) ?? visitasDaEquipa(episodios, equipaId)[0] ?? null;
}

/** Ao abrir o ecrã: o doente pedido em Internados UHD, se ainda está internado. */
export function escolhaInicial(
  episodios: EpisodioUHD[],
  equipaOmissao: string,
  focoId: string | null | undefined,
): { equipaId: string; visitaId: string } {
  const foco = episodios.find((e) => e.id === focoId && e.estado !== 'alta_concluida');
  if (foco) return { equipaId: foco.equipaId, visitaId: foco.id };
  return { equipaId: equipaOmissao, visitaId: visitasDaEquipa(episodios, equipaOmissao)[0]?.id ?? '' };
}

/** O que o utilizador preenche sobre um doente; é descartado quando o doente muda. */
export interface RascunhoVisita {
  episodioId: string;
  pas: string;
  pad: string;
  fc: string;
  spo2: string;
  temp: string;
  notaEvolucao: string;
  decisaoEquipAlta: '' | 'recolhido_viatura' | 'recolha_posterior';
  feedback: string | null;
  abaMonitorizacao: 'formulario' | 'historico';
}

/** Os sinais vitais abrem vazios: com a última leitura já escrita, gravar sem mexer repetia valores antigos. */
export function rascunhoVisita(ep: EpisodioUHD | null): RascunhoVisita {
  return {
    episodioId: ep?.id ?? '',
    pas: '',
    pad: '',
    fc: '',
    spo2: '',
    temp: '',
    notaEvolucao: '',
    decisaoEquipAlta: '',
    feedback: null,
    abaMonitorizacao: 'formulario',
  };
}

export type RascunhosVisita = Record<string, RascunhoVisita>;

/** O rascunho é de cada doente: mudar de doente ou de ecrã não apaga nem mistura o que está escrito. */
export function alterarRascunhos(
  rascunhos: RascunhosVisita,
  episodioId: string,
  alterar: (r: RascunhoVisita) => Partial<RascunhoVisita>,
): RascunhosVisita {
  const atual = rascunhos[episodioId] ?? { ...rascunhoVisita(null), episodioId };
  return { ...rascunhos, [episodioId]: { ...atual, ...alterar(atual) } };
}
