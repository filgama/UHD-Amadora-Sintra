import type { SinaisVitais } from '../types/uhd';
import { calcularNews2, NIVEIS_NEWS2, NOMES_NEWS2 } from '../engine/news2';

/** Só mostra a pontuação. Os alertas da aplicação continuam a ser os dos limites dos sinais vitais. */
export function News2({ sinais, idade }: { sinais: SinaisVitais; idade: number }) {
  const r = calcularNews2(sinais, idade);
  if (r.estado === 'nao_aplicavel') return <p className="text-xs">NEWS2: {r.motivo}.</p>;
  if (r.estado === 'incompleto') {
    return <p className="text-xs text-[var(--eds-text-icon-label)]">NEWS2 incompleto: falta {r.faltam.join(', ')}.</p>;
  }
  const contam = r.parcelas.filter((p) => p.pontos > 0);
  return (
    <div className="text-xs space-y-0.5">
      <p className="text-sm">
        <strong className="tabular-nums">NEWS2 {r.total}</strong> · {NIVEIS_NEWS2[r.nivel]}
      </p>
      {contam.length > 0 && <p>{contam.map((p) => `${NOMES_NEWS2[p.parametro]} ${p.pontos}`).join(', ')}</p>}
      <p className="text-[var(--eds-text-icon-label)]">
        {sinais.escalaSpo2 === 2 && 'Escala de oxigénio 88 a 92%. '}
        Em avaliação: não cria alertas. Não usar em grávidas.
      </p>
    </div>
  );
}
