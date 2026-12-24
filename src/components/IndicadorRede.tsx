import { useState } from 'react';
import { CloudOff, CloudUpload, Phone, Wifi } from 'lucide-react';
import { alertasPorEnviar, descreverRecusado } from '../api/aplicacaoLocal';
import type { PedidoFila } from '../api/filaOffline';
import type { EpisodioUHD } from '../types/uhd';
import { EdsButton } from './eds/EdsPrimitives';
import { contar } from '../../shared/texto';

/** Um alerta clínico que ainda não chegou ao hospital: a equipa tem de ligar, ninguém mais o está a ver. */
export function AlertaPorEnviar({ quantos, telefone }: { quantos: number; telefone: string }) {
  if (quantos === 0) return null;
  return (
    <div role="alert" className="p-4 rounded-[var(--eds-shape-small)] bg-[#a80000] text-white space-y-2">
      <p className="text-sm font-bold">
        {quantos === 1 ? 'Um alerta clínico ainda não chegou' : `${quantos} alertas clínicos ainda não chegaram`} ao
        hospital
      </p>
      <p className="text-sm">Ligue já para a Coordenação. Numa emergência, 112.</p>
      {telefone ? (
        <a
          href={`tel:${telefone.replace(/\s/g, '')}`}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-[var(--eds-shape-small)] bg-white text-[#a80000] font-bold"
        >
          <Phone className="w-4 h-4" aria-hidden="true" />
          {telefone}
        </a>
      ) : (
        <p className="text-sm">O telefone da Coordenação ainda não está definido na aplicação.</p>
      )}
    </div>
  );
}

interface IndicadorRedeProps {
  semRede: boolean;
  pedidos: PedidoFila[];
  episodios: EpisodioUHD[];
  cifrado: boolean;
  ilegiveis: number;
  cofreIndisponivel: boolean;
  onEnviar: () => void;
}

export function IndicadorRede({ semRede, pedidos, episodios, cifrado, ilegiveis, cofreIndisponivel, onEnviar }: IndicadorRedeProps) {
  const [aberto, setAberto] = useState(false);
  const n = pedidos.length;
  const alertas = new Set(alertasPorEnviar(pedidos).map((p) => p.idComando));
  const rotulo = [semRede ? 'Sem rede' : n > 0 ? '' : 'Com rede', n > 0 ? `${n} por enviar` : ''].filter(Boolean).join(' · ');
  const problema = semRede || n > 0 || ilegiveis > 0 || cofreIndisponivel;
  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={aberto}
        aria-label={`Ligação: ${rotulo}`}
        onClick={() => setAberto((v) => !v)}
        className={`min-h-[32px] max-lg:min-h-[44px] px-2 inline-flex items-center gap-1.5 rounded-[var(--eds-shape-small)] text-xs font-semibold cursor-pointer hover:bg-[var(--eds-state-hovered-alt-neutral)] ${
          problema ? 'text-[var(--eds-text-icon-orange)]' : 'text-[var(--eds-text-icon-label)]'
        }`}
      >
        {semRede ? <CloudOff className="w-4 h-4 max-[360px]:hidden" aria-hidden="true" /> : <Wifi className="w-4 h-4" aria-hidden="true" />}
        <span className={problema ? 'flex flex-col sm:flex-row sm:gap-1 max-sm:text-xs leading-tight text-left whitespace-nowrap' : 'sr-only'}>
          {semRede && <span>Sem rede</span>}
          {semRede && n > 0 && <span className="max-sm:hidden">·</span>}
          {n > 0 && <span>{n} por enviar</span>}
          {!semRede && n === 0 && 'Com rede'}
        </span>
      </button>
      {aberto && (
        <div
          role="dialog"
          aria-label="Registos por enviar"
          className="fixed sm:absolute top-12 sm:top-10 inset-x-2 sm:inset-x-auto sm:right-0 sm:w-96 z-50 max-h-[70vh] overflow-y-auto p-4 space-y-3 text-left bg-[var(--eds-background-modal-window)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-small)] shadow-[var(--eds-level-04)]"
        >
          <p className="text-sm font-bold text-[var(--eds-text-icon-default)]">{rotulo}</p>
          {n === 0 && <p className="text-xs">Tudo o que fez neste dispositivo já está no servidor.</p>}
          <ul className="space-y-2">
            {pedidos.map((p) => {
              const d = descreverRecusado({ ...p, estado: 0, codigo: '' }, episodios);
              return (
                <li key={p.idComando} className="text-xs text-[var(--eds-text-icon-default)]">
                  <strong className={alertas.has(p.idComando) ? 'text-[var(--eds-text-icon-red)]' : ''}>
                    {d.acao}
                    {alertas.has(p.idComando) && ' (alerta clínico)'}
                  </strong>{' '}
                  · {d.registadoEm}
                  <br />
                  {d.doente}
                </li>
              );
            })}
          </ul>
          {(ilegiveis > 0 || cofreIndisponivel) && (
            <p role="alert" className="text-xs font-semibold text-[var(--eds-text-icon-red)]">
              {ilegiveis > 0 ? `Há ${contar(ilegiveis, 'registo guardado', 'registos guardados')}` : 'Pode haver registos guardados'} neste dispositivo que
              não se conseguiram abrir. Não os apague: feche e volte a abrir a aplicação ou fale com a Informática.
            </p>
          )}
          {!cifrado && n > 0 && (
            <p className="text-xs text-[var(--eds-text-icon-label)]">
              Estes registos estão guardados sem cifra, porque a página não está em ligação segura (HTTPS).
            </p>
          )}
          <div className="flex gap-2">
            {n > 0 && (
              <EdsButton variant="primary" size="sm" disabled={semRede} onClick={onEnviar}>
                <CloudUpload className="w-4 h-4" aria-hidden="true" />
                Enviar agora
              </EdsButton>
            )}
            <EdsButton variant="neutral" size="sm" onClick={() => setAberto(false)}>
              Fechar
            </EdsButton>
          </div>
        </div>
      )}
    </div>
  );
}
