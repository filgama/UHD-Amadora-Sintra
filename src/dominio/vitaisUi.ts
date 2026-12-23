import type { SinaisVitais } from '../types/uhd';

export type CamposVitais = Record<'pas' | 'pad' | 'fc' | 'spo2' | 'temp', string | number>;

/** Limites aceites pelo servidor (comando `registarSinaisVitais`), sem o zero. */
const CAMPOS = [
  { campo: 'pas', nome: 'PAS', min: 1, max: 300 },
  { campo: 'pad', nome: 'PAD', min: 1, max: 300 },
  { campo: 'fc', nome: 'FC', min: 1, max: 300 },
  { campo: 'spo2', nome: 'SpO2', min: 1, max: 100 },
  { campo: 'temp', nome: 'Temp', min: 25, max: 45 },
] as const;

export type LeituraVitais =
  | { valores: Omit<SinaisVitais, 'registadoEm'>; erro: null }
  | { valores: null; erro: string };

/** Lê os campos do formulário. Um campo vazio ou impossível nunca é substituído por um valor suposto. */
export function lerVitais(campos: CamposVitais): LeituraVitais {
  const valores = { pas: 0, pad: 0, fc: 0, spo2: 0, temp: 0 };
  const errados: string[] = [];
  for (const { campo, nome, min, max } of CAMPOS) {
    const texto = String(campos[campo]).trim();
    const valor = Number(texto);
    if (texto === '' || !Number.isFinite(valor) || valor < min || valor > max) errados.push(nome);
    else valores[campo] = valor;
  }
  return errados.length > 0
    ? { valores: null, erro: `Preencha com um valor válido: ${errados.join(', ')}.` }
    : { valores, erro: null };
}
