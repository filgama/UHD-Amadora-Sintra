/** Regras do PIN de desbloqueio, iguais no browser e no servidor. */

/** Tentativas falhadas seguidas a partir das quais só a palavra-passe desbloqueia. */
export const MAX_TENTATIVAS_PIN = 5;

/** O PIN que era igual para todos no piloto: já não é aceite. */
const PIN_ANTIGO_PILOTO = '2026';

/** Cada dígito é o anterior mais (ou menos) um: 1234, 4321, 7890… */
function eSequencia(pin: string): boolean {
  return [1, 9].some((passo) => [...pin].every((d, i) => i === 0 || (Number(pin[i - 1]) + passo) % 10 === Number(d)));
}

/** Porque é que o PIN não pode ser escolhido, ou `null` se pode. A mensagem nunca repete o PIN. */
export function motivoPinRecusado(pin: string): string | null {
  if (!/^\d{4,6}$/.test(pin)) return 'O PIN tem de ter 4 a 6 dígitos.';
  if (/^(\d)\1+$/.test(pin)) return 'Escolha um PIN com dígitos diferentes.';
  if (eSequencia(pin)) return 'Não use uma sequência de dígitos.';
  if (pin === PIN_ANTIGO_PILOTO) return 'Esse PIN é conhecido. Escolha outro.';
  return null;
}
