import type { EventoClinicoLog, SinaisVitais } from '../types/uhd';

export type CamposVitais = Record<'pas' | 'pad' | 'fc' | 'spo2' | 'temp', string | number>;

/** Limites da base de dados (`sinais_vitais_*`), usados no formulário e no comando `registarSinaisVitais`. */
export const LIMITES_VITAIS = {
  pas: { nome: 'PAS', min: 40, max: 300 },
  pad: { nome: 'PAD', min: 20, max: 200 },
  fc: { nome: 'FC', min: 20, max: 250 },
  spo2: { nome: 'SpO2', min: 50, max: 100 },
  temp: { nome: 'Temp', min: 30, max: 45 },
} as const;

const CAMPOS = Object.keys(LIMITES_VITAIS) as (keyof typeof LIMITES_VITAIS)[];

export type LeituraVitais =
  | { valores: Omit<SinaisVitais, 'registadoEm'>; erro: null }
  | { valores: null; erro: string };

const numero = (v: string | number): number => {
  // Em português escreve-se «36,6»; o ponto também serve.
  const texto = String(v).trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(texto) ? Number(texto) : NaN;
};

/** A máxima tem de ser maior do que a mínima: trocadas, é engano a escrever. */
export const tensaoTrocada = (v: { pas: number; pad: number }): boolean => v.pas <= v.pad;
const MSG_TENSAO_TROCADA = 'A PAS tem de ser maior do que a PAD. Confirme se não estão trocadas.';

/** Campos escritos com um valor que não se pode gravar, para os marcar no ecrã. Os vazios não contam. */
export function vitaisErrados(campos: CamposVitais): (keyof typeof LIMITES_VITAIS)[] {
  const errados = CAMPOS.filter((campo) => {
    if (String(campos[campo]).trim() === '') return false;
    const valor = numero(campos[campo]);
    const { min, max } = LIMITES_VITAIS[campo];
    return !(valor >= min && valor <= max) || (campo !== 'temp' && !Number.isInteger(valor));
  });
  const tensao = { pas: numero(campos.pas), pad: numero(campos.pad) };
  if (!errados.includes('pas') && !errados.includes('pad') && tensaoTrocada(tensao)) errados.unshift('pas', 'pad');
  return errados;
}

/** Lê os campos do formulário. Um campo vazio ou impossível nunca é substituído por um valor suposto. */
export function lerVitais(campos: CamposVitais): LeituraVitais {
  const valores = { pas: 0, pad: 0, fc: 0, spo2: 0, temp: 0 };
  const vazios: string[] = [];
  const errados: string[] = [];
  for (const campo of CAMPOS) {
    const { nome, min, max } = LIMITES_VITAIS[campo];
    const valor = numero(campos[campo]);
    if (String(campos[campo]).trim() === '') vazios.push(nome);
    else if (!(valor >= min && valor <= max)) errados.push(`${nome} (${min} a ${max})`);
    // Só a temperatura tem casas decimais na base de dados.
    else if (campo !== 'temp' && !Number.isInteger(valor)) errados.push(`${nome} (sem casas decimais)`);
    else valores[campo] = valor;
  }
  if (vazios.length + errados.length === 0) {
    return tensaoTrocada(valores) ? { valores: null, erro: MSG_TENSAO_TROCADA } : { valores, erro: null };
  }
  const partes = [
    ...(vazios.length > 0 ? [`Falta preencher: ${vazios.join(', ')}.`] : []),
    ...(errados.length > 0 ? [`Valor inválido: ${errados.join(', ')}.`] : []),
  ];
  return { valores: null, erro: partes.join(' ') };
}

/** Ainda não foi escrito nenhum valor. */
export const vitaisPorPreencher = (campos: CamposVitais): boolean =>
  CAMPOS.every((campo) => String(campos[campo]).trim() === '');

/** Hora da medição, com a data quando não é de hoje; nas leituras antigas só há o texto gravado. */
export function quandoMedido(sv: SinaisVitais, agora: Date): string {
  if (!sv.medidoEm) return sv.registadoEm;
  const d = new Date(sv.medidoEm);
  const dia = (x: Date) => x.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Lisbon' });
  const hora = d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
  return dia(d) === dia(agora) ? `hoje às ${hora}` : `${dia(d).slice(0, 5)} às ${hora}`;
}

const AVISO_TARDIA_MS = 24 * 60 * 60_000;

/**
 * A última leitura do doente que chegou depois de já haver uma mais recente (ex.: feita sem rede), nas 24 h
 * seguintes a chegar. Só entra no histórico, por isso tem de ser assinalada à parte.
 */
export function leituraTardiaRecente(
  eventos: EventoClinicoLog[],
  episodioId: string,
  agora: Date,
): { vitais: SinaisVitais; foraDoNormal: boolean } | null {
  let ultima: { chegou: number; evento: EventoClinicoLog } | null = null;
  for (const evento of eventos) {
    if (evento.episodioId !== episodioId || evento.tipo !== 'sinais_vitais') continue;
    const { chegouEm } = evento.payload;
    if (typeof chegouEm !== 'string') continue;
    const chegou = Date.parse(chegouEm);
    if (!(agora.getTime() - chegou < AVISO_TARDIA_MS) || (ultima && ultima.chegou >= chegou)) continue;
    ultima = { chegou, evento };
  }
  if (!ultima) return null;
  const { vitais, classificacao } = ultima.evento.payload;
  return { vitais: vitais as SinaisVitais, foraDoNormal: classificacao !== 'normal' };
}
