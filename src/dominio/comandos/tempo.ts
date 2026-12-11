/** Hora local HH:MM (pt-PT) a partir do relógio do contexto — equivalente a `nowHHMM()` do App. */
export function horaHHMM(agora: Date): string {
  return agora.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
}
