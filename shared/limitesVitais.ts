/**
 * Limites para registar sinais vitais. Não dizem o que é normal: os de alarme estão em `classificarSinaisVitais`.
 * - `min`/`max`: os indicados pela equipa. Fora deles pode ser engano a escrever, por isso quem mediu tem de
 *   confirmar; confirmado, grava-se e dá alerta.
 * - `minAbs`/`maxAbs`: o que se consegue medir, igual aos CHECK da base de dados. Fora deles não se grava.
 */
export const LIMITES_VITAIS = {
  pas: { nome: 'PAS', min: 30, max: 220, minAbs: 30, maxAbs: 300, inteiro: true },
  pad: { nome: 'PAD', min: 30, max: 250, minAbs: 10, maxAbs: 250, inteiro: true },
  fc: { nome: 'FC', min: 30, max: 200, minAbs: 20, maxAbs: 300, inteiro: true },
  spo2: { nome: 'SpO2', min: 1, max: 100, minAbs: 1, maxAbs: 100, inteiro: true },
  temp: { nome: 'Temp', min: 30, max: 42, minAbs: 25, maxAbs: 45, inteiro: false },
} as const;

export type CampoVital = keyof typeof LIMITES_VITAIS;
export const CAMPOS_VITAIS = Object.keys(LIMITES_VITAIS) as CampoVital[];

/** Valores a confirmar por quem mediu, prontos a mostrar (ex.: «FC 230, habitual de 30 a 200»). */
export function vitaisAConfirmar(valores: Record<CampoVital, number>): string[] {
  return CAMPOS_VITAIS.filter((c) => valores[c] < LIMITES_VITAIS[c].min || valores[c] > LIMITES_VITAIS[c].max).map(
    (c) => `${LIMITES_VITAIS[c].nome} ${valores[c]}, habitual de ${LIMITES_VITAIS[c].min} a ${LIMITES_VITAIS[c].max}`,
  );
}

/** Frequência respiratória que se consegue contar num doente vivo; não são limites de alerta. */
export const FR_MIN = 1;
export const FR_MAX = 80;
