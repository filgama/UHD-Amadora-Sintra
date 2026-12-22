/** Hora de Lisboa HH:MM (independente do fuso do servidor) a partir do relógio do contexto. */
export function horaHHMM(agora: Date): string {
  return agora.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
}

/** `dd/mm, HH:MM` de Lisboa: os textos gravados levam a data («Hoje» deixava de ser verdade no dia seguinte). */
export function dataHoraLisboa(agora: Date): string {
  return agora.toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Lisbon',
  });
}
