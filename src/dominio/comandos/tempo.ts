import { dataLisboa } from '../../../shared/datas';

/** `DD/MM HH:MM` em Lisboa: o texto fica gravado, por isso leva sempre o dia (nunca «Hoje»). */
export function diaHora(d: Date): string {
  const [, mes, dia] = dataLisboa(d).split('-');
  return `${dia}/${mes} ${horaHHMM(d)}`;
}

/** Hora de Lisboa HH:MM (independente do fuso do servidor) a partir do relógio do contexto. */
export function horaHHMM(agora: Date): string {
  return agora.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
}
