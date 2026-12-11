/** Hora de Lisboa HH:MM (independente do fuso do servidor) a partir do relógio do contexto. */
export function horaHHMM(agora: Date): string {
  return agora.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
}
