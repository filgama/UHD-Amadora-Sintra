import { useEffect, useState } from 'react';
import {
  Clock,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import type {
  EstadoBloqueioSessao,
  MotivoBloqueioSessao,
  PerfilUtilizador,
  PoliticaTimeoutResolvida,
  SessaoAD,
} from '../types/uhd';
import { formatarContagemRegressiva } from '../engine/sessionTimeout';
import { descreverErroAutenticacao, iniciarSessao } from '../api/cliente';
import { sessaoDispositivo } from '../api/sessaoDispositivo';
import { EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

interface SessionTimeoutOverlayProps {
  estado: EstadoBloqueioSessao;
  /** O servidor recusou um pedido (401): desbloqueio só por reautenticação AD, nunca pelo PIN local. */
  sessaoExpirada?: boolean;
  segundosRestantes: number;
  motivoBloqueio: MotivoBloqueioSessao;
  politicaAtiva: PoliticaTimeoutResolvida;
  perfilAtivo: PerfilUtilizador;
  /** Há um PIN escolhido para esta sessão (e se já esgotou as tentativas). */
  temPin: boolean;
  pinEsgotado: boolean;
  /** Ecrã aberto já bloqueado (página recarregada): não há formulários em curso por baixo. */
  aposRecarregar?: boolean;
  modoAviao: boolean;
  onContinuarSessao: () => void;
  onBloquearAgora: () => void;
  /** `sessao` vem do servidor quando o desbloqueio foi por reautenticação AD. */
  onDesbloqueado: (metodo: 'pin_terreno' | SessaoAD['metodoAuth'], sessao?: SessaoAD) => void;
  /** O servidor já não tem a sessão: só a palavra-passe. */
  onSessaoExpirada: () => void;
  onTerminarSessao: () => void;
}

export function SessionTimeoutOverlay({
  estado,
  sessaoExpirada = false,
  segundosRestantes,
  motivoBloqueio,
  politicaAtiva,
  perfilAtivo,
  temPin,
  pinEsgotado,
  aposRecarregar = false,
  modoAviao,
  onContinuarSessao,
  onBloquearAgora,
  onDesbloqueado,
  onSessaoExpirada,
  onTerminarSessao,
}: SessionTimeoutOverlayProps) {
  const [pinInput, setPinInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [aAutenticar, setAAutenticar] = useState(false);
  const [preferePalavraPasse, setPreferePalavraPasse] = useState(false);
  const [tentativasEsgotadas, setTentativasEsgotadas] = useState(false);

  useEffect(() => {
    if (estado !== 'bloqueada') {
      setPinInput('');
      setPasswordInput('');
      setErro(null);
      setPreferePalavraPasse(false);
      setTentativasEsgotadas(false);
    }
  }, [estado]);

  if (estado === 'ativa') {
    return null;
  }

  const modoTerreno = politicaAtiva.metodoDesbloqueio === 'pin_terreno';
  const esgotado = pinEsgotado || tentativasEsgotadas || sessaoDispositivo.pinEsgotado();
  const podeUsarPin = !sessaoExpirada && temPin && !esgotado;
  const usarPin = podeUsarPin && !preferePalavraPasse;

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aAutenticar) return;
    if (!/^\d{4,6}$/.test(pinInput)) {
      setErro('Introduza o seu PIN (4 a 6 dígitos).');
      return;
    }
    setAAutenticar(true);
    setErro(null);
    try {
      const r = await sessaoDispositivo.desbloquearComPin(perfilAtivo.id, pinInput);
      setPinInput('');
      if (r.ok === true) {
        onDesbloqueado('pin_terreno');
      } else if (r.motivo === 'errado') {
        setErro(`PIN incorreto. Tentativas restantes: ${r.tentativasRestantes}.`);
      } else if (r.motivo === 'esgotado') {
        setTentativasEsgotadas(true);
      } else if (r.motivo === 'expirada') {
        onSessaoExpirada();
      } else if (r.motivo === 'sem_rede') {
        setErro('Sem ligação ao servidor. Este dispositivo não consegue verificar o PIN sem rede: aguarde pela ligação. Nada se perde.');
      } else {
        setErro('Não foi possível verificar o PIN. Use a palavra-passe.');
      }
    } catch {
      setErro('Não foi possível verificar o PIN. Use a palavra-passe.');
    } finally {
      setAAutenticar(false);
    }
  };

  /** Reautenticação no servidor (nova sessão) com a conta do utilizador bloqueado. */
  const reautenticar = async (
    metodo: SessaoAD['metodoAuth'],
    autenticar: () => Promise<SessaoAD>
  ) => {
    if (aAutenticar) return;
    setAAutenticar(true);
    setErro(null);
    try {
      const sessao = await sessaoDispositivo.entrar(autenticar);
      if (sessao.perfil.id !== perfilAtivo.id) {
        setErro('Esta sessão pertence a outro profissional. Use "Terminar Sessão".');
        return;
      }
      setPasswordInput('');
      onDesbloqueado(metodo, sessao);
    } catch (falha) {
      setErro(descreverErroAutenticacao(falha));
    } finally {
      setAAutenticar(false);
    }
  };

  const handleSubmitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput.trim()) {
      setErro('Introduza a palavra-passe institucional.');
      return;
    }
    void reautenticar('AD_CREDENCIAL_DOMINIO', () => iniciarSessao(perfilAtivo.upn, passwordInput));
  };

  if (estado === 'aviso') {
    return (
      <div
        className="fixed inset-0 z-50 bg-[var(--eds-overlay-screen)] flex items-center justify-center p-4"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="timeout-warning-title"
        aria-describedby="timeout-warning-desc"
      >
        <div className="w-full max-w-md bg-[var(--eds-background-modal-window)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-large)] shadow-[var(--eds-level-04)] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--eds-text-icon-orange)]">
                <Clock className="w-4 h-4" />
                Sessão inativa
              </div>
              <h2
                id="timeout-warning-title"
                className="eds-h3 font-bold text-[var(--eds-text-icon-default)]"
              >
                O ecrã será bloqueado em breve
              </h2>
            </div>
            <div
              className="font-mono-tabular text-2xl font-bold text-[var(--eds-text-icon-orange)] shrink-0 pt-0.5"
              aria-live="polite"
            >
              {formatarContagemRegressiva(segundosRestantes)}
            </div>
          </div>

          <p id="timeout-warning-desc" className="text-sm text-[var(--eds-text-icon-default)] leading-5">
            {podeUsarPin
              ? 'O ecrã será bloqueado para proteger os dados clínicos. Poderá retomar com o PIN sem perder os registos em curso.'
              : 'O ecrã será bloqueado por inatividade. Os formulários abertos ficam guardados até retomar a sessão.'}
          </p>

          <div className="text-xs text-[var(--eds-text-icon-label)] border-t border-[var(--eds-border-subtle-divider)] pt-3 flex items-center justify-between gap-2">
            <span className="truncate font-semibold text-[var(--eds-text-icon-default)]">
              {perfilAtivo.nome}
            </span>
            <span className="truncate">{perfilAtivo.cargo}</span>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-1">
            <EdsButton variant="neutral" size="touch" onClick={onBloquearAgora}>
              <Lock className="w-4 h-4" />
              Bloquear Agora
            </EdsButton>
            <EdsButton variant="primary" size="touch" onClick={onContinuarSessao}>
              <ShieldCheck className="w-4 h-4" />
              Continuar Sessão
            </EdsButton>
          </div>
        </div>
      </div>
    );
  }

  const motivoTexto = sessaoExpirada
    ? 'A sessão expirou no servidor. Introduza a palavra-passe para continuar; o registo em curso é enviado a seguir.'
    : aposRecarregar
      ? 'O ecrã está bloqueado. Desbloqueie para ver os dados.'
      : motivoBloqueio === 'bloqueio_manual'
      ? 'Ecrã bloqueado manualmente.'
      : `Bloqueio automático após ${politicaAtiva.limiteMinutos} min sem atividade.`;

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--eds-background-fill-02)] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-lock-title"
      data-testid="session-lock-curtain"
    >
      <div className="w-full max-w-md bg-[var(--eds-background-modal-window)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-large)] shadow-[var(--eds-level-04)] p-6 sm:p-7 space-y-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--eds-navigation-active)]">
            {modoTerreno ? <Smartphone className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            {modoTerreno ? 'Modo Terreno · Ecrã Bloqueado' : 'Sessão Bloqueada'}
          </div>
          <h2
            id="session-lock-title"
            className="eds-h2 font-bold text-[var(--eds-text-icon-default)]"
          >
            {usarPin ? 'Desbloquear com PIN' : 'Retomar Sessão'}
          </h2>
          <p className="text-sm text-[var(--eds-text-icon-label)] leading-5">{motivoTexto}</p>
        </div>

        <div className="p-3.5 bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-medium)] space-y-0.5 text-xs">
          <div className="font-semibold text-[var(--eds-text-icon-default)]">{perfilAtivo.nome}</div>
          <div className="text-[var(--eds-text-icon-label)]">{perfilAtivo.cargo}</div>
          {!aposRecarregar && (
            <div className="text-[var(--eds-text-icon-green)] font-semibold pt-1">
              Registos e formulários em curso mantidos.
            </div>
          )}
        </div>

        {usarPin ? (
          <form onSubmit={(e) => void handleSubmitPin(e)} className="space-y-4" noValidate>
            {modoAviao && (
              <EdsSystemNotification severity="warning">
                <span className="inline-flex items-center gap-1.5">
                  <WifiOff className="w-4 h-4 shrink-0" />
                  {sessaoDispositivo.podeDesbloquearSemRede(perfilAtivo.id)
                    ? 'Sem rede móvel. Pode desbloquear com o seu PIN.'
                    : 'Sem rede móvel. Para verificar o PIN é preciso ligação.'}
                </span>
              </EdsSystemNotification>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="pin-unlock-input"
                className="block text-sm font-semibold text-[var(--eds-text-icon-label)]"
              >
                O seu PIN (4 a 6 dígitos)
              </label>
              <input
                id="pin-unlock-input"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value.replace(/\D/g, ''));
                  if (erro) setErro(null);
                }}
                className={`eds-input w-full min-h-[48px] px-4 !text-xl font-mono-tabular tracking-[0.45em] text-center ${
                  erro ? 'eds-input-error' : ''
                }`}
              />
            </div>

            {erro && <EdsSystemNotification severity="error">{erro}</EdsSystemNotification>}

            <div className="space-y-2">
              <EdsButton type="submit" variant="primary" size="touch" className="w-full" disabled={aAutenticar}>
                <KeyRound className="w-4 h-4" />
                {aAutenticar ? 'A validar…' : 'Desbloquear'}
              </EdsButton>
              <EdsButton
                type="button"
                variant="ghost"
                size="touch"
                className="w-full"
                onClick={() => {
                  setErro(null);
                  setPreferePalavraPasse(true);
                }}
              >
                Usar a palavra-passe
              </EdsButton>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitPassword} className="space-y-4" noValidate>
            {!sessaoExpirada && (
              <p className="text-xs text-[var(--eds-text-icon-label)] leading-4">
                {esgotado
                  ? 'Demasiadas tentativas de PIN. Só a palavra-passe desbloqueia (precisa de ligação).'
                  : temPin
                    ? 'A palavra-passe precisa de ligação ao servidor.'
                    : 'Sem PIN definido: desbloqueie com a palavra-passe (precisa de ligação). Pode escolher um PIN no Modo Terreno.'}
              </p>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="ad-reauth-password-input"
                className="block text-sm font-semibold text-[var(--eds-text-icon-label)]"
              >
                Palavra-passe institucional
              </label>
              <input
                id="ad-reauth-password-input"
                type="password"
                autoComplete="current-password"
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  if (erro) setErro(null);
                }}
                className={`eds-input w-full h-11 px-3.5 ${erro ? 'eds-input-error' : ''}`}
              />
            </div>

            {erro && <EdsSystemNotification severity="error">{erro}</EdsSystemNotification>}

            <div className="space-y-2">
              <EdsButton
                type="submit"
                variant="primary"
                size="touch"
                className="w-full"
                disabled={aAutenticar}
              >
                <KeyRound className="w-4 h-4" />
                {aAutenticar ? 'A validar…' : 'Desbloquear'}
              </EdsButton>
              {podeUsarPin && (
                <EdsButton
                  type="button"
                  variant="ghost"
                  size="touch"
                  className="w-full"
                  onClick={() => {
                    setErro(null);
                    setPreferePalavraPasse(false);
                  }}
                >
                  Usar o PIN
                </EdsButton>
              )}
            </div>
          </form>
        )}

        <div className="pt-3 border-t border-[var(--eds-border-subtle-divider)] flex items-center justify-between gap-2">
          <span className="text-xs text-[var(--eds-text-icon-label)]">
            Outro profissional no posto?
          </span>
          <EdsButton variant="ghost" size="sm" onClick={onTerminarSessao}>
            <LogOut className="w-3.5 h-3.5" />
            Terminar Sessão
          </EdsButton>
        </div>
      </div>
    </div>
  );
}
