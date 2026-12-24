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

const FORMATO_HORA_LISBOA = new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'Europe/Lisbon',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Hora (HH:MM) de `agora` em Europe/Lisbon. */
export function horaLisboa(agora: Date): string {
  return FORMATO_HORA_LISBOA.format(agora);
}

/** «hoje às 15:30», «ontem às 15:30» ou «12/12 às 15:30», em hora de Lisboa. */
export function quandoLisboa(instante: Date, agora: Date): string {
  const dia = dataLisboa(instante);
  const dif = diasEntre(dia, dataLisboa(agora));
  const rotulo = dif === 0 ? 'hoje' : dif === 1 ? 'ontem' : dia.split('-').reverse().slice(0, 2).join('/');
  return `${rotulo} às ${horaLisboa(instante)}`;
}

/** Instante de `hora` (HH:MM, hora de Lisboa) no dia de Lisboa de `dia`. */
export function dataHoraDeLisboa(dia: Date, hora: string): Date {
  const suposta = new Date(`${dataLisboa(dia)}T${hora}:00Z`);
  const vista = new Date(`${dataLisboa(suposta)}T${horaLisboa(suposta)}:00Z`);
  return new Date(suposta.getTime() - (vista.getTime() - suposta.getTime()));
}
