import type { calcularMetricasGestao } from '../src/engine/clinicalOps';
import type { calcularMetricasMonitorizacao } from '../src/engine/visitMonitoring';
import type { RegistoRecusa } from '../src/types/uhd';

/** Resposta de `GET /api/gestao`: contas sobre todos os registos da base, não só os que o estado traz. */
export interface ResultadoGestao {
  kpis: ReturnType<typeof calcularMetricasGestao>;
  monitorizacao: ReturnType<typeof calcularMetricasMonitorizacao>;
  /** As mais recentes primeiro. */
  recusasRecentes: RegistoRecusa[];
}
