/**
 * Que doente mostra o Modo Terreno. O estado é atualizado a cada 20 s: o doente no ecrã só muda quando o
 * utilizador escolhe outro, para o que escreveu não passar de um doente para outro.
 */
import type { EpisodioUHD, RascunhoMonitorizacaoVisita } from '../types/uhd';
import { vitaisPorPreencher } from './vitaisUi';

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

/** Colheita por registar. */
export interface RascunhoColheita {
  analises: string[];
  outra: string;
  refrigerada: boolean | null;
}

export const COLHEITA_VAZIA: RascunhoColheita = { analises: [], outra: '', refrigerada: null };

export const colheitaPreenchida = (c: RascunhoColheita): boolean =>
  c.analises.length > 0 || c.outra.trim() !== '' || c.refrigerada !== null;

/** O que o utilizador preenche sobre um doente. */
export interface RascunhoVisita {
  episodioId: string;
  pas: string;
  pad: string;
  fc: string;
  spo2: string;
  temp: string;
  /** Instante ISO em que se começou a escrever esta leitura. */
  vitaisDesde: string | null;
  colheita: RascunhoColheita;
  notaEvolucao: string;
  decisaoEquipAlta: '' | 'recolhido_viatura' | 'recolha_posterior';
  feedback: string | null;
  /** Última gravação de sinais vitais, mostrada junto dos campos. */
  avisoVitais: { texto: string; nivel: 'normal' | 'desvio_ligeiro' | 'critico' } | null;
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
    vitaisDesde: null,
    colheita: COLHEITA_VAZIA,
    notaEvolucao: '',
    decisaoEquipAlta: '',
    feedback: null,
    avisoVitais: null,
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

export type CampoVital = 'pas' | 'pad' | 'fc' | 'spo2' | 'temp';
export const VITAIS_VAZIOS = { pas: '', pad: '', fc: '', spo2: '', temp: '', vitaisDesde: null } as const;

/** Escreve um sinal vital e guarda quando a leitura começou a ser escrita. */
export function escreverVital(r: RascunhoVisita, campo: CampoVital, valor: string, agora: Date): Partial<RascunhoVisita> {
  return { [campo]: valor, vitaisDesde: vitaisPorPreencher(r) ? agora.toISOString() : r.vitaisDesde };
}

/** A hora gravada é a do clique: valores escritos há mais tempo do que isto têm de ser confirmados. */
export const VALIDADE_VITAIS_ESCRITOS_MS = 60 * 60_000;

export const vitaisEscritosHaMuito = (r: RascunhoVisita, agora: Date): boolean =>
  !vitaisPorPreencher(r) &&
  r.vitaisDesde !== null &&
  agora.getTime() - new Date(r.vitaisDesde).getTime() > VALIDADE_VITAIS_ESCRITOS_MS;

/** Doentes com alguma coisa escrita e não gravada, para avisar antes de limpar o dispositivo ou sair. */
export function doentesPorGravar(
  rascunhos: RascunhosVisita,
  monitorizacoes: ReadonlyMap<string, RascunhoMonitorizacaoVisita>,
): number {
  const ids = new Set(
    Object.values(rascunhos)
      .filter((r) => !vitaisPorPreencher(r) || r.notaEvolucao.trim() !== '' || colheitaPreenchida(r.colheita))
      .map((r) => r.episodioId),
  );
  // A chave das monitorizações é «episódio|dia».
  for (const chave of monitorizacoes.keys()) ids.add(chave.split('|')[0]!);
  return ids.size;
}
