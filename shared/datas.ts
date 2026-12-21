const FORMATO_LISBOA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Lisbon',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Data civil (YYYY-MM-DD) de `agora` em Europe/Lisbon. */
export function dataLisboa(agora: Date): string {
  return FORMATO_LISBOA.format(agora);
}

const emDias = (data: string) => {
  const [a, m, d] = data.split('-').map(Number);
  return Date.UTC(a, m - 1, d) / 86_400_000;
};

/** Dias de `de` até `para` (ambos YYYY-MM-DD); positivo se `para` é posterior. */
export function diasEntre(de: string, para: string): number {
  return emDias(para) - emDias(de);
}

export function somarDias(data: string, dias: number): string {
  return new Date((emDias(data) + dias) * 86_400_000).toISOString().slice(0, 10);
}
