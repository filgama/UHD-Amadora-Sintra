import type { Consciencia, SinaisVitais } from '../types/uhd';

/**
 * NEWS2 (Royal College of Physicians, 2017). Só calcula e mostra: não cria alertas nem ordena doentes enquanto um
 * médico não aprovar esse uso.
 */
export type ParametroNews2 = 'fr' | 'spo2' | 'oxigenio' | 'pas' | 'fc' | 'consciencia' | 'temp';
export type NivelNews2 = 'baixo' | 'baixo_medio' | 'medio' | 'alto';

export type ResultadoNews2 =
  | { estado: 'nao_aplicavel'; motivo: string }
  | { estado: 'incompleto'; faltam: string[] }
  | { estado: 'completo'; total: number; nivel: NivelNews2; parcelas: { parametro: ParametroNews2; pontos: number }[] };

export const NOMES_NEWS2: Record<ParametroNews2, string> = {
  fr: 'frequência respiratória',
  spo2: 'SpO₂',
  oxigenio: 'oxigénio',
  pas: 'tensão sistólica',
  fc: 'pulso',
  consciencia: 'consciência',
  temp: 'temperatura',
};

export const NIVEIS_NEWS2: Record<NivelNews2, string> = {
  baixo: 'Baixo',
  baixo_medio: 'Baixo a médio: revisão urgente',
  medio: 'Médio: revisão urgente',
  alto: 'Alto: resposta de emergência',
};

export const LABELS_CONSCIENCIA: Record<Consciencia, string> = {
  alerta: 'Alerta',
  confusao: 'Confusão nova',
  voz: 'Responde à voz',
  dor: 'Responde à dor',
  sem_resposta: 'Sem resposta',
};

/** Pontos do primeiro degrau cujo máximo cobre o valor. */
const degraus = (v: number, tabela: readonly (readonly [max: number, pontos: number])[]) => tabela.find(([max]) => v <= max)![1];
const FIM = Infinity;

const pontosFr = (v: number) => degraus(v, [[8, 3], [11, 1], [20, 0], [24, 2], [FIM, 3]]);
const pontosPas = (v: number) => degraus(v, [[90, 3], [100, 2], [110, 1], [219, 0], [FIM, 3]]);
const pontosFc = (v: number) => degraus(v, [[40, 3], [50, 1], [90, 0], [110, 1], [130, 2], [FIM, 3]]);
/** A tabela tem uma casa decimal: 38,04 lê-se 38,0. */
const pontosTemp = (v: number) => degraus(Math.round(v * 10) / 10, [[35, 3], [36, 1], [38, 0], [39, 1], [FIM, 2]]);
const pontosSpo2 = (v: number) => degraus(v, [[91, 3], [93, 2], [95, 1], [FIM, 0]]);
/** Escala 2, alvo de 88 a 92%: acima do alvo só pontua se estiver a receber oxigénio. */
const pontosSpo2Escala2 = (v: number, oxigenio: boolean) =>
  v <= 92 ? degraus(v, [[83, 3], [85, 2], [87, 1], [92, 0]]) : oxigenio ? degraus(v, [[94, 1], [96, 2], [FIM, 3]]) : 0;

export function calcularNews2(
  sv: Pick<SinaisVitais, 'pas' | 'fc' | 'spo2' | 'temp' | 'fr' | 'oxigenio' | 'consciencia' | 'escalaSpo2'>,
  idade: number,
): ResultadoNews2 {
  if (idade < 16) return { estado: 'nao_aplicavel', motivo: 'não se usa em menores de 16 anos' };
  const { fr, oxigenio, consciencia } = sv;
  // Um total parcial pareceria baixo: com um valor em falta não há pontuação.
  if (fr === undefined || oxigenio === undefined || consciencia === undefined) {
    return {
      estado: 'incompleto',
      faltam: [
        ...(fr === undefined ? ['a frequência respiratória'] : []),
        ...(oxigenio === undefined ? ['se recebe oxigénio'] : []),
        ...(consciencia === undefined ? ['o estado de consciência'] : []),
      ],
    };
  }
  const pontos: Record<ParametroNews2, number> = {
    fr: pontosFr(fr),
    spo2: sv.escalaSpo2 === 2 ? pontosSpo2Escala2(sv.spo2, oxigenio) : pontosSpo2(sv.spo2),
    oxigenio: oxigenio ? 2 : 0,
    pas: pontosPas(sv.pas),
    fc: pontosFc(sv.fc),
    consciencia: consciencia === 'alerta' ? 0 : 3,
    temp: pontosTemp(sv.temp),
  };
  const parcelas = (Object.keys(pontos) as ParametroNews2[]).map((parametro) => ({ parametro, pontos: pontos[parametro] }));
  const total = parcelas.reduce((n, p) => n + p.pontos, 0);
  const nivel = total >= 7 ? 'alto' : total >= 5 ? 'medio' : parcelas.some((p) => p.pontos === 3) ? 'baixo_medio' : 'baixo';
  return { estado: 'completo', total, nivel, parcelas };
}
