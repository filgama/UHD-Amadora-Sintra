import { horaLisboa } from '../shared/datas';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Table2,
  BedDouble,
  BriefcaseMedical,
  Loader2,
  Ellipsis,
  Lock,
  LogOut,
  Map as MapIcon,
  Menu,
  RefreshCw,
  Server,
  SlidersHorizontal,
  Smartphone,
  UsersRound,
  X,
} from 'lucide-react';
import type {
  CandidatoSU,
  CenarioLocalizacaoTerreno,
  ConfiguracaoIntegracaoIT,
  Coordenadas,
  EpisodioUHD,
  EstadoBloqueioSessao,
  EstadoRedeTerreno,
  MotivoBloqueioSessao,
  PoliticaElegibilidade,
  RascunhoAvaliacaoUHD,
  RegistoMonitorizacaoVisita,
  ResultadoEnvio,
  ResultadoSincronizacaoAuto,
  SessaoAD,
  SinaisVitais,
} from './types/uhd';
import type { EstadoDominio as PersistedState, ResultadoComando } from '../shared/estado';
import { ErroComando } from '../shared/estado';
import type { PedidoFila, PedidoRecusado } from './api/filaOffline';
import { cofreIndisponivel, filaOffline, guardarTelefoneCoordenacao } from './api/dispositivo';
import { EmergenciasPorAssociar } from './components/EmergenciasPorAssociar';
import { prefixoRascunhos } from './components/useRascunhoGuardado';
import { AberturaSemRede } from './components/AberturaSemRede';
import { AlertaPorEnviar, IndicadorRede } from './components/IndicadorRede';
import { comandosDaEmergencia, type RegistoEmergencia } from './dominio/emergencia';
import { alertasPorEnviar, aplicarPedidoLocal, descreverRecusado, reaplicarFila } from './api/aplicacaoLocal';
import {
  definirAoBloquear,
  ErroApi,
  executarComando,
  gerarIdComando,
  obterEstado,
  obterSessao,
} from './api/cliente';
import { sessaoDispositivo, type ResultadoSincronizacao } from './api/sessaoDispositivo';
import { calcularAlteracoes, entradaAtualizarCandidato } from './api/alteracoesRegisto';
import { versaoBasePrescricaoTerreno } from './api/versaoPrescricaoTerreno';
import { criarIdsPorConfirmar, resultadoDesconhecido } from './api/idsPorConfirmar';
import { CAPACIDADE_MAX_CAMAS } from '../shared/constantes';
import type { EntradaRegistarAlta } from './dominio/comandos/alta';
import type { ResumoSincronizacao } from './dominio/comandos/terreno';
import type { ResumoOtimizacao } from './dominio/comandos/rotas';
import { podeAcederBackofficeIT } from './engine/policyPermissions';
import {
  avaliarDecisaoSincronizacaoHibrida,
  COORDS_CENARIOS_TERRENO,
} from './engine/hospitalSync';
import {
  avaliarEstadoInatividade,
  DEFAULTS_TIMEOUT_HOSPITALAR,
  resolverPoliticaTimeoutAtiva,
} from './engine/sessionTimeout';
import { BARRA_TREINO, MarcaTreino } from './components/MarcaTreino';
import { LoginADView } from './components/LoginADView';
import { RadarSUView } from './components/RadarSUView';
import { CamasCapacidadeView } from './components/CamasCapacidadeView';
import { novoId } from './dominio/id';
import { ReuniaoView } from './components/ReuniaoView';
import { MapaRotasView } from './components/MapaRotasView';
import { MalaLogisticaView } from './components/MalaLogisticaView';
import { ModoTerrenoView } from './components/ModoTerrenoView';
import { CriteriosPoliticaView } from './components/CriteriosPoliticaView';
import { GestaoImpactoView } from './components/GestaoImpactoView';
import { MetricasView } from './components/MetricasView';
import { BackofficeITView } from './components/BackofficeITView';
import { SessionTimeoutOverlay } from './components/SessionTimeoutOverlay';
import { CartaoPin } from './components/CartaoPin';
import {
  EdsButton,
  EdsSystemNotification,
  EdsThemeToggle,
  type EdsThemeMode,
} from './components/eds/EdsPrimitives';
import { contar } from '../shared/texto';

const THEME_STORAGE_KEY = 'uhd_eds_theme_mode';

function loadInitialTheme(): EdsThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage issues
  }
  return 'light';
}

type ActiveTab =
  | 'radar'
  | 'camas'
  | 'reuniao'
  | 'mapa'
  | 'mala'
  | 'terreno'
  | 'criterios'
  | 'gestao'
  | 'metricas'
  | 'backoffice';

/** Atualização periódica do estado partilhado (além do regresso ao separador). */
const INTERVALO_POLLING_MS = 20_000;

/** Repetição dos pedidos de sessão (bloqueio, desbloqueio, fim) que o servidor ainda não recebeu. */
const INTERVALO_REPETICAO_SESSAO_MS = 10_000;
const AVISO_FIM_POR_CONCLUIR =
  'O fim da sessão anterior ainda não chegou ao servidor (sem ligação ou servidor indisponível). A aplicação volta a tentar sozinha; até lá, ninguém entra nessa sessão neste dispositivo.';

/** Comandos de terreno que se podem guardar na fila offline (os que devolvem `ResultadoEnvio`). */
const COMANDOS_FILAVEIS = new Set([
  'registarCheckIn',
  'registarSinaisVitais',
  'registarAdministracao',
  'registarColheitaSangue',
  'registarAtrasoCascata',
  'registarCheckOut',
  'registarMonitorizacaoVisita',
  'escreverNota',
]);

/** Nomes, para o aviso ao terminar a sessão, das ações que não se podem guardar no dispositivo. */
const NOMES_ACOES_SEM_FILA: Record<string, string> = {
  submeterAvaliacaoUHD: 'avaliação UHD',
  atualizarCandidato: 'dados do doente no Radar SU',
  confirmarPinCandidato: 'localização da morada',
  registarAlta: 'alta',
  anularAlta: 'anulação de alta',
  alterarPrescricaoServidor: 'ajuste de prescrição',
  resolverConflito: 'resolução de conflito',
  publicarPolitica: 'critérios de admissão',
  guardarConfiguracaoIT: 'configuração informática',
};

/** Estado do servidor + a fila offline do utilizador por cima. */
const comFila = (estado: PersistedState, perfil: SessaoAD['perfil']): PersistedState =>
  reaplicarFila(estado, filaOffline.itens(perfil.id), perfil);

const comPedido = (estado: PersistedState, p: PedidoFila, perfil: SessaoAD['perfil']): PersistedState => reaplicarFila(estado, [p], perfil);

const MSG_CONFLITO = 'Este registo foi alterado por outro utilizador. Os dados foram atualizados.';
const MSG_REDE =
  'Sem ligação ao servidor: o registo não foi enviado. Os dados do formulário foram mantidos — tente novamente quando houver rede.';

function nowHHMM(): string {
  return horaLisboa(new Date());
}

/** Texto do toast para um erro de comando que não tem tratamento próprio (400/403/5xx). */
function mensagemErroComando(erro: ErroApi): string {
  if (erro.mensagem) return erro.mensagem;
  if (erro.estado === 403) return 'Permissão negada para esta ação.';
  if (erro.estado === 400) {
    const primeiro = Array.isArray(erro.detalhes)
      ? (erro.detalhes[0] as { message?: unknown } | undefined)?.message
      : undefined;
    return typeof primeiro === 'string' ? `Dados inválidos: ${primeiro}` : 'Dados inválidos. Reveja o formulário.';
  }
  return 'Erro inesperado no servidor. Tente novamente.';
}

type FaseApp =
  | { tipo: 'a_verificar' }
  | { tipo: 'login' }
  | { tipo: 'a_carregar'; sessao: SessaoAD | null }
  | { tipo: 'erro'; sessao: SessaoAD | null }
  | { tipo: 'bloqueada'; sessao: SessaoAD }
  | { tipo: 'pronto'; sessao: SessaoAD; estado: PersistedState; mensagemInicial?: string };

/** Arranque: sessão (servidor) → estado partilhado → área clínica. O tema é a única preferência local. */
export default function App() {
  const [themeMode, setThemeMode] = useState<EdsThemeMode>(() => loadInitialTheme());
  const [fase, setFase] = useState<FaseApp>({ tipo: 'a_verificar' });

  // Sync Ethos Design System 2.0 theme mode attribute + Tailwind .dark class
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-eds-theme-mode', themeMode);
    root.classList.toggle('dark', themeMode === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [themeMode]);

  /** O fim da sessão anterior ainda não chegou ao servidor. */
  const [fimPorConcluir, setFimPorConcluir] = useState(() => sessaoDispositivo.fimPendente());

  const carregar = useCallback(async (sessaoConhecida: SessaoAD | null, mensagemInicial?: string) => {
    setFase({ tipo: 'a_carregar', sessao: sessaoConhecida });
    let sessao = sessaoConhecida;
    try {
      // Um «Sair» sem rede nunca volta a entrar sozinho: primeiro termina-se a sessão no servidor.
      if (!sessao && sessaoDispositivo.fimPendente()) {
        await sessaoDispositivo.concluirFim();
        setFimPorConcluir(sessaoDispositivo.fimPendente());
        setFase({ tipo: 'login' });
        return;
      }
      setFimPorConcluir(sessaoDispositivo.fimPendente());
      // Um bloqueio feito sem rede chega ao servidor antes de se pedirem dados.
      if (sessaoDispositivo.bloqueioPendente() && (await sessaoDispositivo.sincronizar()) === 'pendente') {
        setFase({ tipo: 'erro', sessao: sessaoConhecida });
        return;
      }
      sessao ??= await obterSessao();
      if (!sessao) {
        setFase({ tipo: 'login' });
        return;
      }
      if (sessao.bloqueada) {
        setFase({ tipo: 'bloqueada', sessao });
        return;
      }
      const estado = await obterEstado();
      setFase({ tipo: 'pronto', sessao, estado, mensagemInicial });
    } catch (e) {
      if (e instanceof ErroApi && e.estado === 401) {
        setFase({ tipo: 'login' });
        return;
      }
      if (e instanceof ErroApi && e.codigo === 'sessao_bloqueada' && sessao) {
        setFase({ tipo: 'bloqueada', sessao });
        return;
      }
      setFase({ tipo: 'erro', sessao: sessaoConhecida });
    }
  }, []);

  useEffect(() => {
    void carregar(null);
  }, [carregar]);

  // O fim de sessão por concluir repete-se quando a rede volta (e de tempos a tempos, se o servidor falhou).
  useEffect(() => {
    if (fase.tipo !== 'login' || !fimPorConcluir) return;
    const tentar = () =>
      void sessaoDispositivo.concluirFim().then(() => setFimPorConcluir(sessaoDispositivo.fimPendente()));
    window.addEventListener('online', tentar);
    const intervalId = window.setInterval(tentar, INTERVALO_REPETICAO_SESSAO_MS);
    return () => {
      window.removeEventListener('online', tentar);
      window.clearInterval(intervalId);
    };
  }, [fase.tipo, fimPorConcluir]);

  const terminarBloqueada = async () => {
    await sessaoDispositivo.terminar();
    setFimPorConcluir(sessaoDispositivo.fimPendente());
    setFase({ tipo: 'login' });
  };

  if (fase.tipo === 'bloqueada') {
    const { sessao } = fase;
    // Sem dados no ecrã: só quem é o dono da sessão e como desbloquear.
    return (
      <div className="min-h-screen bg-[var(--eds-background-fill-02)]">
        <SessionTimeoutOverlay
          estado="bloqueada"
          aposRecarregar
          segundosRestantes={0}
          motivoBloqueio="bloqueio_manual"
          politicaAtiva={{
            limiteMinutos: DEFAULTS_TIMEOUT_HOSPITALAR.timeoutClinicoMinutos,
            avisoSegundos: DEFAULTS_TIMEOUT_HOSPITALAR.avisoPreTimeoutSegundos,
            metodoDesbloqueio: 'ad_reauth',
            motivoInatividade: 'inatividade_clinica',
            contextoLabel: 'Sessão bloqueada',
          }}
          perfilAtivo={sessao.perfil}
          temPin={sessao.temPin === true}
          pinEsgotado={sessao.pinEsgotado === true}
          modoAviao={false}
          onContinuarSessao={() => undefined}
          onBloquearAgora={() => undefined}
          onDesbloqueado={(_metodo, nova) => void carregar(nova ?? { ...sessao, bloqueada: false })}
          onSessaoExpirada={() => setFase({ tipo: 'login' })}
          onTerminarSessao={() => void terminarBloqueada()}
        />
      </div>
    );
  }

  if (fase.tipo === 'login') {
    return (
      <>
        {fimPorConcluir && (
          <div className="bg-[var(--eds-background-fill-02)] p-4 flex justify-center">
            <div className="w-full max-w-md">
              <AberturaSemRede />
            </div>
          </div>
        )}
        <LoginADView
          aviso={fimPorConcluir ? AVISO_FIM_POR_CONCLUIR : undefined}
          themeMode={themeMode}
          onChangeThemeMode={setThemeMode}
          onAutenticado={(sessao) => void carregar(sessao, `Olá, ${sessao.perfil.nome}.`)}
        />
      </>
    );
  }

  if (fase.tipo === 'pronto') {
    return (
      <AreaAutenticada
        key={fase.sessao.perfil.id}
        sessaoInicial={fase.sessao}
        estadoInicial={fase.estado}
        mensagemInicial={fase.mensagemInicial}
        themeMode={themeMode}
        onChangeThemeMode={setThemeMode}
        onSessaoTerminada={() => {
          setFimPorConcluir(sessaoDispositivo.fimPendente());
          setFase({ tipo: 'login' });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--eds-background-fill-02)] text-[var(--eds-text-icon-default)] flex items-center justify-center p-4">
      {fase.tipo === 'erro' ? (
        <div
          role="alert"
          className="w-full max-w-md bg-[var(--eds-background-modal-window)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-large)] shadow-[var(--eds-level-02)] p-6 space-y-4"
        >
          <h1 className="eds-h3 font-bold">Não foi possível carregar os dados da UHD</h1>
          <p className="text-sm text-[var(--eds-text-icon-label)] leading-5">
            O servidor não respondeu. Verifique a ligação à rede e tente novamente.
          </p>
          <EdsButton variant="primary" size="touch" className="w-full" onClick={() => void carregar(fase.sessao)}>
            <RefreshCw className="w-4 h-4" />
            Tentar novamente
          </EdsButton>
          <AberturaSemRede />
        </div>
      ) : (
        <div role="status" className="inline-flex items-center gap-2 text-sm text-[var(--eds-text-icon-label)]">
          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />A carregar dados da UHD…
        </div>
      )}
    </div>
  );
}

interface PedidoComando {
  nome: string;
  entrada: unknown;
  /** Gerado uma vez por ação do utilizador; a repetição após desbloqueio reutiliza-o (idempotência no servidor). */
  idComando: string;
  /** Recebe a mensagem mostrada no toast quando o comando falha, para quem a queira repetir junto do formulário. */
  aoFalhar?: (mensagem: string) => void;
}

interface ComandoPendente extends PedidoComando {
  concluir: (resultado: ResultadoComando<unknown> | null) => void;
}

interface Notificacao {
  texto: string;
  erro?: boolean;
  fica?: boolean;
}

interface AreaAutenticadaProps {
  sessaoInicial: SessaoAD;
  estadoInicial: PersistedState;
  mensagemInicial?: string;
  themeMode: EdsThemeMode;
  onChangeThemeMode: (mode: EdsThemeMode) => void;
  onSessaoTerminada: () => void;
}

function AreaAutenticada({
  sessaoInicial,
  estadoInicial,
  mensagemInicial,
  themeMode,
  onChangeThemeMode: setThemeMode,
  onSessaoTerminada,
}: AreaAutenticadaProps) {
  const [state, setState] = useState<PersistedState>(() => comFila(estadoInicial, sessaoInicial.perfil));
  const [sessaoAD, setSessaoAD] = useState<SessaoAD>(sessaoInicial);
  const [recusadosOffline, setRecusadosOffline] = useState<PedidoRecusado[]>(
    () => filaOffline.recusados(sessaoInicial.perfil.id)
  );
  const [filaDoUtilizador, setFilaDoUtilizador] = useState<PedidoFila[]>(() => filaOffline.itens(sessaoInicial.perfil.id));
  const filaOfflineCount = filaDoUtilizador.length;
  const [emergencias, setEmergencias] = useState<RegistoEmergencia[]>(() => filaOffline.emergencias());
  /** A última leitura do servidor falhou por falta de ligação. */
  const [servidorInacessivel, setServidorInacessivel] = useState(false);
  const [semLigacao, setSemLigacao] = useState(() => navigator.onLine === false);
  useEffect(() => {
    const mudou = () => setSemLigacao(navigator.onLine === false);
    window.addEventListener('online', mudou);
    window.addEventListener('offline', mudou);
    return () => {
      window.removeEventListener('online', mudou);
      window.removeEventListener('offline', mudou);
    };
  }, []);
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    podeAcederBackofficeIT(sessaoInicial.perfil)
      ? 'backoffice'
      : new URLSearchParams(window.location.search).get('modo') === 'terreno'
        ? 'terreno'
        : 'radar'
  );
  const [fatorTransito, setFatorTransito] = useState<number>(1.1);
  const [estadoRedeTerreno, setEstadoRedeTerreno] = useState<EstadoRedeTerreno>('4g_rua');
  const [cenarioLocalizacao, setCenarioLocalizacao] =
    useState<CenarioLocalizacaoTerreno>('em_rota_amadora');
  const [coordsDispositivo, setCoordsDispositivo] = useState<Coordenadas>(
    COORDS_CENARIOS_TERRENO.em_rota_amadora
  );
  const [ultimaSincronizacaoAuto, setUltimaSincronizacaoAuto] =
    useState<ResultadoSincronizacaoAuto | null>(null);
  const modoAviao = estadoRedeTerreno === 'offline';
  const [episodioFocoTerrenoId, setEpisodioFocoTerrenoId] = useState<string | null>(null);
  const [candidatoAjustePinId, setCandidatoAjustePinId] = useState<string | null>(null);
  const [ultimoOtimizacao, setUltimoOtimizacao] = useState<{
    kmPoupados: number;
    minutosPoupados: number;
  } | null>(null);
  const [notificacao, setNotificacao] = useState<Notificacao | null>(
    mensagemInicial ? { texto: mensagemInicial } : null
  );
  const [sideNavCollapsed, setSideNavCollapsed] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);

  // Session Timeout (RGPD) in-memory state — preserves mounted forms during lock
  const ultimaAtividadeRef = useRef<number>(Date.now());
  const ultimoThrottleRef = useRef<number>(0);
  const [estadoBloqueio, setEstadoBloqueio] = useState<EstadoBloqueioSessao>('ativa');
  const [segundosRestantesTimeout, setSegundosRestantesTimeout] = useState<number>(
    state.configuracaoIT.timeoutClinicoMinutos * 60
  );
  const [motivoBloqueio, setMotivoBloqueio] =
    useState<MotivoBloqueioSessao>('inatividade_clinica');
  /** O servidor respondeu 401: só a reautenticação AD (não o PIN local) desbloqueia. */
  const [sessaoExpirada, setSessaoExpirada] = useState<boolean>(false);

  // Estado partilhado com o servidor
  const comandosEmCursoRef = useRef(0);
  /** Incrementa sempre que o estado vem de um comando/recarga: um polling iniciado antes é descartado. */
  const geracaoEstadoRef = useRef(0);
  /** Comandos recusados com 401, repetidos (mesmo idComando) depois do desbloqueio. */
  const pendentesRef = useRef<ComandoPendente[]>([]);
  /** Estado mais recente (também o acabado de chegar de um comando, antes de o React voltar a renderizar). */
  const stateRef = useRef(state);
  stateRef.current = state;
  /** Envios de edição em curso por candidato (série). */
  const filaCandidatoRef = useRef(new Map<string, Promise<void>>());
  /** Último valor enviado de cada candidato, enquanto o servidor não responde. */
  const enviadoCandidatoRef = useRef(new Map<string, CandidatoSU>());
  const autoSyncEmCursoRef = useRef(false);
  /** `idComando` das ações sem resposta do servidor, para uma repetição não gravar duas vezes. */
  const [idsPorConfirmar] = useState(() => criarIdsPorConfirmar(gerarIdComando));

  // Só a informação sai sozinha, com tempo para a ler. Um erro fica até ser fechado.
  useEffect(() => {
    if (!notificacao || notificacao.erro || notificacao.fica) return;
    const t = setTimeout(
      () => setNotificacao((n) => (n === notificacao ? null : n)),
      Math.max(6000, notificacao.texto.length * 90),
    );
    return () => clearTimeout(t);
  }, [notificacao]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const fechar = (ev: KeyboardEvent) => ev.key === 'Escape' && setMobileNavOpen(false);
    document.addEventListener('keydown', fechar);
    return () => document.removeEventListener('keydown', fechar);
  }, [mobileNavOpen]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeTab]);

  /** `fica`: informação que a pessoa tem de fechar; as outras saem sozinhas. */
  const showToast = (texto: string, fica = false) => setNotificacao({ texto, fica });
  /** Os erros ficam presos ao topo do ecrã: quem está a meio de um formulário tem de os ver sem subir a página. */
  const showErro = (texto: string) => setNotificacao({ texto, erro: true });

  const atualizarContagemFila = () => {
    setFilaDoUtilizador(filaOffline.itens(sessaoAD.perfil.id));
    setRecusadosOffline(filaOffline.recusados(sessaoAD.perfil.id));
    setEmergencias(filaOffline.emergencias());
  };
  // Também muda quando outro separador envia ou guarda registos.
  useEffect(() => filaOffline.aoMudar(atualizarContagemFila), [sessaoAD.perfil.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => guardarTelefoneCoordenacao(state.configuracaoIT.telefoneCoordenacao), [state.configuracaoIT.telefoneCoordenacao]);

  /** Estado vindo do servidor (com as ações ainda na fila offline por cima). */
  const aplicarEstadoServidor = (estado: PersistedState) => {
    const completo = comFila(estado, sessaoAD.perfil);
    idsPorConfirmar.estadoAtualizado();
    geracaoEstadoRef.current += 1;
    stateRef.current = completo;
    setState(completo);
  };

  const marcarSessaoExpirada = () => {
    setSessaoExpirada(true);
    setSegundosRestantesTimeout(0);
    setEstadoBloqueio('bloqueada');
  };

  /** O servidor (ou o temporizador) bloqueou o ecrã: os formulários ficam montados por baixo. */
  const marcarSessaoBloqueada = () => {
    setSegundosRestantesTimeout(0);
    setEstadoBloqueio('bloqueada');
  };

  /** Leva ao servidor um bloqueio ou desbloqueio feito sem rede. */
  const sincronizarSessao = async (): Promise<ResultadoSincronizacao> => {
    if (!sessaoDispositivo.porSincronizar()) return 'ok';
    const r = await sessaoDispositivo.sincronizar();
    if (r === 'recusado') marcarSessaoBloqueada();
    if (r === 'expirada') marcarSessaoExpirada();
    return r;
  };

  const recarregarEstado = async () => {
    try {
      aplicarEstadoServidor(await obterEstado());
    } catch (e) {
      if (e instanceof ErroApi && e.estado === 401) marcarSessaoExpirada();
    }
  };

  const itemDaFila = (pedido: PedidoComando): PedidoFila => ({
    idComando: pedido.idComando,
    nome: pedido.nome,
    entrada: { ...(pedido.entrada as Record<string, unknown>), modoAviao: true, estadoRede: 'offline' },
    criadoEm: new Date().toISOString(),
    utilizadorId: sessaoAD.perfil.id,
  });

  /**
   * Guarda um comando de terreno na fila offline e aplica-o já ao estado local (mesma `executar` do servidor), para o
   * ecrã refletir a ação. `false` (nada guardado, erro já comunicado) se o comando não é válido ou a storage falha.
   * O pedido segue com `modoAviao: true`/`estadoRede: 'offline'`: o dispositivo está sem rede, e os eventos ficam
   * `criadoOffline` e por sincronizar.
   */
  const enfileirarPedido = async (pedido: PedidoComando): Promise<boolean> => {
    const item = itemDaFila(pedido);
    try {
      aplicarPedidoLocal(stateRef.current, item, sessaoAD.perfil);
    } catch (e) {
      showErro(e instanceof ErroComando ? e.message : MSG_REDE);
      return false;
    }
    if (!(await filaOffline.enfileirar(item))) {
      showErro('Sem ligação ao servidor e sem espaço para guardar o registo no dispositivo.');
      return false;
    }
    idsPorConfirmar.libertar(pedido.idComando);
    geracaoEstadoRef.current += 1;
    // Aplica-se ao estado de agora: enquanto se gravava pode ter chegado outro do servidor.
    const novoEstado = comPedido(stateRef.current, item, sessaoAD.perfil);
    stateRef.current = novoEstado;
    setState(novoEstado);
    atualizarContagemFila();
    showToast('Sem ligação: registo guardado no dispositivo e enviado quando houver rede.');
    return true;
  };

  /** Sempre a versão atual, para os temporizadores (o modo sem rede muda). */
  const reenviarFilaRef = useRef<() => Promise<void>>(async () => undefined);
  /** Reenvio em curso (um só de cada vez; quem chega a meio recebe a mesma promessa). */
  const notaPorEnviarRef = useRef<{ chave: string; id: string; entrada: object } | null>(null);
  const reenvioRef = useRef<Promise<void> | null>(null);

  /**
   * Reenvia a fila offline deste utilizador (FIFO, mesmo idComando). Pára no primeiro erro de rede; os recusados
   * (4xx) saem da fila e são listados; 401 mantém a fila e pede a reautenticação. No fim o estado vem da última
   * resposta e é refrescado com `obterEstado()`.
   */
  const reenviarFilaOffline = (): Promise<void> => {
    if (reenvioRef.current) return reenvioRef.current;
    if (filaOffline.tamanho(sessaoAD.perfil.id) === 0) return Promise.resolve();
    if (modoAviao || (typeof navigator !== 'undefined' && navigator.onLine === false)) return Promise.resolve();
    const execucao = (async () => {
      if ((await sincronizarSessao()) !== 'ok') return;
      comandosEmCursoRef.current += 1;
      let r;
      // O que o servidor diz de cada registo (ex.: ficou no dia anterior) também se mostra.
      const mensagens = new Set<string>();
      try {
        r = await filaOffline.reenviarFila(async (p) => {
          const resposta = await executarComando(p.nome, p.entrada, p.idComando);
          if (resposta.mensagem) mensagens.add(resposta.mensagem);
          return resposta;
        }, sessaoAD.perfil.id);
      } finally {
        comandosEmCursoRef.current -= 1;
        atualizarContagemFila();
      }
      if (r.paragem === 'sessao') marcarSessaoExpirada();
      if (r.paragem === 'armazenamento') {
        showErro('Não foi possível atualizar a fila offline no dispositivo (armazenamento indisponível). O envio foi interrompido; os registos por enviar mantêm-se.');
      }
      if (r.enviados + r.falhados > 0) {
        if (r.ultimo) aplicarEstadoServidor(r.ultimo.estado);
        try {
          aplicarEstadoServidor(await obterEstado());
        } catch (e) {
          if (e instanceof ErroApi && e.estado === 401) marcarSessaoExpirada();
        }
      }
      if (r.falhas.length > 0) {
        showErro(
          `O servidor não aceitou ${contar(r.falhas.length, 'registo feito', 'registos feitos')} sem rede. Veja a lista no Modo Terreno.`
        );
      } else if (r.enviados > 0) {
        showToast([`Enviado para o servidor: ${contar(r.enviados, 'registo feito', 'registos feitos')} sem rede.`, ...mensagens].join(' '));
      }
    })().finally(() => {
      reenvioRef.current = null;
    });
    reenvioRef.current = execucao;
    return execucao;
  };
  reenviarFilaRef.current = reenviarFilaOffline;

  /**
   * Envia um comando e aplica o estado devolvido. Devolve o resultado, ou `null` se falhou (o erro já foi
   * comunicado). Num 401 a promessa só resolve depois do desbloqueio, com o resultado da repetição — o
   * formulário que a aguarda mantém o rascunho entretanto.
   */
  const enviarComando = async <D,>(pedido: PedidoComando): Promise<ResultadoComando<D> | null> => {
    comandosEmCursoRef.current += 1;
    const falhar = (mensagem: string) => {
      showErro(mensagem);
      pedido.aoFalhar?.(mensagem);
    };
    const repeticao = idsPorConfirmar.porResponder(pedido.idComando);
    try {
      if (sessaoDispositivo.porSincronizar()) await sincronizarSessao();
      const resultado = await executarComando<D>(pedido.nome, pedido.entrada, pedido.idComando);
      idsPorConfirmar.libertar(pedido.idComando);
      setServidorInacessivel(false);
      aplicarEstadoServidor(resultado.estado);
      if (resultado.mensagem) showToast(resultado.mensagem);
      // Se o servidor já a tinha gravado, responde sem mensagem.
      else if (repeticao) showToast('Ação confirmada pelo servidor. O ecrã mostra o estado atual.');
      // Um erro antigo no ecrã pareceria ser desta ação, que foi aceite.
      else setNotificacao((n) => (n?.erro ? null : n));
      return resultado;
    } catch (e) {
      const erro = e instanceof ErroApi ? e : new ErroApi(0, 'desconhecido');
      // Sessão expirada (401) ou bloqueada (423): o registo espera pelo desbloqueio, com o mesmo idComando.
      if (erro.estado === 401 || erro.codigo === 'sessao_bloqueada') {
        if (erro.estado === 401) marcarSessaoExpirada();
        else marcarSessaoBloqueada();
        return new Promise<ResultadoComando<D> | null>((resolver) => {
          pendentesRef.current.push({
            ...pedido,
            concluir: resolver as ComandoPendente['concluir'],
          });
        });
      }
      if (erro.codigo === 'rede') {
        // Comandos de terreno: guarda na fila e aplica localmente (o chamador vê 'em_fila' pelo idComando).
        setServidorInacessivel(true);
        if (!(COMANDOS_FILAVEIS.has(pedido.nome) && (await enfileirarPedido(pedido)))) {
          idsPorConfirmar.semResposta(pedido.nome, pedido.entrada, pedido.idComando);
          falhar(MSG_REDE);
        }
        return null;
      }
      if (resultadoDesconhecido(erro)) idsPorConfirmar.semResposta(pedido.nome, pedido.entrada, pedido.idComando);
      else idsPorConfirmar.libertar(pedido.idComando);
      if (erro.estado === 409) {
        // Só o conflito de versão é «alterado por outro utilizador»; os outros explicam-se na mensagem do servidor.
        falhar(erro.codigo === 'conflito' && erro.mensagem ? erro.mensagem : MSG_CONFLITO);
        void recarregarEstado();
        return null;
      }
      if (erro.estado === 404) {
        falhar(erro.mensagem ?? 'O registo já não existe. Os dados foram atualizados.');
        void recarregarEstado();
        return null;
      }
      falhar(mensagemErroComando(erro));
      return null;
    } finally {
      comandosEmCursoRef.current -= 1;
    }
  };

  /** Uma ação do utilizador = um idComando (o mesmo se a repetir depois de ficar sem resposta). */
  const comando = <D,>(nome: string, entrada: unknown) =>
    enviarComando<D>({ nome, entrada, idComando: idsPorConfirmar.idPara(nome, entrada) });

  // Polling do estado partilhado: a cada 20 s com o separador visível, e logo ao voltar ao separador, ao
  // continuar depois do aviso de inatividade e ao desbloquear o ecrã.
  // Não corre com o aviso de inatividade, o ecrã bloqueado ou a sessão expirada. Uma leitura sem interação
  // do utilizador desde a anterior vai marcada como automática (`auto`) e não renova a sessão no servidor;
  // se houve interação (ler, rolar, clicar), a leitura conta como atividade, como o bloqueio local.
  const pollingAtivo = estadoBloqueio === 'ativa' && !sessaoExpirada;
  const ultimaLeituraRef = useRef<number>(Date.now());
  const pollingEsteveParadoRef = useRef(false);
  useEffect(() => {
    if (!pollingAtivo) {
      pollingEsteveParadoRef.current = true;
      return;
    }
    let cancelado = false;
    const atualizar = async () => {
      if (document.visibilityState !== 'visible' || comandosEmCursoRef.current > 0) return;
      if ((await sincronizarSessao()) !== 'ok' || cancelado) return;
      const geracao = geracaoEstadoRef.current;
      const houveInteracao = ultimaAtividadeRef.current > ultimaLeituraRef.current;
      ultimaLeituraRef.current = Date.now();
      try {
        const estado = await obterEstado({ auto: !houveInteracao });
        setServidorInacessivel(false);
        if (cancelado || comandosEmCursoRef.current > 0 || geracao !== geracaoEstadoRef.current) return;
        idsPorConfirmar.estadoAtualizado();
        setState(comFila(estado, sessaoAD.perfil));
        // Há ligação e registos à espera: não se conta só com o aviso de rede do browser.
        if (filaOffline.tamanho(sessaoAD.perfil.id) > 0) void reenviarFilaRef.current();
      } catch (e) {
        if (!cancelado && e instanceof ErroApi && e.estado === 401) marcarSessaoExpirada();
        if (e instanceof ErroApi && e.codigo === 'rede') setServidorInacessivel(true);
        // Outras falhas (rede): mantém o estado atual e tenta no próximo ciclo.
      }
    };
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'visible') void atualizar();
    };
    // No arranque o estado acabou de ser carregado; no regresso pode estar desatualizado.
    if (pollingEsteveParadoRef.current) {
      pollingEsteveParadoRef.current = false;
      void atualizar();
    }
    const intervalId = window.setInterval(() => void atualizar(), INTERVALO_POLLING_MS);
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      cancelado = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollingAtivo]);

  // Um 423 em qualquer pedido (ex.: bloqueado noutro separador) bloqueia este ecrã.
  useEffect(() => {
    definirAoBloquear(marcarSessaoBloqueada);
    return () => definirAoBloquear(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // O bloqueio do ecrã vale no servidor: recarregar a página não o abre.
  useEffect(() => {
    if (estadoBloqueio !== 'bloqueada' || sessaoExpirada) return;
    void sessaoDispositivo.bloquear().then((r) => {
      if (r === 'expirada') marcarSessaoExpirada();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estadoBloqueio, sessaoExpirada]);

  useEffect(() => {
    const tentar = () => {
      if (!sessaoDispositivo.porSincronizar()) return;
      void sincronizarSessao().then((r) => {
        if (r === 'ok') void reenviarFilaOffline();
      });
    };
    window.addEventListener('online', tentar);
    const intervalId = window.setInterval(tentar, INTERVALO_REPETICAO_SESSAO_MS);
    return () => {
      window.removeEventListener('online', tentar);
      window.clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modoAviao]);

  // Reenvio da fila offline: ao carregar, ao voltar a rede (evento `online`, saída do modo offline, rede HFF) e ao
  // reautenticar. Itens de outro utilizador ficam guardados (só o próprio os envia).
  useEffect(() => {
    const outros = filaOffline.tamanho() - filaOffline.tamanho(sessaoAD.perfil.id);
    if (outros > 0) {
      showToast(
        `Este dispositivo tem ${contar(outros, 'registo', 'registos')} de outra pessoa por enviar. Só seguem quando essa pessoa iniciar sessão.`,
        true
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (sessaoExpirada || estadoRedeTerreno === 'offline') return;
    void reenviarFilaOffline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estadoRedeTerreno, sessaoExpirada]);

  useEffect(() => {
    const aoVoltarRede = () => void reenviarFilaOffline();
    window.addEventListener('online', aoVoltarRede);
    return () => window.removeEventListener('online', aoVoltarRede);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modoAviao, sessaoAD.perfil.id]);

  const recusadosDescritos = useMemo(
    () => recusadosOffline.map((p) => descreverRecusado(p, state.episodios)),
    [recusadosOffline, state.episodios]
  );

  const eventosOfflinePendentes = useMemo(
    () => state.eventosLog.filter((e) => !e.sincronizado),
    [state.eventosLog]
  );

  const conflitosAbertosCount = useMemo(
    () => state.conflitos.filter((c) => !c.resolvido).length,
    [state.conflitos]
  );

  const pedidosNaoProgramadosPendentesCount = useMemo(
    () => state.pedidosNaoProgramados.filter((p) => p.estado === 'pendente').length,
    [state.pedidosNaoProgramados]
  );

  const pendentesSUCount = useMemo(
    () => state.candidatos.filter((c) => c.estadoTriagem === 'pendente').length,
    [state.candidatos]
  );

  const perfilAtivo = sessaoAD.perfil;
  const podeAcederIT = podeAcederBackofficeIT(sessaoAD.perfil);
  const podeVerMetricas = perfilAtivo.role !== 'informatica_it';

  const politicaTimeoutAtiva = useMemo(
    () =>
      resolverPoliticaTimeoutAtiva(
        perfilAtivo,
        activeTab === 'terreno',
        state.configuracaoIT
      ),
    [perfilAtivo, activeTab, state.configuracaoIT]
  );

  const reiniciarTemporizadorAtividade = useCallback(() => {
    ultimaAtividadeRef.current = Date.now();
    setEstadoBloqueio('ativa');
    setSegundosRestantesTimeout(politicaTimeoutAtiva.limiteMinutos * 60);
  }, [politicaTimeoutAtiva.limiteMinutos]);

  // Monitor real user interaction (throttled) and wall-clock timestamps across sleep/tab switches
  useEffect(() => {
    const registarAtividade = () => {
      if (estadoBloqueio !== 'ativa') return;
      const agora = Date.now();
      if (agora - ultimoThrottleRef.current >= 1000) {
        ultimoThrottleRef.current = agora;
        ultimaAtividadeRef.current = agora;
      }
    };

    const avaliarAgora = () => {
      if (estadoBloqueio === 'bloqueada') return;
      const avaliacao = avaliarEstadoInatividade(
        ultimaAtividadeRef.current,
        Date.now(),
        politicaTimeoutAtiva
      );
      setSegundosRestantesTimeout(avaliacao.segundosRestantes);
      if (avaliacao.estado === 'bloqueada') {
        setMotivoBloqueio(politicaTimeoutAtiva.motivoInatividade);
        setEstadoBloqueio('bloqueada');
      } else if (avaliacao.estado === 'aviso') {
        setEstadoBloqueio('aviso');
      } else if (estadoBloqueio !== 'ativa') {
        setEstadoBloqueio('ativa');
      }
    };

    const eventos: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
      'mousemove',
    ];
    eventos.forEach((ev) => window.addEventListener(ev, registarAtividade, { passive: true }));
    document.addEventListener('visibilitychange', avaliarAgora);
    const intervalId = window.setInterval(avaliarAgora, 1000);

    return () => {
      eventos.forEach((ev) => window.removeEventListener(ev, registarAtividade));
      document.removeEventListener('visibilitychange', avaliarAgora);
      window.clearInterval(intervalId);
    };
  }, [estadoBloqueio, politicaTimeoutAtiva]);

  const handleSimularAvisoTimeout = () => {
    const avisoSeg = politicaTimeoutAtiva.avisoSegundos;
    const limiteMs = politicaTimeoutAtiva.limiteMinutos * 60_000;
    ultimaAtividadeRef.current = Date.now() - Math.max(0, limiteMs - avisoSeg * 1000);
    setSegundosRestantesTimeout(avisoSeg);
    setEstadoBloqueio('aviso');
  };

  const handleBloquearSessaoAgora = (motivo: MotivoBloqueioSessao = 'bloqueio_manual') => {
    setMotivoBloqueio(motivo);
    setSegundosRestantesTimeout(0);
    setEstadoBloqueio('bloqueada');
  };

  const handleDesbloqueadoSessao = (
    metodo: 'pin_terreno' | SessaoAD['metodoAuth'],
    novaSessao?: SessaoAD
  ) => {
    if (novaSessao) setSessaoAD(novaSessao);
    setSessaoExpirada(false);
    reiniciarTemporizadorAtividade();
    if (metodo === 'pin_terreno') {
      showToast('Ecrã desbloqueado. Visita e registos mantidos.');
    } else {
      showToast('Sessão retomada. Formulários em curso mantidos.');
    }
    // Um de cada vez, ficando os restantes em `pendentesRef`: se a sessão voltar a expirar ou bloquear, não se perdem.
    void (async () => {
      let p: ComandoPendente | undefined;
      while ((p = pendentesRef.current.shift())) p.concluir(await enviarComando(p));
      void reenviarFilaOffline();
    })();
  };

  /**
   * Ações recusadas por sessão expirada ou bloqueada: as de terreno passam para a fila offline (mesmo idComando) e seguem no
   * próximo início de sessão desta pessoa. As outras perdem-se, e só com a sua confirmação. Não se aplica a
   * validação local: se o servidor recusar, fica na lista de não aceites, com o texto escrito.
   */
  const handleTerminarSessao = async () => {
    const pendentes = pendentesRef.current;
    const semFila = pendentes.filter((p) => !COMANDOS_FILAVEIS.has(p.nome));
    if (semFila.length > 0) {
      const nomes = [...new Set(semFila.map((p) => NOMES_ACOES_SEM_FILA[p.nome] ?? 'outra alteração'))].join(', ');
      const ok = window.confirm(
        `Há dados que ainda não foram gravados (${nomes}). Se terminar a sessão, perdem-se. Para os guardar, carregue em Cancelar e volte a entrar neste ecrã. Terminar mesmo assim?`
      );
      if (!ok) return;
    }
    const porGuardar: ComandoPendente[] = [];
    for (const p of pendentes) {
      if (COMANDOS_FILAVEIS.has(p.nome) && !(await filaOffline.enfileirar(itemDaFila(p)))) porGuardar.push(p);
    }
    if (porGuardar.length > 0) {
      const ok = window.confirm(
        `Não foi possível guardar ${contar(porGuardar.length, 'registo', 'registos')} neste dispositivo. Se terminar a sessão, perdem-se. Para os guardar, carregue em Cancelar e volte a entrar neste ecrã. Terminar mesmo assim?`
      );
      if (!ok) {
        // Os que já estão na fila saem dos pendentes; os outros continuam à espera do desbloqueio.
        const naFila = pendentes.filter((p) => COMANDOS_FILAVEIS.has(p.nome) && !porGuardar.includes(p));
        pendentesRef.current = pendentes.filter((p) => !naFila.includes(p));
        atualizarContagemFila();
        naFila.forEach((p) => p.concluir(null));
        return;
      }
    }
    pendentesRef.current = [];
    // Sem rede, o fim fica por concluir e repete-se: nunca se volta a entrar sozinho nesta sessão.
    await sessaoDispositivo.terminar();
    pendentes.forEach((p) => p.concluir(null));
    await filaOffline.limparRascunhos(prefixoRascunhos(sessaoAD.perfil.id));
    onSessaoTerminada();
  };

  const handleGuardarConfiguracaoIT = async (
    novaConfig: ConfiguracaoIntegracaoIT
  ): Promise<boolean> => {
    // A versão é a do rascunho (a que o utilizador começou a editar): se outro gravou entretanto → 409.
    const r = await comando('guardarConfiguracaoIT', {
      ...novaConfig,
      versao: novaConfig.versao ?? state.configuracaoIT.versao,
    });
    if (!r) return false;
    // Os timeouts podem ter mudado: recomeça a contagem de inatividade.
    ultimaAtividadeRef.current = Date.now();
    // Se o ecrã bloqueou enquanto se gravava, continua bloqueado.
    setEstadoBloqueio((atual) => (atual === 'bloqueada' ? atual : 'ativa'));
    return true;
  };

  const handleReporDadosPiloto = async () => {
    const r = await comando('reporDadosPiloto', {});
    if (!r) return;
    setUltimoOtimizacao(null);
    setEstadoRedeTerreno('4g_rua');
    setCenarioLocalizacao('em_rota_amadora');
    setCoordsDispositivo(COORDS_CENARIOS_TERRENO.em_rota_amadora);
    setUltimaSincronizacaoAuto(null);
  };

  const handlePublicarPolitica = async (
    rascunho: PoliticaElegibilidade,
    resumoAlteracao: string,
    policyIdBase: string
  ): Promise<boolean> => Boolean(await comando('publicarPolitica', { rascunho, resumoAlteracao, policyIdBase }));

  // --- Handlers: Backoffice IT (demo) ---
  const handleGerarHL7 = () => void comando('gerarHL7', {});

  // Edge Case #4: Active UHD patient returns to the Emergency Department
  const handleSimularRegressoSU = () => void comando('simularRegressoSU', {});

  // --- Handlers: Radar SU ---
  /**
   * Edição do candidato (sincronização da avaliação, confirmação do pin). Os envios do mesmo candidato
   * seguem em série; cada um leva só os campos editáveis que o utilizador mudou (validação e texto/pin da
   * morada), que o servidor funde no candidato guardado, com a versão do candidato mais recente conhecido
   * (já com o resultado do envio anterior) — edições seguidas do mesmo utilizador não geram 409 entre si.
   */
  const handleAtualizarCandidato = (atualizado: CandidatoSU): Promise<boolean> => {
    const id = atualizado.id;
    // Com um envio em curso, compara-se com o que já foi enviado: desfazer uma marca também é uma alteração.
    const base =
      enviadoCandidatoRef.current.get(id) ?? stateRef.current.candidatos.find((c) => c.id === id) ?? atualizado;
    const alteracoes = calcularAlteracoes(base, atualizado);
    if (!entradaAtualizarCandidato(id, base.versao, alteracoes)) return Promise.resolve(true);
    const anterior = filaCandidatoRef.current.get(id) ?? Promise.resolve();
    const envio = anterior.then(async () => {
      const recente = stateRef.current.candidatos.find((c) => c.id === id) ?? atualizado;
      return Boolean(await comando('atualizarCandidato', entradaAtualizarCandidato(id, recente.versao, alteracoes)));
    });
    const fim = envio.then(() => undefined);
    filaCandidatoRef.current.set(id, fim);
    enviadoCandidatoRef.current.set(id, atualizado);
    void fim.then(() => {
      if (filaCandidatoRef.current.get(id) !== fim) return;
      filaCandidatoRef.current.delete(id);
      enviadoCandidatoRef.current.delete(id);
    });
    return envio;
  };

  const handleSubmeterAvaliacaoUHD = async (
    candidato: CandidatoSU,
    rascunho: RascunhoAvaliacaoUHD,
    equipaRecomendadaId?: string
  ): Promise<boolean> => {
    // A sincronização do candidato ainda em fila segue antes da avaliação (que também altera o candidato).
    await filaCandidatoRef.current.get(candidato.id);
    return Boolean(
      await comando('submeterAvaliacaoUHD', {
        candidatoId: candidato.id,
        rascunho,
        equipaRecomendadaId,
      })
    );
  };

  // --- Handlers: Internados UHD & Capacidade ---
  const handleToggleEquipaAtiva = (equipaId: string, confirmarSemEquipa?: boolean) =>
    void comando('toggleEquipaAtiva', { equipaId, ...(confirmarSemEquipa && { confirmarSemEquipa }) });

  const handleOtimizarRotas = async () => {
    const r = await comando<ResumoOtimizacao>('otimizarRotas', { fatorTransito });
    if (r?.dados) {
      setUltimoOtimizacao({ kmPoupados: r.dados.kmPoupados, minutosPoupados: r.dados.minutosPoupados });
    }
  };

  const handleResolverLoneWorker = (episodioId: string) =>
    void comando('resolverLoneWorker', { episodioId });

  /** Comando de um formulário que só fecha se o servidor aceitar: `null` se aceitou, senão o motivo. */
  const comandoComRecusa = async (
    nome: string,
    entrada: unknown,
    idComando = idsPorConfirmar.idPara(nome, entrada),
    /** Confirma no estado devolvido que o efeito existe (um reenvio pode receber a resposta antiga). */
    verificar?: (estado: ResultadoComando<unknown>['estado']) => string | null
  ): Promise<string | null> => {
    let motivo = 'O registo não foi aceite.';
    const r = await enviarComando({
      nome,
      entrada,
      idComando,
      aoFalhar: (mensagem) => {
        motivo = mensagem;
      },
    });
    return r ? (verificar?.(r.estado) ?? null) : motivo;
  };

  const handleRegistarAlta = (entrada: EntradaRegistarAlta, idComando: string) =>
    comandoComRecusa('registarAlta', entrada, idComando, (estado) =>
      estado.episodios.find((e) => e.id === entrada.episodioId)?.estado === 'alta_concluida'
        ? null
        : 'Esta alta foi entretanto anulada. Feche a janela e, se for o caso, registe-a de novo.'
    );
  const handleAnularAlta = (episodioId: string) => comandoComRecusa('anularAlta', { episodioId });

  const handleAlterarPrescricaoServidor = (episodioId: string) =>
    void comando('alterarPrescricaoServidor', { episodioId });

  const handleResolverConflito = (
    conflitoId: string,
    decisao: 'manter_servidor_anexar_registo' | 'validar_administracao_terreno'
  ) => void comando('resolverConflito', { conflitoId, decisao });

  // --- Handlers: Mapa GIS & Rotas ---
  const handleTransferirDoenteEquipa = (episodioId: string, novaEquipaId: string) =>
    void comando('transferirDoenteEquipa', { episodioId, novaEquipaId });

  const handleReordenarParagem = (episodioId: string, direcao: 'up' | 'down') =>
    void comando('reordenarParagem', { episodioId, direcao });

  const handleConfirmarPinCandidato = async (candidatoId: string, coords: Coordenadas) => {
    const r = await comando('confirmarPinCandidato', { candidatoId, coords });
    if (!r) return;
    setCandidatoAjustePinId(null);
    setActiveTab('radar');
  };

  // --- Handlers: Mala & Logística Inversa ---
  const handleToggleItemMala = (itemKey: string) =>
    void comando('toggleItemMala', { itemId: itemKey });

  const handleEntregarAmostraLab = (amostraId: string) =>
    void comando('entregarAmostraLab', { amostraId });

  const handleAvancarEstadoEquipamento = (equipamentoId: string) =>
    void comando('avancarEstadoEquipamento', { equipamentoId });

  // --- Handlers: Modo Terreno Offline-First ---
  /** Contexto do clique: hora real, rede/modo avião (auditoria) e versão da prescrição vista pela equipa. */
  const contextoTerreno = (ep: EpisodioUHD, basePrescricaoVersao = ep.prescricao.versao) => ({
    registadoEm: new Date().toISOString(),
    estadoRede: estadoRedeTerreno,
    modoAviao,
    basePrescricaoVersao,
  });

  const episodioPorId = (episodioId: string) => state.episodios.find((e) => e.id === episodioId);

  /**
   * Comando de terreno com o resultado que a vista usa para o feedback: 'ok' (confirmado pelo servidor),
   * 'em_fila' (sem rede: aplicado localmente e guardado na fila offline para reenvio) ou 'falhou' (recusado).
   */
  const comandoTerreno = async (
    nome: string,
    entrada: unknown,
    idComando = idsPorConfirmar.idPara(nome, entrada)
  ): Promise<ResultadoEnvio> => {
    const pedido: PedidoComando = { nome, entrada, idComando };
    // Sem rede (ou com ações anteriores ainda por enviar, para manter a ordem): vai direto para a fila.
    const semRede = modoAviao || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (semRede || filaOffline.tamanho(sessaoAD.perfil.id) > 0) {
      if (!(await enfileirarPedido(pedido))) return 'falhou';
      if (!semRede) void reenviarFilaOffline();
      return 'em_fila';
    }
    if (await enviarComando(pedido)) return 'ok';
    return filaOffline.itens(sessaoAD.perfil.id).some((p) => p.idComando === pedido.idComando) ? 'em_fila' : 'falhou';
  };

  /** `null` se ficou gravada ou na fila deste dispositivo. */
  const handleEscreverNota = async (ep: EpisodioUHD, texto: string): Promise<string | null> => {
    // A mesma nota, reenviada depois de uma falha, leva o mesmo identificador: não fica em duplicado.
    const chave = `${ep.id}|${texto}`;
    const envio = notaPorEnviarRef.current?.chave === chave ? notaPorEnviarRef.current : { chave, id: novoId(), entrada: contextoTerreno(ep) };
    notaPorEnviarRef.current = envio;
    const r = await comandoTerreno('escreverNota', { ...envio.entrada, episodioId: ep.id, texto }, envio.id);
    if (r === 'falhou') return 'A nota não foi gravada. Veja o aviso e tente de novo.';
    notaPorEnviarRef.current = null;
    return null;
  };

  const handleRegistarCheckIn = async (
    episodioId: string,
    modo: 'gps_geofence' | 'manual_override',
    distanciaMetros?: number
  ): Promise<ResultadoEnvio> => {
    const ep = episodioPorId(episodioId);
    if (!ep) return 'falhou';
    return comandoTerreno('registarCheckIn', { ...contextoTerreno(ep), episodioId, modo, distanciaMetros });
  };

  const handleRegistarSinaisVitais = async (
    episodioId: string,
    vitais: SinaisVitais,
    valoresConfirmados: boolean
  ): Promise<ResultadoEnvio> => {
    const ep = episodioPorId(episodioId);
    if (!ep) return 'falhou';
    return comandoTerreno('registarSinaisVitais', {
      ...contextoTerreno(ep),
      episodioId,
      vitais,
      ...(valoresConfirmados && { valoresConfirmados }),
    });
  };

  const handleRegistarAdministracao = async (
    episodioId: string,
    nota: string
  ): Promise<ResultadoEnvio> => {
    const ep = episodioPorId(episodioId);
    if (!ep) return 'falhou';
    // Só com MODO_DEMO: fora da rede HFF simula a versão em cache da prescrição (demonstração de conflitos).
    const versaoBase = versaoBasePrescricaoTerreno(ep.prescricao.versao, estadoRedeTerreno, sessaoAD.modoDemo === true);
    return comandoTerreno('registarAdministracao', { ...contextoTerreno(ep, versaoBase), episodioId, nota });
  };

  const handleRegistarColheitaSangue = async (
    episodioId: string,
    tipoAnalise: string,
    refrigerada: boolean
  ): Promise<ResultadoEnvio> => {
    const ep = episodioPorId(episodioId);
    if (!ep) return 'falhou';
    return comandoTerreno('registarColheitaSangue', {
      ...contextoTerreno(ep),
      episodioId,
      tipoAnalise,
      refrigerada,
    });
  };

  const handleRegistarAtrasoCascata = async (
    episodioId: string,
    minutos: 15 | 30 | 60
  ): Promise<ResultadoEnvio> => {
    const ep = episodioPorId(episodioId);
    if (!ep) return 'falhou';
    return comandoTerreno('registarAtrasoCascata', { ...contextoTerreno(ep), episodioId, minutos });
  };

  const handleRegistarCheckOut = async (
    episodioId: string,
    notaFinal: string,
    acaoEquipamento?: 'recolhido_viatura' | 'recolha_posterior'
  ): Promise<ResultadoEnvio> => {
    const ep = episodioPorId(episodioId);
    if (!ep) return 'falhou';
    return comandoTerreno('registarCheckOut', {
      ...contextoTerreno(ep),
      episodioId,
      notaFinal,
      acaoEquipamento,
    });
  };

  const handleRegistarMonitorizacaoVisita = async (
    registo: RegistoMonitorizacaoVisita
  ): Promise<ResultadoEnvio> => {
    const ep = episodioPorId(registo.episodioId);
    if (!ep) return 'falhou';
    return comandoTerreno('registarMonitorizacaoVisita', {
      ...contextoTerreno(ep),
      episodioId: ep.id,
      contextoOrigem: registo.contextoOrigem,
      dados: {
        ...(registo.incluiPresencial && registo.presencial ? { presencial: registo.presencial } : {}),
        ...(registo.incluiTelefonica && registo.telefonica ? { telefonica: registo.telefonica } : {}),
        observacoes: registo.observacoes,
      },
    });
  };

  /** Passa o registo para a ficha do doente que a pessoa confirmou. Só sai do dispositivo se tudo ficar entregue. */
  const handleAssociarEmergencia = async (r: RegistoEmergencia, ep: EpisodioUHD): Promise<boolean> => {
    for (const c of comandosDaEmergencia(r, ep)) {
      if ((await comandoTerreno(c.nome, c.entrada, c.idComando)) === 'falhou') return false;
    }
    return filaOffline.apagarEmergencia(r.id);
  };

  const handleAgendarVisitaNaoProgramada = (pedidoId: string) =>
    void comando('agendarVisitaNaoProgramada', { pedidoId });

  const handleResolverPedidoNaoProgramado = (pedidoId: string) =>
    void comando('resolverPedidoNaoProgramado', { pedidoId });

  const executarSincronizacaoLote = async (origem: 'automatica_rede_hff' | 'manual') => {
    // As ações feitas sem rede têm de chegar ao servidor antes de sincronizar os eventos.
    await reenviarFilaOffline();
    if (filaOffline.tamanho(sessaoAD.perfil.id) > 0) return;
    if (!stateRef.current.eventosLog.some((e) => !e.sincronizado)) return;
    const r = await comando<ResumoSincronizacao>('sincronizarEventosTerreno', {
      origem: origem === 'manual' ? 'manual' : 'automatica',
    });
    if (!r) return;
    const hora = nowHHMM();
    // Uma repetição (idComando já processado) não traz `dados`: fica só o estado.
    if (r.dados) setUltimaSincronizacaoAuto({ origem, horario: hora, ...r.dados });
  };

  const decisaoSyncHibrida = useMemo(
    () =>
      avaliarDecisaoSincronizacaoHibrida({
        estadoRede: estadoRedeTerreno,
        coordsDispositivo,
        pendentesCount: eventosOfflinePendentes.length,
        sessaoBloqueada: estadoBloqueio === 'bloqueada',
        config: state.configuracaoIT,
      }),
    [
      estadoRedeTerreno,
      coordsDispositivo,
      eventosOfflinePendentes.length,
      estadoBloqueio,
      state.configuracaoIT,
    ]
  );

  // Automatic sync when the device reaches HFF internal network (pauses safely while RGPD lock screen is active)
  useEffect(() => {
    if (!decisaoSyncHibrida.deveDispararAutoSync || autoSyncEmCursoRef.current) return;
    autoSyncEmCursoRef.current = true;
    void executarSincronizacaoLote('automatica_rede_hff').finally(() => {
      autoSyncEmCursoRef.current = false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decisaoSyncHibrida.deveDispararAutoSync]);

  const handleToggleModoAviao = () => {
    setEstadoRedeTerreno((prev) => (prev === 'offline' ? '4g_rua' : 'offline'));
  };

  const handleAplicarCenarioRedeHFF = (
    rede: EstadoRedeTerreno,
    cenario: CenarioLocalizacaoTerreno
  ) => {
    setEstadoRedeTerreno(rede);
    setCenarioLocalizacao(cenario);
    if (cenario !== 'gps_dispositivo') {
      setCoordsDispositivo(COORDS_CENARIOS_TERRENO[cenario]);
    }
  };

  const handleAtualizarGpsDispositivo = (coords: Coordenadas) => {
    setCenarioLocalizacao('gps_dispositivo');
    setCoordsDispositivo(coords);
    showToast('Localização atualizada.');
  };

  const handleLimparCacheRGPD = async () => {
    // A limpeza RGPD esvazia também a fila offline e os recusados; o ecrã volta ao estado do servidor.
    const naFila = filaOffline.tamanho();
    const recusados = filaOffline.recusados().length;
    const semDoente = filaOffline.emergencias().length;
    if (naFila + recusados + semDoente > 0) {
      const ok = window.confirm(
        `Neste dispositivo há registos por tratar: ${naFila} por enviar, ${recusados} que o servidor não aceitou e ${semDoente} de emergência sem doente confirmado. A limpeza apaga-os de vez. Continuar?`
      );
      if (!ok) return;
    }
    if (!(await filaOffline.limpar())) {
      showErro('Não foi possível limpar os dados deste dispositivo. Tente de novo ou fale com a Informática.');
      return;
    }
    atualizarContagemFila();
    void recarregarEstado();
    const concluidos = state.episodios.filter((e) => e.visitaConcluidaHoje).length;
    showToast(
      `Dados do turno limpos no dispositivo (${contar(concluidos, 'visita concluída', 'visitas concluídas')})` +
        (naFila + recusados > 0 ? `. Registos apagados: ${naFila} por enviar e ${recusados} não aceites.` : '.')
    );
  };

  const navClinica: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof Activity;
    count?: number;
  }[] = podeAcederIT
    ? [] // A Informática não vê dados de doentes.
    : [
    { id: 'radar', label: 'Radar SU', shortLabel: 'Radar', icon: Activity, count: pendentesSUCount },
    {
      id: 'camas',
      label: 'Internados UHD',
      shortLabel: 'Internados',
      icon: BedDouble,
      count:
        conflitosAbertosCount + pedidosNaoProgramadosPendentesCount > 0
          ? conflitosAbertosCount + pedidosNaoProgramadosPendentesCount
          : undefined,
    },
    { id: 'reuniao', label: 'Reunião da manhã', shortLabel: 'Reunião', icon: UsersRound },
    { id: 'mapa', label: 'Mapa e rotas', shortLabel: 'Mapa', icon: MapIcon },
    { id: 'mala', label: 'Mala e material', shortLabel: 'Mala', icon: BriefcaseMedical },
    {
      id: 'terreno',
      label: 'Modo Terreno',
      shortLabel: 'Terreno',
      icon: Smartphone,
      count: eventosOfflinePendentes.length > 0 ? eventosOfflinePendentes.length : undefined,
    },
  ];

  const navGovernacao: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof Activity;
    count?: number;
  }[] = [
    { id: 'criterios', label: 'Critérios e regras', shortLabel: 'Critérios', icon: SlidersHorizontal },
    ...(podeAcederIT
      ? []
      : [{ id: 'gestao' as const, label: 'Gestão e impacto', shortLabel: 'Gestão', icon: BarChart3 }]),
    ...(podeVerMetricas
      ? [{ id: 'metricas' as const, label: 'Métricas', shortLabel: 'Métricas', icon: Table2 }]
      : []),
  ];

  const navIT: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof Activity;
    count?: number;
  }[] = podeAcederIT
    ? [
        {
          id: 'backoffice',
          label: 'Backoffice IT',
          shortLabel: 'Informática',
          icon: Server,
        },
      ]
    : [];

  const allNavItems = [...navClinica, ...navGovernacao, ...navIT];
  // No telemóvel cabem quatro ecrãs com folga; os outros estão em «Mais».
  const mobileNavItems = podeAcederIT
    ? [...navIT, ...navGovernacao]
    : navClinica.filter((n) => ['radar', 'camas', 'reuniao', 'terreno'].includes(n.id));

  const activeNav = allNavItems.find((n) => n.id === activeTab) ?? allNavItems[0];

  const renderSidebarItem = (
    item: (typeof allNavItems)[number],
    docked: boolean
  ) => {
    const Icon = item.icon;
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          setActiveTab(item.id);
          setMobileNavOpen(false);
        }}
        aria-current={active ? 'page' : undefined}
        title={docked ? item.label : undefined}
        className={`relative w-full flex items-center ${
          docked ? 'justify-center px-2' : 'justify-between gap-2 px-3'
        } min-h-[40px] max-lg:min-h-[44px] py-2 text-sm rounded-[var(--eds-shape-small)] border transition-colors whitespace-nowrap cursor-pointer ${
          active
            ? 'bg-[var(--eds-navigation-selected)] border-[var(--eds-border-container-selected)] text-[var(--eds-text-icon-default)] font-semibold'
            : 'bg-transparent border-transparent text-[var(--eds-text-icon-default)] font-normal hover:bg-[var(--eds-state-hovered-alt-neutral)]'
        }`}
      >
        <span className="inline-flex items-center gap-2.5 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 ${
              active ? 'text-[var(--eds-navigation-active)]' : 'text-[var(--eds-text-icon-label)]'
            }`}
            aria-hidden="true"
          />
          {!docked && <span className="truncate">{item.label}</span>}
        </span>
        {!docked && item.count !== undefined && (
          <span
            className={`ml-2 px-1.5 py-0.5 rounded-[var(--eds-shape-small)] font-mono-tabular text-xs font-semibold ${
              active
                ? 'bg-[var(--eds-navigation-active)] text-[var(--eds-text-icon-inverse)]'
                : 'bg-[var(--eds-background-fill-04)] text-[var(--eds-text-icon-label)]'
            }`}
          >
            {item.count}
          </span>
        )}
        {docked && item.count !== undefined && (
          <span
            aria-label={`${item.count} pendentes`}
            className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--eds-navigation-active)] text-[var(--eds-text-icon-inverse)] font-mono-tabular text-xs font-bold flex items-center justify-center"
          >
            {item.count}
          </span>
        )}
      </button>
    );
  };

  const grupoPrincipalAD =
    perfilAtivo.gruposAD[perfilAtivo.gruposAD.length - 1]?.split(',')[0] ?? 'AD';

  const isSessaoBloqueada = estadoBloqueio === 'bloqueada';

  const initials = perfilAtivo.nome
    .split(' ')
    .filter((w) => w.length > 2 && !w.endsWith('.'))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const roleDisplayLabel = perfilAtivo.podeAcederBackoffice
    ? 'Informática Hospitalar (IT)'
    : perfilAtivo.podeEditarPolitica
      ? 'Direção Clínica UHD'
      : perfilAtivo.cargo;

  return (
    <>
      <div
        className="min-h-screen bg-[var(--eds-background-fill-02)] text-[var(--eds-text-icon-default)] flex flex-col"
        aria-hidden={isSessaoBloqueada}
        inert={isSessaoBloqueada}
      >
        {/* Official EDS 2.0 Global Masthead (Skinny 48px — sticky full width at top of every screen) */}
        <header
          className={`sticky top-0 z-40 h-12 bg-[var(--eds-navigation-background)] border-b border-[var(--eds-border-subtle-divider)] px-3 sm:px-4 flex items-center justify-between gap-3 ${sessaoAD.modoDemo ? BARRA_TREINO : ''}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {/* Desktop Side Nav Collapse/Expand + Mobile Drawer Toggle */}
            <button
              type="button"
              onClick={() => setSideNavCollapsed((prev) => !prev)}
              aria-label={sideNavCollapsed ? 'Expandir navegação lateral' : 'Recolher navegação lateral'}
              aria-expanded={!sideNavCollapsed}
              className="hidden lg:inline-flex w-9 h-9 items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] transition-colors shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Institutional ULS/SNS Brand Mark + Product Title (16px EDS clear rhythm) */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                aria-hidden="true"
                className="w-7 h-7 rounded-[var(--eds-shape-small)] bg-[var(--eds-button-primary)] text-[var(--eds-text-icon-inverse)] font-bold text-xs hidden sm:flex items-center justify-center shrink-0"
              >
                UHD
              </div>
              <span className="hidden sm:inline text-base font-bold text-[var(--eds-text-icon-default)] whitespace-nowrap">
                UHD Amadora-Sintra
              </span>
              {sessaoAD.modoDemo && <MarcaTreino />}
            </div>

            <span
              aria-hidden="true"
              className="hidden lg:inline-block h-5 w-px bg-[var(--eds-border-subtle-divider)] shrink-0"
            />

            {/* O título do ecrã é o único h1, em todos os tamanhos. */}
            <div className="flex items-center gap-1.5 text-sm min-w-0">
              <span className="hidden lg:inline text-[var(--eds-text-icon-label)] whitespace-nowrap">
                {activeTab === 'backoffice' ? 'Informática' : 'Coordenação UHD'}
              </span>
              <span aria-hidden="true" className="hidden lg:inline text-[var(--eds-text-icon-hint)]">/</span>
              <h1 className="!text-sm !leading-5 font-semibold text-[var(--eds-text-icon-default)] truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          {/* Masthead Utilities (EDS Utility Sequence: Primary Mode Action -> User -> Lock -> Sign out) */}
          <div className="flex items-center gap-2 shrink-0">
            {!podeAcederIT && (
              <IndicadorRede
                semRede={modoAviao || semLigacao || servidorInacessivel}
                pedidos={filaDoUtilizador}
                episodios={state.episodios}
                cifrado={filaOffline.cifrado}
                ilegiveis={filaOffline.ilegiveis}
                cofreIndisponivel={cofreIndisponivel}
                onEnviar={() => void reenviarFilaOffline()}
              />
            )}
            <span
              aria-hidden="true"
              className="hidden md:inline-block h-5 w-px bg-[var(--eds-border-subtle-divider)] mx-0.5"
            />

            <div className="hidden md:flex items-center gap-2">
              <div
                aria-hidden="true"
                className="w-7 h-7 rounded-full bg-[var(--eds-background-selected)] border border-[var(--eds-border-container-selected)] text-[var(--eds-navigation-active)] text-xs font-bold flex items-center justify-center shrink-0"
              >
                {initials || 'UH'}
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-xs font-semibold text-[var(--eds-text-icon-default)] whitespace-nowrap">
                  {perfilAtivo.nome}
                </span>
                <span className="text-xs text-[var(--eds-text-icon-label)] whitespace-nowrap">
                  {roleDisplayLabel}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleBloquearSessaoAgora('bloqueio_manual')}
              aria-label="Bloquear ecrã"
              title="Bloquear ecrã"
              className="w-8 h-8 max-lg:w-11 max-lg:h-11 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </button>

            <EdsButton
              variant="ghost"
              size="sm"
              onClick={handleTerminarSessao}
              aria-label="Terminar sessão"
              className="max-lg:!hidden !px-2.5"
            >
              <LogOut className="w-4 h-4" />
              Sair
            </EdsButton>
          </div>
        </header>

        {/* Body Shell: Official EDS Side Navigation directly below Masthead + Main Content */}
        <div className="flex-1 flex min-h-0 relative">
          {/* Mobile Overlay Side Navigation Drawer (EDS Responsive Spec) */}
          {mobileNavOpen && (
            <div className="lg:hidden fixed inset-0 top-12 z-40 flex">
              <div
                className="fixed inset-0 top-12 bg-[var(--eds-overlay-screen)]"
                onClick={() => setMobileNavOpen(false)}
                aria-hidden="true"
              />
              <aside
                aria-label="Navegação lateral móvel"
                className="relative z-10 w-[264px] max-w-[82vw] bg-[var(--eds-navigation-background)] border-r border-[var(--eds-border-subtle-divider)] flex flex-col shadow-[var(--eds-level-04)]"
              >
                <div className="pl-5 pr-2 py-1 border-b border-[var(--eds-border-subtle-divider)] flex items-center justify-between">
                  <span className="text-sm font-bold">Menu</span>
                  <button
                    type="button"
                    autoFocus
                    onClick={() => setMobileNavOpen(false)}
                    aria-label="Fechar menu"
                    className="w-11 h-11 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] cursor-pointer"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>
                <nav aria-label="Menu principal móvel" className="flex-1 p-2.5 space-y-4 overflow-y-auto">
                  <div className={navClinica.length > 0 ? 'space-y-1' : 'hidden'}>
                    <div className="px-3 pb-1 text-xs font-semibold text-[var(--eds-text-icon-label)]">
                      Doentes
                    </div>
                    {navClinica.map((item) => renderSidebarItem(item, false))}
                  </div>
                  <div className="space-y-1 pt-2 border-t border-[var(--eds-border-subtle-divider)]">
                    <div className="px-3 pb-1 text-xs font-semibold text-[var(--eds-text-icon-label)]">
                      Regras e resultados
                    </div>
                    {navGovernacao.map((item) => renderSidebarItem(item, false))}
                  </div>
                  {navIT.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-[var(--eds-border-subtle-divider)]">
                      <div className="px-3 pb-1 text-xs font-semibold text-[var(--eds-navigation-active)]">
                        Informática
                      </div>
                      {navIT.map((item) => renderSidebarItem(item, false))}
                    </div>
                  )}
                </nav>
                <div className="p-3 border-t border-[var(--eds-border-subtle-divider)] space-y-2">
                  <div className="text-xs">
                    <div className="font-semibold text-[var(--eds-text-icon-default)] truncate">
                      {perfilAtivo.nome}
                    </div>
                    <div className="text-[var(--eds-text-icon-label)] truncate">
                      {roleDisplayLabel}
                    </div>
                  </div>
                  <EdsButton
                    variant="neutral"
                    size="sm"
                    onClick={() => {
                      setMobileNavOpen(false);
                      handleTerminarSessao();
                    }}
                    className="w-full"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    Sair
                  </EdsButton>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[var(--eds-text-icon-label)]">Claro ou escuro</span>
                    <EdsThemeToggle theme={themeMode} onChange={setThemeMode} />
                  </div>
                </div>
              </aside>
            </div>
          )}

          {/* Official EDS Desktop Side Navigation (248px Persistent / 56px Docked) */}
          <aside
            aria-label="Navegação lateral"
            className={`hidden lg:flex lg:flex-col shrink-0 bg-[var(--eds-navigation-background)] border-r border-[var(--eds-border-subtle-divider)] sticky top-12 h-[calc(100vh-3rem)] transition-[width] duration-150 ${
              sideNavCollapsed ? 'w-14' : 'w-[248px]'
            }`}
          >
            <nav
              aria-label="Navegação principal"
              className="flex-1 p-2 space-y-4 overflow-y-auto"
            >
              <div className={navClinica.length > 0 ? 'space-y-1' : 'hidden'}>
                {!sideNavCollapsed && (
                  <div className="px-3 pt-1 pb-0.5 text-xs font-semibold text-[var(--eds-text-icon-label)]">
                    Doentes
                  </div>
                )}
                {navClinica.map((item) => renderSidebarItem(item, sideNavCollapsed))}
              </div>

              <div className="space-y-1 pt-2 border-t border-[var(--eds-border-subtle-divider)]">
                {!sideNavCollapsed && (
                  <div className="px-3 pt-1 pb-0.5 text-xs font-semibold text-[var(--eds-text-icon-label)]">
                    Regras e resultados
                  </div>
                )}
                {navGovernacao.map((item) => renderSidebarItem(item, sideNavCollapsed))}
              </div>

              {navIT.length > 0 && (
                <div className="space-y-1 pt-2 border-t border-[var(--eds-border-subtle-divider)]">
                  {!sideNavCollapsed && (
                    <div className="px-3 pt-1 pb-0.5 text-xs font-semibold text-[var(--eds-navigation-active)]">
                      Informática
                    </div>
                  )}
                  {navIT.map((item) => renderSidebarItem(item, sideNavCollapsed))}
                </div>
              )}
            </nav>

            {/* Bottom Pinned Navigation Utility & User Identity */}
            <div className="p-2.5 border-t border-[var(--eds-border-subtle-divider)] space-y-2">
              {perfilAtivo.podeAcederBackoffice && !sideNavCollapsed && (
                <div className="px-1 font-mono-tabular text-xs text-[var(--eds-text-icon-label)] truncate">
                  {grupoPrincipalAD} · bloqueia aos {politicaTimeoutAtiva.limiteMinutos} min
                </div>
              )}
              <div className={`flex items-center ${sideNavCollapsed ? 'justify-center' : 'justify-between px-1'}`}>
                {!sideNavCollapsed && (
                  <span className="text-xs text-[var(--eds-text-icon-label)]">Claro ou escuro</span>
                )}
                <EdsThemeToggle theme={themeMode} onChange={setThemeMode} compact={sideNavCollapsed} />
              </div>
            </div>
          </aside>

          {/* Main Workspace Canvas */}
          <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
            {/* Live EDS System Notification Feedback */}
            {notificacao && (
              <div
                className={
                  notificacao.erro
                    ? 'px-4 sm:px-6 pt-4 max-w-[1440px] w-full mx-auto sticky top-12 z-30'
                    : // Por cima do conteúdo: quando sai, nada muda de sítio debaixo do dedo.
                      'fixed z-30 top-14 inset-x-3 sm:left-auto sm:right-6 sm:w-[26rem]'
                }
              >
                <EdsSystemNotification
                  severity={notificacao.erro ? 'error' : 'info'}
                  className="shadow-[var(--eds-level-03)]"
                  onDismiss={() => setNotificacao(null)}
                >
                  {notificacao.texto}
                </EdsSystemNotification>
              </div>
            )}

            {alertasPorEnviar(filaDoUtilizador).length > 0 && (
              <div className="px-4 sm:px-6 pt-4 sticky top-12 z-20">
                <AlertaPorEnviar
                  quantos={alertasPorEnviar(filaDoUtilizador).length}
                  telefone={state.configuracaoIT.telefoneCoordenacao}
                />
              </div>
            )}
            {!podeAcederIT && (
              <EmergenciasPorAssociar
                emergencias={emergencias}
                episodios={state.episodios}
                mecanografico={perfilAtivo.numeroMecanografico}
                onAssociar={handleAssociarEmergencia}
                onDescartar={(id) => filaOffline.apagarEmergencia(id)}
              />
            )}

            {/* Active View Canvas */}
            <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'radar' && (
            <RadarSUView
              perfilAtivo={perfilAtivo}
              candidatos={state.candidatos}
              episodios={state.episodios}
              equipas={state.equipas}
              avaliacoesUHD={state.avaliacoesUHD}
              politicaAtiva={state.politicaElegibilidade}
              capacidadeMaximaCamas={CAPACIDADE_MAX_CAMAS}
              fatorTransito={fatorTransito}
              onAtualizarCandidato={handleAtualizarCandidato}
              onSubmeterAvaliacaoUHD={handleSubmeterAvaliacaoUHD}
              onAbrirMapaAjustePin={(id) => {
                setCandidatoAjustePinId(id);
                setActiveTab('mapa');
              }}
              onAbrirCriterios={() => setActiveTab('criterios')}
            />
          )}

          {activeTab === 'camas' && (
            <CamasCapacidadeView
              perfilAtivo={perfilAtivo}
              fatorTransito={fatorTransito}
              episodios={state.episodios}
              equipas={state.equipas}
              conflitos={state.conflitos}
              monitorizacoes={state.monitorizacoes}
              avaliacoesUHD={state.avaliacoesUHD}
              pedidosNaoProgramados={state.pedidosNaoProgramados}
              capacidadeMaximaCamas={CAPACIDADE_MAX_CAMAS}
              onToggleEquipaAtiva={handleToggleEquipaAtiva}
              onReotimizarEquipasAtivas={handleOtimizarRotas}
              onResolverLoneWorker={handleResolverLoneWorker}
              onRegistarAlta={handleRegistarAlta}
              onAnularAlta={handleAnularAlta}
              onSessaoExpirada={marcarSessaoExpirada}
              sessaoExpirada={sessaoExpirada || isSessaoBloqueada}
              onAlterarPrescricaoServidor={sessaoAD.modoDemo ? handleAlterarPrescricaoServidor : undefined}
              onResolverConflito={handleResolverConflito}
              onRegistarMonitorizacaoVisita={handleRegistarMonitorizacaoVisita}
              onAgendarVisitaNaoProgramada={handleAgendarVisitaNaoProgramada}
              onResolverPedidoNaoProgramado={handleResolverPedidoNaoProgramado}
              tarefas={state.tarefas}
              transportes={state.transportes}
              telefoneCoordenacao={state.configuracaoIT.telefoneCoordenacao}
              onEnviarFicha={comandoComRecusa}
              onEscreverNota={handleEscreverNota}
              onAbrirModoTerreno={(epId) => {
                setEpisodioFocoTerrenoId(epId);
                setActiveTab('terreno');
              }}
            />
          )}

          {activeTab === 'reuniao' && (
            <ReuniaoView
              perfil={perfilAtivo}
              episodios={state.episodios}
              equipas={state.equipas}
              reunioes={state.reunioes}
              tarefas={state.tarefas}
              transportes={state.transportes}
              candidatosPendentes={state.candidatos.filter((c) => c.estadoTriagem === 'pendente').length}
              capacidade={CAPACIDADE_MAX_CAMAS}
              telefone={state.configuracaoIT.telefoneCoordenacao}
              sessaoExpirada={sessaoExpirada || isSessaoBloqueada}
              onSessaoExpirada={marcarSessaoExpirada}
              enviar={comandoComRecusa}
            />
          )}

          {activeTab === 'mapa' && (
            <MapaRotasView
              episodios={state.episodios}
              candidatos={state.candidatos}
              equipas={state.equipas}
              fatorTransito={fatorTransito}
              ultimoResultadoOtimizacao={ultimoOtimizacao}
              candidatoAjustePinId={candidatoAjustePinId}
              onChangeFatorTransito={setFatorTransito}
              onOtimizarRotas={handleOtimizarRotas}
              onTransferirDoenteEquipa={handleTransferirDoenteEquipa}
              onReordenarParagem={handleReordenarParagem}
              onConfirmarPinCandidato={handleConfirmarPinCandidato}
              onCancelarAjustePin={() => setCandidatoAjustePinId(null)}
            />
          )}

          {activeTab === 'mala' && (
            <MalaLogisticaView
              equipas={state.equipas}
              episodios={state.episodios}
              amostras={state.amostras}
              equipamentos={state.equipamentos}
              malaCheckedIds={state.malaCheckedIds}
              onToggleItemMala={handleToggleItemMala}
              onEntregarAmostraLab={handleEntregarAmostraLab}
              onAvancarEstadoEquipamento={handleAvancarEstadoEquipamento}
            />
          )}

          {activeTab === 'terreno' && (
            <CartaoPin
              utilizadorId={perfilAtivo.id}
              temPin={sessaoAD.temPin === true}
              onDefinido={() => setSessaoAD((s) => ({ ...s, temPin: true, pinEsgotado: false }))}
            />
          )}

          {activeTab === 'terreno' && (
            <ModoTerrenoView
              perfilAtivo={perfilAtivo}
              fatorTransito={fatorTransito}
              equipas={state.equipas}
              episodios={state.episodios}
              equipamentos={state.equipamentos}
              monitorizacoes={state.monitorizacoes}
              eventosOfflinePendentes={eventosOfflinePendentes}
              filaOfflineCount={filaOfflineCount}
              recusadosOffline={recusadosDescritos}
              onDispensarRecusado={(id) => {
                void filaOffline.dispensarRecusado(id);
                atualizarContagemFila();
              }}
              conflitosAbertosCount={conflitosAbertosCount}
              modoAviao={modoAviao}
              estadoRedeTerreno={estadoRedeTerreno}
              cenarioLocalizacao={cenarioLocalizacao}
              coordsDispositivo={coordsDispositivo}
              configuracaoIT={state.configuracaoIT}
              modoDemo={sessaoAD.modoDemo === true}
              ultimaSincronizacaoAuto={ultimaSincronizacaoAuto}
              episodioFocoId={episodioFocoTerrenoId}
              timeoutTerrenoPinMinutos={state.configuracaoIT.timeoutTerrenoPinMinutos}
              onToggleModoAviao={handleToggleModoAviao}
              onAplicarCenarioRedeHFF={handleAplicarCenarioRedeHFF}
              onAtualizarGpsDispositivo={handleAtualizarGpsDispositivo}
              onDispensarResultadoSync={() => setUltimaSincronizacaoAuto(null)}
              onAbrirConflitosCamas={() => setActiveTab('camas')}
              onSincronizarLote={() => void executarSincronizacaoLote('manual')}
              onLimparCacheRGPD={handleLimparCacheRGPD}
              onBloquearTerrenoPin={() => handleBloquearSessaoAgora('inatividade_terreno')}
              onRegistarCheckIn={handleRegistarCheckIn}
              onRegistarSinaisVitais={handleRegistarSinaisVitais}
              onRegistarAdministracao={handleRegistarAdministracao}
              onRegistarColheitaSangue={handleRegistarColheitaSangue}
              onRegistarAtrasoCascata={handleRegistarAtrasoCascata}
              onEscreverNota={handleEscreverNota}
              onEnviarFicha={comandoComRecusa}
              onRegistarMonitorizacaoVisita={handleRegistarMonitorizacaoVisita}
              onRegistarCheckOut={handleRegistarCheckOut}
            />
          )}

          {activeTab === 'criterios' && (
            <CriteriosPoliticaView
              politicaAtiva={state.politicaElegibilidade}
              auditoria={state.auditoriaPolitica}
              perfilAtivo={perfilAtivo}
              onTerminarSessao={handleTerminarSessao}
              onPublicarPolitica={handlePublicarPolitica}
            />
          )}

          {activeTab === 'gestao' && (
            <GestaoImpactoView
              episodios={state.episodios}
              candidatos={state.candidatos}
              recusas={state.recusas}
              monitorizacoes={state.monitorizacoes}
              pedidosNaoProgramados={state.pedidosNaoProgramados}
              kmPoupadosHoje={state.kmPoupadosHoje}
              politicaAtiva={state.politicaElegibilidade}
            />
          )}

          {activeTab === 'metricas' && podeVerMetricas && (
            <MetricasView
              perfilId={perfilAtivo.id}
              enviar={comandoComRecusa} onSessaoExpirada={marcarSessaoExpirada} sessaoExpirada={sessaoExpirada || isSessaoBloqueada} />
          )}

          {activeTab === 'backoffice' && (
            <BackofficeITView
              perfilAtivo={perfilAtivo}
              candidatos={state.candidatos}
              politicaAtiva={state.politicaElegibilidade}
              auditoriaPolitica={state.auditoriaPolitica}
              eventosLog={state.eventosLog}
              conflitos={state.conflitos}
              configuracaoIT={state.configuracaoIT}
              onTerminarSessao={handleTerminarSessao}
              onVoltarRadar={() => setActiveTab('radar')}
              onGerarHL7={handleGerarHL7}
              onSimularRegressoSU={handleSimularRegressoSU}
              onGuardarConfiguracaoIT={handleGuardarConfiguracaoIT}
              modoDemo={sessaoAD.modoDemo === true}
              onReporDadosPiloto={handleReporDadosPiloto}
              onSimularAvisoTimeout={handleSimularAvisoTimeout}
              onBloquearSessaoAgora={() => handleBloquearSessaoAgora('bloqueio_manual')}
            />
          )}
            </main>
          </div>
        </div>

        {/* Mobile Bottom Tab Bar (56px + 48px Masthead = 104px / 844px = 12.3% <= 15% cap) */}
        <nav
          aria-label="Navegação móvel"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--eds-navigation-background)] border-t border-[var(--eds-border-subtle-divider)] grid grid-flow-col auto-cols-fr h-14"
        >
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--eds-navigation-active)] font-semibold'
                    : 'text-[var(--eds-text-icon-label)]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-2 h-0.5 bg-[var(--eds-navigation-active)]"
                  />
                )}
                <Icon className="w-5 h-5" />
                <span className="text-xs leading-none truncate max-w-full px-0.5">
                  {item.shortLabel}
                </span>
                {item.count !== undefined && item.count > 0 && (
                  <span
                    aria-label={`${item.count} pendentes`}
                    className="absolute top-1 left-1/2 ml-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--eds-navigation-active)] text-[var(--eds-text-icon-inverse)] font-mono-tabular text-xs leading-[18px] font-bold text-center"
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Mais ecrãs e opções"
            aria-expanded={mobileNavOpen}
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] cursor-pointer ${
              mobileNavItems.some((n) => n.id === activeTab)
                ? 'text-[var(--eds-text-icon-label)]'
                : 'text-[var(--eds-navigation-active)] font-semibold'
            }`}
          >
            <Ellipsis className="w-5 h-5" aria-hidden="true" />
            <span className="text-xs leading-none">Mais</span>
          </button>
        </nav>
      </div>

      <SessionTimeoutOverlay
        estado={estadoBloqueio}
        sessaoExpirada={sessaoExpirada}
        segundosRestantes={segundosRestantesTimeout}
        motivoBloqueio={motivoBloqueio}
        politicaAtiva={politicaTimeoutAtiva}
        perfilAtivo={perfilAtivo}
        temPin={sessaoAD.temPin === true}
        pinEsgotado={sessaoAD.pinEsgotado === true}
        modoAviao={modoAviao}
        onSessaoExpirada={marcarSessaoExpirada}
        onContinuarSessao={reiniciarTemporizadorAtividade}
        onBloquearAgora={() => handleBloquearSessaoAgora('bloqueio_manual')}
        onDesbloqueado={handleDesbloqueadoSessao}
        onTerminarSessao={handleTerminarSessao}
      />
    </>
  );
}
