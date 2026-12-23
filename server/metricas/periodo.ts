import { dataLisboa } from '../estado/datas';

/** Dia civil de Lisboa (YYYY-MM-DD) de `agora`. */
export function hojeLisboa(agora: Date): string {
  return dataLisboa(agora);
}

const dois = (n: number) => String(n).padStart(2, '0');

/**
 * Primeiro e último dia contados de um mês. O mês em curso é cortado em `hoje`; um mês futuro devolve `null`.
 * `hoje` é YYYY-MM-DD (Lisboa).
 */
export function limitesDoMes(ano: number, mes: number, hoje: string): { inicio: string; fim: string } | null {
  const inicio = `${ano}-${dois(mes)}-01`;
  if (inicio > hoje) return null;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const fim = `${ano}-${dois(mes)}-${dois(ultimo)}`;
  return { inicio, fim: fim > hoje ? hoje : fim };
}
