import type { ResultadoMetricas } from '../../shared/metricas';
import { ErroApi, ESTADOS_GATEWAY, pedido } from './cliente';
import { nomeFicheiroDeContentDisposition } from '../dominio/metricasUi';

export function obterMetricas(ano: number, mes: number): Promise<ResultadoMetricas> {
  return pedido<ResultadoMetricas>('GET', `/metricas?ano=${ano}&mes=${mes}`);
}

/** Descarrega o Excel do mês com o nome do `Content-Disposition`. */
export async function descarregarExcelMetricas(ano: number, mes: number): Promise<void> {
  let resposta: Response;
  try {
    resposta = await fetch(`/api/metricas.xlsx?ano=${ano}&mes=${mes}`, { credentials: 'same-origin' });
  } catch {
    throw new ErroApi(0, 'rede', 'Sem ligação ao servidor.');
  }
  if (!resposta.ok) {
    if (ESTADOS_GATEWAY.has(resposta.status)) throw new ErroApi(resposta.status, 'rede', 'Servidor indisponível.');
    let codigo = 'erro_http';
    try {
      const json = (await resposta.json()) as { erro?: unknown };
      if (typeof json.erro === 'string') codigo = json.erro;
    } catch {
      /* sem JSON */
    }
    throw new ErroApi(resposta.status, codigo);
  }
  const blob = await resposta.blob();
  const nome = nomeFicheiroDeContentDisposition(
    resposta.headers.get('Content-Disposition'),
    `metricas_${ano}-${String(mes).padStart(2, '0')}.xlsx`,
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
