import { useEffect, useRef, useState } from 'react';
import { quandoLisboa } from '../../../shared/datas';
import { LABELS_ACONTECIMENTO, TIPOS_ACONTECIMENTO, type Acontecimento, type TipoAcontecimento } from '../../../shared/ficha';
import { ErroApi } from '../../api/cliente';
import { obterAcontecimentos } from '../../api/ficha';
import { CAMPO } from './FormFicha';
import { EdsButton } from '../eds/EdsPrimitives';

interface LinhaDoTempoProps {
  episodioId: string;
  /** Muda quando algo muda no doente: só então se volta a ler. */
  versao: string;
  /** Só o que aconteceu depois deste instante ISO, sem filtro. */
  desde?: string;
  sessaoExpirada: boolean;
  onSessaoExpirada: () => void;
}

/** Deve ser montada com `key={episodioId}`, para não mostrar o que é de outro doente. */
export function LinhaDoTempo({ episodioId, versao, desde, sessaoExpirada, onSessaoExpirada }: LinhaDoTempoProps) {
  const [lista, setLista] = useState<Acontecimento[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [tipo, setTipo] = useState<TipoAcontecimento | ''>('');
  const expirouRef = useRef(onSessaoExpirada);
  expirouRef.current = onSessaoExpirada;

  useEffect(() => {
    if (sessaoExpirada) return;
    let cancelado = false;
    setErro(false);
    obterAcontecimentos(episodioId)
      .then((r) => !cancelado && setLista(r))
      .catch((e: unknown) => {
        if (cancelado) return;
        if (e instanceof ErroApi && e.estado === 401) expirouRef.current();
        else setErro(true);
      });
    return () => {
      cancelado = true;
    };
  }, [episodioId, versao, sessaoExpirada, tentativa]);

  const falha = erro && (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
      <span>{lista ? 'Não foi possível atualizar: pode faltar o mais recente.' : 'Não foi possível carregar o que se passou.'}</span>
      <EdsButton variant="neutral" size="sm" onClick={() => setTentativa((t) => t + 1)}>
        Tentar de novo
      </EdsButton>
    </div>
  );
  if (!lista) return falha || <p className="text-sm text-[var(--eds-text-icon-label)]">A carregar…</p>;

  const visiveis = lista.filter((a) => (desde ? a.em > desde : !tipo || a.tipo === tipo));
  const agora = new Date();
  return (
    <div className="space-y-3">
      {falha}
      {!desde && (
        <select aria-label="Mostrar" className={`${CAMPO} max-w-xs`} value={tipo} onChange={(e) => setTipo(e.target.value as TipoAcontecimento | '')}>
          <option value="">Mostrar tudo ({lista.length})</option>
          {TIPOS_ACONTECIMENTO.map((t) => (
            <option key={t} value={t}>
              {LABELS_ACONTECIMENTO[t]} ({lista.filter((a) => a.tipo === t).length})
            </option>
          ))}
        </select>
      )}
      {visiveis.length === 0 && <p className="text-sm text-[var(--eds-text-icon-label)]">Nada registado.</p>}
      <ol className="divide-y divide-[var(--eds-border-subtle-divider)]">
        {visiveis.map((a, i) => (
          <li key={`${a.em}-${i}`} className="py-3 grid grid-cols-1 sm:grid-cols-[9rem_1fr] gap-x-4 gap-y-0.5">
            <p className="text-xs text-[var(--eds-text-icon-label)] tabular-nums">
              {quandoLisboa(new Date(a.em), agora)}
              {a.aproximada && <span className="block">hora aproximada</span>}
            </p>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--eds-text-icon-default)] break-words">{a.titulo}</p>
              {a.detalhe && <p className="text-sm whitespace-pre-wrap break-words">{a.detalhe}</p>}
              {a.autor && <p className="text-xs text-[var(--eds-text-icon-label)]">{a.autor}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
