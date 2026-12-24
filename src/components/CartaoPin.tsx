import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { motivoPinRecusado } from '../../shared/pin';
import { sessaoDispositivo } from '../api/sessaoDispositivo';
import { ErroApi } from '../api/cliente';
import { EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

interface CartaoPinProps {
  utilizadorId: string;
  temPin: boolean;
  onDefinido: () => void;
}

const SEM_REDE = 'Sem ligação ao servidor. Tente quando houver rede.';

function CampoPin({ id, rotulo, valor, onChange }: { id: string; rotulo: string; valor: string; onChange: (v: string) => void }) {
  return (
    <label htmlFor={id} className="block space-y-1 text-sm font-semibold text-[var(--eds-text-icon-label)]">
      <span className="block">{rotulo}</span>
      <input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        value={valor}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        className="eds-input w-full sm:w-44 h-11 px-3.5 font-mono-tabular tracking-[0.3em]"
      />
    </label>
  );
}

/** Pedido discreto, no Modo Terreno, para escolher (ou confirmar) o PIN que desbloqueia o ecrã sem rede. */
export function CartaoPin({ utilizadorId, temPin, onDefinido }: CartaoPinProps) {
  const [aberto, setAberto] = useState(false);
  const [pin, setPin] = useState('');
  const [repetido, setRepetido] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  const [, setVersao] = useState(0);
  const pronto = temPin && sessaoDispositivo.podeDesbloquearSemRede(utilizadorId);
  const confirmar = temPin && !pronto && !aberto;

  const fechar = () => {
    setAberto(false);
    setPin('');
    setRepetido('');
    setErro(null);
  };

  const submeter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aEnviar) return;
    if (!confirmar) {
      const motivo = motivoPinRecusado(pin) ?? (pin === repetido ? null : 'Os dois PIN não são iguais.');
      if (motivo) {
        setErro(motivo);
        return;
      }
    }
    setAEnviar(true);
    setErro(null);
    try {
      if (confirmar) {
        const r = await sessaoDispositivo.desbloquearComPin(utilizadorId, pin);
        if (r.ok === false) {
          setErro(
            r.motivo === 'errado'
              ? `PIN incorreto. Tentativas restantes: ${r.tentativasRestantes}.`
              : r.motivo === 'esgotado'
                ? 'Demasiadas tentativas. Escolha um PIN novo em «Alterar PIN».'
                : r.motivo === 'sem_rede'
                  ? SEM_REDE
                  : 'Não foi possível confirmar o PIN.',
          );
          setPin('');
          return;
        }
        if (r.semRede) setErro(SEM_REDE);
      } else {
        await sessaoDispositivo.definirPin(utilizadorId, pin);
        onDefinido();
      }
      fechar();
      setVersao((v) => v + 1);
    } catch (falha) {
      setErro(
        falha instanceof ErroApi && falha.codigo !== 'rede' && falha.mensagem
          ? falha.mensagem
          : falha instanceof ErroApi && falha.codigo === 'rede'
            ? SEM_REDE
            : 'Não foi possível guardar o PIN.',
      );
    } finally {
      setAEnviar(false);
    }
  };

  return (
    <section
      aria-label="PIN de desbloqueio"
      className="mb-4 p-3 bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-medium)] space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--eds-text-icon-label)] leading-4 min-w-0 flex-1 basis-56">
          {pronto
            ? 'PIN definido: se o ecrã bloquear sem rede, desbloqueia com ele (sem recarregar a página).'
            : temPin
              ? 'Confirme o seu PIN para poder desbloquear o ecrã sem rede.'
              : 'Sem PIN, um ecrã bloqueado só abre com a palavra-passe e com rede.'}
        </p>
        {!aberto && (
          <EdsButton variant="ghost" size="sm" onClick={() => { setPin(''); setErro(null); setAberto(true); }}>
            <KeyRound className="w-3.5 h-3.5" />
            {temPin ? 'Alterar PIN' : 'Definir PIN'}
          </EdsButton>
        )}
      </div>
      {(aberto || confirmar) && (
        <form onSubmit={(e) => void submeter(e)} className="flex flex-col sm:flex-row sm:items-end gap-2" noValidate>
          <CampoPin id="pin-novo" rotulo={confirmar ? 'O seu PIN' : 'Novo PIN (4 a 6 dígitos)'} valor={pin} onChange={setPin} />
          {!confirmar && <CampoPin id="pin-repetido" rotulo="Repita o PIN" valor={repetido} onChange={setRepetido} />}
          <EdsButton type="submit" variant="neutral" size="touch" disabled={aEnviar || pin.length < 4}>
            {confirmar ? 'Confirmar' : 'Guardar PIN'}
          </EdsButton>
          {aberto && (
            <EdsButton type="button" variant="ghost" size="touch" onClick={fechar}>
              Cancelar
            </EdsButton>
          )}
        </form>
      )}
      {erro && <EdsSystemNotification severity="error">{erro}</EdsSystemNotification>}
    </section>
  );
}
