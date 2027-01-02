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
  ConfiguracaoIntegracaoIT,
  EstadoBloqueioSessao,
  MotivoBloqueioSessao,
  PerfilUtilizador,
  PoliticaTimeoutResolvida,
  SessaoAD,
} from '../types/uhd';
import {
  formatarContagemRegressiva,
  PIN_TURNO_PILOTO,
} from '../engine/sessionTimeout';
import { desbloquearComPin, esperarBloqueio } from '../api/bloqueio';
import { descreverErroAutenticacao, iniciarSessao, iniciarSessaoAcessoRapido } from '../api/cliente';
import { EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

interface SessionTimeoutOverlayProps {
  estado: EstadoBloqueioSessao;
  /** O servidor recusou um pedido (401): desbloqueio só por reautenticação AD, nunca pelo PIN local. */
  sessaoExpirada?: boolean;
  segundosRestantes: number;
  motivoBloqueio: MotivoBloqueioSessao;
  politicaAtiva: PoliticaTimeoutResolvida;
  perfilAtivo: PerfilUtilizador;
  configuracaoIT: ConfiguracaoIntegracaoIT;
  modoAviao: boolean;
  /** Página recarregada com o ecrã bloqueado: ainda não há dados nem formulários por trás. */
  aposRecarregar?: boolean;
  onContinuarSessao: () => void;
  onBloquearAgora: () => void;
  /** `sessao` vem do servidor quando o desbloqueio foi por reautenticação AD. */
  onDesbloqueado: (metodo: 'pin_terreno' | SessaoAD['metodoAuth'], sessao?: SessaoAD) => void;
  onTerminarSessao: () => void;
}

export function SessionTimeoutOverlay({
  estado,
  sessaoExpirada = false,
  segundosRestantes,
  motivoBloqueio,
  politicaAtiva,
  perfilAtivo,
  modoAviao,
  aposRecarregar = false,
  onContinuarSessao,
  onBloquearAgora,
  onDesbloqueado,
  onTerminarSessao,
}: SessionTimeoutOverlayProps) {
  const [pinInput, setPinInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [aAutenticar, setAAutenticar] = useState(false);
  /** O servidor já não aceita o PIN (tentativas esgotadas, sessão expirada ou bloqueio clínico). */
  const [semPin, setSemPin] = useState(false);

  useEffect(() => {
    if (estado !== 'bloqueada') {
      setPinInput('');
      setPasswordInput('');
      setErro(null);
      setSemPin(false);
    }
  }, [estado]);

  if (estado === 'ativa') {
    return null;
  }

  const isPinTerreno = !sessaoExpirada && !semPin && politicaAtiva.metodoDesbloqueio === 'pin_terreno';

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aAutenticar) return;
    setAAutenticar(true);
    setErro(null);
    const res = await desbloquearComPin(pinInput);
    setAAutenticar(false);
    setPinInput('');
    if (res.ok === false) {
      setErro(res.erro);
      if (res.exigePalavraPasse) setSemPin(true);
      return;
    }
    onDesbloqueado('pin_terreno');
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
      await esperarBloqueio();
      const sessao = await autenticar();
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

  const handleSsoReauth = () => {
    void reautenticar('AD_SSO_OIDC', () => iniciarSessaoAcessoRapido(perfilAtivo.upn));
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
            {isPinTerreno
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
      ? 'O ecrã estava bloqueado e continua bloqueado.'
      : motivoBloqueio === 'bloqueio_manual'
        ? 'Ecrã bloqueado.'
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
            {isPinTerreno ? <Smartphone className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            {isPinTerreno ? 'Modo Terreno · Ecrã Bloqueado' : 'Sessão Bloqueada'}
          </div>
          <h2
            id="session-lock-title"
            className="eds-h2 font-bold text-[var(--eds-text-icon-default)]"
          >
            {isPinTerreno ? 'Desbloquear com PIN' : 'Retomar Sessão'}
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

        {isPinTerreno ? (
          <form onSubmit={handleSubmitPin} className="space-y-4" noValidate>
            {modoAviao && (
              <EdsSystemNotification severity="warning">
                <span className="inline-flex items-center gap-1.5">
                  <WifiOff className="w-4 h-4 shrink-0" />
                  Sem rede móvel. Pode desbloquear normalmente com o PIN de turno.
                </span>
              </EdsSystemNotification>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="terreno-pin-unlock-input"
                className="block text-sm font-semibold text-[var(--eds-text-icon-label)]"
              >
                PIN Local de Turno (4 dígitos)
              </label>
              <input
                id="terreno-pin-unlock-input"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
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
              <div className="text-xs text-[var(--eds-text-icon-label)] text-center">
                Ambiente piloto: utilize o PIN{' '}
                <span className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                  {PIN_TURNO_PILOTO}
                </span>
              </div>
            </div>

            {erro && <EdsSystemNotification severity="error">{erro}</EdsSystemNotification>}

            <EdsButton type="submit" variant="primary" size="touch" className="w-full" disabled={aAutenticar}>
              <KeyRound className="w-4 h-4" />
              {aAutenticar ? 'A validar…' : 'Desbloquear Visita'}
            </EdsButton>
          </form>
        ) : (
          <form onSubmit={handleSubmitPassword} className="space-y-4" noValidate>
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
              <EdsButton
                type="button"
                variant="secondary"
                size="touch"
                onClick={handleSsoReauth}
                className="w-full"
                disabled={aAutenticar}
              >
                <ShieldCheck className="w-4 h-4" />
                Retomar Sessão (Acesso Rápido)
              </EdsButton>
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
