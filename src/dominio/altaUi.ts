import { podeAnularAlta, type DestinoAlta, type TipoFecho } from '../../shared/alta';
import { somarDias } from '../../shared/datas';
import { classificarSinaisVitais } from '../engine/clinicalOps';
import { POLITICA_DGS_BASE } from '../engine/dgsRules';
import type { EpisodioUHD } from '../types/uhd';
import { MAX_OBSERVACAO_ALTA_CHARS, type EntradaRegistarAlta } from './comandos/alta';

export interface FormularioAlta {
  data: string;
  tipoFecho: TipoFecho | '';
  destino: DestinoAlta | '';
  observacao: string;
}

export const dataAdmissaoEpisodio = (diaInternamento: number, hoje: string): string =>
  somarDias(hoje, -(diaInternamento - 1));

/** `AAAA-MM-DD` → `dd/mm/aaaa`. */
export const formatarDataAlta = (data: string): string => data.split('-').reverse().join('/');

/** As mesmas regras (e mensagens) do comando `registarAlta`, para avisar antes de enviar. */
export function erroFormularioAlta(f: FormularioAlta, dataAdmissao: string, hoje: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data) || somarDias(f.data, 0) !== f.data) return 'Data de alta inválida.';
  if (f.data > hoje) return 'A data de alta não pode ser futura.';
  if (f.data < dataAdmissao) return 'A data de alta não pode ser anterior à admissão.';
  if (!f.tipoFecho) return 'Indique o tipo de fecho.';
  if (f.tipoFecho === 'alta_clinica' && !f.destino) return 'Indique o destino do doente.';
  if (f.tipoFecho !== 'alta_clinica' && f.destino) return 'Só a alta clínica tem destino.';
  if (f.observacao.length > MAX_OBSERVACAO_ALTA_CHARS) {
    return `A observação tem no máximo ${MAX_OBSERVACAO_ALTA_CHARS} caracteres.`;
  }
  return null;
}

/** Entrada do comando a partir de um formulário já validado. */
export function entradaAlta(episodioId: string, f: FormularioAlta): EntradaRegistarAlta {
  const observacao = f.observacao.trim();
  return {
    episodioId,
    data: f.data,
    tipoFecho: f.tipoFecho as TipoFecho,
    ...(f.tipoFecho === 'alta_clinica' && f.destino && { destino: f.destino }),
    ...(observacao && { observacao }),
  };
}

export type CampoSinal = 'pas' | 'pad' | 'fc' | 'spo2' | 'temp' | 'lactato' | 'pcr';

/** Valores dentro do normal, para isolar um campo na classificação do protocolo. */
const SINAIS_NORMAIS = { pas: 120, pad: 75, fc: 75, spo2: 98, temp: 36.5, registadoEm: '' };
const LACTATO_MAXIMO = POLITICA_DGS_BASE.criterios.find((c) => c.id === 'dgs-lactato')!.valorMin as number;
/** Entre este valor e o limite crítico, a PAD baixa só é assinalada no histórico; não gera alerta. */
const PAD_MINIMA = 60;
// Sem limiar no projeto: PCR (mg/dL, a unidade de `SinaisVitais`).
const PCR_MAXIMA = 0.5;

export function foraDoNormal(campo: CampoSinal, valor: number): boolean {
  switch (campo) {
    case 'pad':
      return valor < PAD_MINIMA || classificarSinaisVitais({ ...SINAIS_NORMAIS, pad: valor }).nivel !== 'normal';
    case 'lactato':
      return valor > LACTATO_MAXIMO;
    case 'pcr':
      return valor > PCR_MAXIMA;
    default:
      return classificarSinaisVitais({ ...SINAIS_NORMAIS, [campo]: valor }).nivel !== 'normal';
  }
}

/** Altas que ainda podem ser anuladas, da registada há menos tempo para a mais antiga. */
export function altasAnulaveis(episodios: EpisodioUHD[], agora: Date): EpisodioUHD[] {
  return episodios
    .filter((e) => e.estado === 'alta_concluida' && podeAnularAlta(e.alta, agora))
    .sort((a, b) => b.alta!.registadaEm.localeCompare(a.alta!.registadaEm));
}

/** Há um check-in sem check-out (numa segunda visita do dia, a chegada é posterior à saída anterior). */
export function visitaEmCurso(ep: Pick<EpisodioUHD, 'checkInAt' | 'checkOutAt'>): boolean {
  return !!ep.checkInAt && (!ep.checkOutAt || ep.checkInAt > ep.checkOutAt);
}

export interface EnvioAlta {
  chave: string;
  idComando: string;
}

/**
 * Enquanto o formulário não muda, repete-se o `idComando`: se o servidor gravou mas a resposta se perdeu, a
 * repetição é reconhecida em vez de ser recusada como «já teve alta».
 */
export function idComandoParaEnvio(
  anterior: EnvioAlta | null,
  entrada: EntradaRegistarAlta,
  gerar: () => string,
): EnvioAlta {
  const chave = JSON.stringify(entrada);
  return anterior?.chave === chave ? anterior : { chave, idComando: gerar() };
}

/**
 * Tab dentro de uma janela modal com `total` elementos focáveis, estando o foco no `indice` (-1 se em nenhum):
 * o índice a focar, ou `null` se o browser pode avançar sozinho.
 */
export function destinoDoTab(indice: number, total: number, recuar: boolean): number | null {
  if (total === 0) return null;
  if (recuar) return indice <= 0 ? total - 1 : null;
  return indice < 0 || indice === total - 1 ? 0 : null;
}
