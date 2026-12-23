import type { Tx } from '../db/cliente';
import type { ResultadoMetricas } from '../../shared/metricas';
import { calcularFormularios } from './formularios';
import { calcularSeccoes } from './indicadores';
import { hojeLisboa, limitesDoMes } from './periodo';

/**
 * Métricas de um mês. `ateDia` é o último dia contado no mês; num mês futuro (sem dias contados) é «hoje»,
 * o fim do intervalo acumulado que `calcularSeccoes` e `calcularFormularios` usam nesse caso.
 */
export async function calcularMetricas(tx: Tx, ano: number, mes: number, agora: Date): Promise<ResultadoMetricas> {
  const hoje = hojeLisboa(agora);
  const ateDia = limitesDoMes(ano, mes, hoje)?.fim ?? hoje;
  const seccoes = await calcularSeccoes(tx, ano, mes, agora);
  const formularios = await calcularFormularios(tx, ano, mes, agora);
  return { ano, mes, ateDia, extraidoEm: agora.toISOString(), seccoes, formularios };
}
