/**
 * Valores que a equipa pode registar, iguais no formulário e no comando. Servem para apanhar enganos a escrever,
 * não para dizer o que é normal: os limites de alarme estão em `classificarSinaisVitais`. A base de dados aceita
 * mais do que isto (`server/db/esquema/sinaisVitais.ts`); nunca pode aceitar menos.
 */
export const LIMITES_VITAIS = {
  pas: { nome: 'PAS', min: 30, max: 220, inteiro: true },
  pad: { nome: 'PAD', min: 30, max: 250, inteiro: true },
  fc: { nome: 'FC', min: 30, max: 200, inteiro: true },
  spo2: { nome: 'SpO2', min: 1, max: 100, inteiro: true },
  temp: { nome: 'Temp', min: 30, max: 42, inteiro: false },
} as const;

export type CampoVital = keyof typeof LIMITES_VITAIS;
