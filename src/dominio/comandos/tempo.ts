/** Hora de Lisboa HH:MM (independente do fuso do servidor) a partir do relógio do contexto. */
export function horaHHMM(agora: Date): string {
  return agora.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
}

/** Data de Lisboa YYYY-MM-DD a partir de um instante. */
export function dataISOLisboa(agora: Date): string {
  return agora.toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });
}
