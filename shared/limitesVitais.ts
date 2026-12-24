/**
 * Valores que a aplicação aceita gravar, iguais no formulário, no comando e na base de dados. São os limites
 * do que se consegue medir, não do que é normal: servem para apanhar enganos a escrever e nunca podem recusar
 * um valor grave verdadeiro. Os limites de alarme estão em `classificarSinaisVitais`.
 */
export const LIMITES_VITAIS = {
  pas: { nome: 'PAS', min: 30, max: 300, inteiro: true },
  pad: { nome: 'PAD', min: 10, max: 250, inteiro: true },
  fc: { nome: 'FC', min: 20, max: 300, inteiro: true },
  spo2: { nome: 'SpO2', min: 1, max: 100, inteiro: true },
  temp: { nome: 'Temp', min: 25, max: 45, inteiro: false },
} as const;

export type CampoVital = keyof typeof LIMITES_VITAIS;
