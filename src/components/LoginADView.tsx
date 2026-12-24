import { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Server,
  ShieldCheck,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import type { PerfilUtilizador, SessaoAD } from '../types/uhd';
import { PERFIS_PILOTO } from '../engine/policyPermissions';
import { descreverErroAutenticacao, iniciarSessao, iniciarSessaoAcessoRapido, obterTreino } from '../api/cliente';
import { sessaoDispositivo } from '../api/sessaoDispositivo';
import { BARRA_TREINO, MarcaTreino } from './MarcaTreino';
import {
  EdsButton,
  EdsSystemNotification,
  EdsThemeToggle,
  type EdsThemeMode,
} from './eds/EdsPrimitives';

interface LoginADViewProps {
  themeMode: EdsThemeMode;
  onChangeThemeMode: (mode: EdsThemeMode) => void;
  onAutenticado: (sessao: SessaoAD) => void;
  /** Aviso por cima do formulário (ex.: fim de sessão por concluir). */
  aviso?: string;
}

export function LoginADView({
  themeMode,
  onChangeThemeMode,
  onAutenticado,
  aviso,
}: LoginADViewProps) {
  const [identificador, setIdentificador] = useState('');
  const [palavraPasse, setPalavraPasse] = useState('');
  const [mostrarPasse, setMostrarPasse] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aAutenticar, setAAutenticar] = useState(false);

  const [treino, setTreino] = useState(false);
  // Sem resposta não se oferece o acesso rápido.
  useEffect(() => {
    obterTreino().then(setTreino, () => undefined);
  }, []);

  /** O servidor decide (credenciais, grupos AD, perfil); aqui só se mostra o resultado. */
  const autenticar = async (pedido: () => Promise<SessaoAD>) => {
    if (aAutenticar) return;
    setAAutenticar(true);
    setErro(null);
    try {
      onAutenticado(await sessaoDispositivo.entrar(pedido));
    } catch (e) {
      setErro(descreverErroAutenticacao(e));
    } finally {
      setAAutenticar(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identificador.trim() || !palavraPasse) {
      setErro('Introduza o utilizador e a palavra-passe.');
      return;
    }
    void autenticar(() => iniciarSessao(identificador.trim(), palavraPasse));
  };

  const handleSimularSSO = (perfil: PerfilUtilizador) => {
    void autenticar(() => iniciarSessaoAcessoRapido(perfil.upn));
  };

  const getRoleMeta = (perfil: PerfilUtilizador) => {
    if (perfil.podeAcederBackoffice) {
      return {
        icon: Server,
        resumoPermissao: 'Administração técnica e integrações',
        cor: 'text-[var(--eds-navigation-active)]',
      };
    }
    if (perfil.podeEditarPolitica) {
      return {
        icon: ShieldCheck,
        resumoPermissao: 'Operação clínica e gestão de critérios UHD',
        cor: 'text-[var(--eds-text-icon-green)]',
      };
    }
    return {
      icon: Stethoscope,
      resumoPermissao: 'Operação clínica UHD (Urgência, Camas e Terreno)',
      cor: 'text-[var(--eds-text-icon-label)]',
    };
  };

  return (
    <div className="min-h-screen bg-[var(--eds-background-fill-02)] text-[var(--eds-text-icon-default)] flex flex-col justify-between">
      {/* Official EDS Skinny Masthead (48px) */}
      <header className={`h-12 bg-[var(--eds-navigation-background)] border-b border-[var(--eds-border-subtle-divider)] px-4 sm:px-6 flex items-center justify-between gap-3 ${treino ? BARRA_TREINO : ''}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            aria-hidden="true"
            className="w-7 h-7 rounded-[var(--eds-shape-small)] bg-[var(--eds-button-primary)] text-[var(--eds-text-icon-inverse)] font-bold text-xs hidden sm:flex items-center justify-center shrink-0"
          >
            UHD
          </div>
          <span className="text-base font-bold text-[var(--eds-text-icon-default)] whitespace-nowrap">
            UHD Amadora-Sintra
          </span>
          {treino && <MarcaTreino />}
          <span
            aria-hidden="true"
            className="hidden sm:inline-block h-4 w-px bg-[var(--eds-border-subtle-divider)] mx-1"
          />
          <span className="text-xs text-[var(--eds-text-icon-label)] hidden sm:inline truncate">
            ULS Amadora/Sintra · Hospital Prof. Doutor Fernando Fonseca
          </span>
        </div>

        <EdsThemeToggle theme={themeMode} onChange={onChangeThemeMode} />
      </header>

      {/* Official EDS Sign-in Canvas (Centered Window on Solid Fill-02) */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className={`w-full grid grid-cols-1 gap-6 items-stretch ${treino ? 'max-w-5xl lg:grid-cols-2' : 'max-w-xl'}`}>
          {/* Left: Official EDS Sign-in Panel */}
          <section
            aria-label="Autenticação Institucional"
            className="bg-[var(--eds-background-sign-in-window)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-large)] shadow-[var(--eds-level-02)] p-6 sm:p-8 flex flex-col justify-between space-y-6"
          >
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--eds-navigation-active)]">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Acesso Profissional · ULS Amadora/Sintra
              </div>
              <h1 className="eds-h1 font-bold text-[var(--eds-text-icon-default)]">
                Iniciar Sessão na UHD
              </h1>
              <p className="text-sm text-[var(--eds-text-icon-label)] leading-5">
                Entre com a sua conta institucional do hospital. As permissões são atribuídas
                automaticamente consoante a sua função.
              </p>
            </div>

            {aviso && <EdsSystemNotification severity="warning">{aviso}</EdsSystemNotification>}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* EDS Sign-in Guideline: Explicit field labels, never repeat label as placeholder */}
              <div className="space-y-1.5">
                <label
                  htmlFor="ad-username-input"
                  className="block text-sm font-semibold text-[var(--eds-text-icon-label)]"
                >
                  E-mail institucional ou Nº mecanográfico
                </label>
                <input
                  id="ad-username-input"
                  type="text"
                  autoComplete="username"
                  value={identificador}
                  onChange={(e) => {
                    setIdentificador(e.target.value);
                    if (erro) setErro(null);
                  }}
                  aria-invalid={Boolean(erro)}
                  className={`eds-input w-full h-10 px-3 ${erro ? 'eds-input-error' : ''}`}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ad-password-input"
                  className="block text-sm font-semibold text-[var(--eds-text-icon-label)]"
                >
                  Palavra-passe
                </label>
                <div className="relative">
                  <input
                    id="ad-password-input"
                    type={mostrarPasse ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={palavraPasse}
                    onChange={(e) => {
                      setPalavraPasse(e.target.value);
                      if (erro) setErro(null);
                    }}
                    aria-invalid={Boolean(erro)}
                    className={`eds-input w-full h-10 pl-3 pr-10 ${erro ? 'eds-input-error' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPasse((v) => !v)}
                    aria-label={mostrarPasse ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] cursor-pointer"
                  >
                    {mostrarPasse ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {erro && (
                <EdsSystemNotification severity="error">{erro}</EdsSystemNotification>
              )}

              <EdsButton
                type="submit"
                variant="primary"
                size="touch"
                className="w-full"
                disabled={aAutenticar}
              >
                <LogIn className="w-4 h-4" />
                {aAutenticar ? 'A validar…' : 'Entrar'}
              </EdsButton>
            </form>

            <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)] flex items-center gap-2 text-xs text-[var(--eds-text-icon-label)]">
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Acesso seguro com credenciais institucionais da ULS Amadora/Sintra.</span>
            </div>
          </section>

          {/* Right: Quick Demo Profiles (EDS Card & List Spec) */}
          {treino && (<section
            aria-label="Perfis de demonstração"
            className="bg-[var(--eds-background-sign-in-window)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-large)] shadow-[var(--eds-level-01)] p-6 sm:p-8 flex flex-col justify-between space-y-5"
          >
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--eds-navigation-active)]">
                <UserCheck className="w-4 h-4" aria-hidden="true" />
                Acesso Rápido (Piloto)
              </div>
              <h2 className="eds-h3 font-semibold text-[var(--eds-text-icon-default)]">
                Escolher perfil profissional
              </h2>
              <p className="text-sm text-[var(--eds-text-icon-label)]">
                Selecione um perfil para entrar diretamente ou preencher os dados de acesso.
              </p>
            </div>

            <ul className="divide-y divide-[var(--eds-border-subtle-divider)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-medium)] overflow-hidden">
              {PERFIS_PILOTO.map((perfil) => {
                const meta = getRoleMeta(perfil);
                const Icon = meta.icon;

                return (
                  <li
                    key={perfil.id}
                    className="p-4 bg-[var(--eds-background-fill-01)] hover:bg-[var(--eds-state-hovered-alt-neutral)] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--eds-text-icon-default)]">
                          <Icon className={`w-4 h-4 shrink-0 ${meta.cor}`} aria-hidden="true" />
                          <span className="truncate">{perfil.nome}</span>
                        </div>
                        <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
                          {perfil.cargo}
                        </div>
                        <div className="text-xs text-[var(--eds-text-icon-hint)] pt-0.5">
                          {meta.resumoPermissao}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <EdsButton
                          variant="secondary"
                          size="sm"
                          aria-label={`Entrar como ${perfil.nome}`}
                          onClick={() => handleSimularSSO(perfil)}
                          disabled={aAutenticar}
                        >
                          Entrar
                        </EdsButton>
                        <button
                          type="button"
                          aria-label={`Preencher conta de ${perfil.nome}`}
                          onClick={() => {
                            setIdentificador(perfil.upn);
                            setErro(null);
                          }}
                          className="text-xs font-semibold text-[var(--eds-button-text-icon)] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          Preencher conta
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>)}
        </div>
      </main>

      <footer className="px-6 py-3 border-t border-[var(--eds-border-subtle-divider)] bg-[var(--eds-navigation-background)] text-xs text-[var(--eds-text-icon-label)] flex flex-wrap items-center justify-between gap-2">
        <span>Unidade de Hospitalização Domiciliária · ULS Amadora/Sintra</span>
        <span>Acesso reservado a profissionais autorizados</span>
      </footer>
    </div>
  );
}
