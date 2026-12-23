import { cabecalhoNota } from '../dominio/notas';
import type { NotaEvolucao } from '../types/uhd';

export function ListaNotas({ notas }: { notas: NotaEvolucao[] }) {
  if (notas.length === 0) {
    return <p className="py-8 text-center text-sm text-[var(--eds-text-icon-label)]">Ainda sem notas neste episódio.</p>;
  }
  return (
    <ol className="divide-y divide-[var(--eds-border-subtle-divider)]">
      {notas.map((nota, i) => (
        <li key={i} className="py-3 first:pt-0 last:pb-0 space-y-1">
          <p className="text-xs font-semibold text-[var(--eds-text-icon-label)]">{cabecalhoNota(nota)}</p>
          <p className="text-sm text-[var(--eds-text-icon-default)] whitespace-pre-wrap break-words">{nota.texto}</p>
        </li>
      ))}
    </ol>
  );
}
