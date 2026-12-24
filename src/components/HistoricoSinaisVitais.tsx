import { useEffect, useRef, useState } from 'react';
import type { RegistoSinais } from '../../shared/sinaisVitais';
import { ErroApi } from '../api/cliente';
import { obterSinaisVitais } from '../api/sinaisVitais';
import { calcularNews2 } from '../engine/news2';
import { foraDoNormal, type CampoSinal } from '../dominio/altaUi';
import { EdsButton } from './eds/EdsPrimitives';

interface HistoricoSinaisVitaisProps {
  episodioId: string;
  idade: number;
  /** Muda quando há uma leitura nova no episódio: só então se volta a ler o histórico. */
  versaoSinais: string;
  /** Um 401 segue o fluxo de sessão expirada da aplicação. */
  onSessaoExpirada: () => void;
  /** Muda para falso quando a sessão é reautenticada: recarrega os dados. */
  sessaoExpirada: boolean;
}

const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' });

function Valor({ campo, valor, texto = String(valor) }: { campo: CampoSinal; valor?: number; texto?: string }) {
  if (valor === undefined) return <span className="text-[var(--eds-text-icon-hint)]">—</span>;
  if (!foraDoNormal(campo, valor)) return <span>{texto}</span>;
  return (
    <span className="font-bold text-[var(--eds-text-icon-red)]">
      {texto}
      <span aria-hidden="true">*</span>
      <span className="sr-only"> (fora do normal)</span>
    </span>
  );
}

const textoNews2 = (r: RegistoSinais, idade: number) => {
  const n = calcularNews2(r, idade);
  return n.estado === 'completo' ? n.total : n.estado === 'incompleto' ? 'incompleto' : '—';
};

/** Deve ser montado com `key={episodioId}`, para não mostrar leituras de outro doente. */
export function HistoricoSinaisVitais({
  episodioId,
  idade,
  versaoSinais,
  onSessaoExpirada,
  sessaoExpirada,
}: HistoricoSinaisVitaisProps) {
  const [registos, setRegistos] = useState<RegistoSinais[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  // Em ref: a função muda a cada renderização do pai (polling) e não deve provocar nova leitura.
  const onSessaoExpiradaRef = useRef(onSessaoExpirada);
  onSessaoExpiradaRef.current = onSessaoExpirada;

  useEffect(() => {
    if (sessaoExpirada) return;
    let cancelado = false;
    setErro(false);
    obterSinaisVitais(episodioId)
      .then((r) => {
        if (!cancelado) setRegistos(r);
      })
      .catch((e: unknown) => {
        if (cancelado) return;
        if (e instanceof ErroApi && e.estado === 401) onSessaoExpiradaRef.current();
        else setErro(true);
      });
    return () => {
      cancelado = true;
    };
  }, [episodioId, versaoSinais, sessaoExpirada, tentativa]);

  if (erro) {
    return (
      <div role="alert" className="py-8 flex flex-col items-center gap-3 text-sm text-[var(--eds-text-icon-default)]">
        <span>Não foi possível carregar os sinais vitais.</span>
        <EdsButton variant="neutral" size="sm" onClick={() => setTentativa((t) => t + 1)}>
          Tentar de novo
        </EdsButton>
      </div>
    );
  }
  if (!registos) {
    return (
      <p role="status" className="py-8 text-center text-sm text-[var(--eds-text-icon-label)]">
        A carregar…
      </p>
    );
  }
  if (registos.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-[var(--eds-text-icon-label)]">
        Ainda sem sinais vitais registados neste episódio.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="eds-table font-mono-tabular whitespace-nowrap">
          <caption className="sr-only">Histórico de sinais vitais, do mais recente para o mais antigo</caption>
          <thead>
            <tr>
              <th>Data / hora</th>
              <th>PA (mmHg)</th>
              <th>FC (bpm)</th>
              <th>SpO₂ (%)</th>
              <th>T (°C)</th>
              <th>Lactato (mmol/L)</th>
              <th>PCR (mg/dL)</th>
              <th>Resp./min</th>
              <th>NEWS2</th>
            </tr>
          </thead>
          <tbody>
            {[...registos].reverse().map((r, i) => (
              <tr key={`${r.registadoEm}-${i}`}>
                <td>{quando(r.registadoEm)}</td>
                <td>
                  <Valor campo="pas" valor={r.pas} />/<Valor campo="pad" valor={r.pad} />
                </td>
                <td>
                  <Valor campo="fc" valor={r.fc} />
                </td>
                <td>
                  <Valor campo="spo2" valor={r.spo2} />
                </td>
                <td>
                  <Valor campo="temp" valor={r.temp} texto={r.temp.toFixed(1)} />
                </td>
                <td>
                  <Valor campo="lactato" valor={r.lactato} />
                </td>
                <td>
                  <Valor campo="pcr" valor={r.pcr} />
                </td>
                <td>{r.fr ?? '—'}</td>
                <td>{textoNews2(r, idade)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[var(--eds-text-icon-label)]">* Valor fora do normal.</p>
    </div>
  );
}
