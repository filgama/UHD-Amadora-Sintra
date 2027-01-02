import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Table2,
  BedDouble,
  BriefcaseMedical,
  Loader2,
  Lock,
  LogOut,
  Map as MapIcon,
  Menu,
  RefreshCw,
  Server,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  CandidatoSU,
  CenarioLocalizacaoTerreno,
  ConfiguracaoIntegracaoIT,
  Coordenadas,
  EpisodioUHD,
  EstadoBloqueioSessao,
  EstadoEquipamento,
  EstadoRedeTerreno,
  ModoBloqueio,
  MotivoBloqueioSessao,
  PoliticaElegibilidade,
  RascunhoAvaliacaoUHD,
  RascunhoMonitorizacaoVisita,
  RegistoMonitorizacaoVisita,
  ResultadoEnvio,
  ResultadoSincronizacaoAuto,
  SessaoAD,
  SinaisVitais,
} from './types/uhd';
import type { EstadoDominio as PersistedState, ResultadoComando } from '../shared/estado';
import { ErroComando } from '../shared/estado';
import { criarFilaOffline, type FilaOffline, type PedidoFila, type PedidoRecusado } from './api/filaOffline';
import { aplicarPedidoLocal, descreverRecusado, reaplicarFila } from './api/aplicacaoLocal';
import {
  ErroApi,
  executarComando,
  gerarIdComando,
  obterEstado,
  obterSessao,
  terminarSessao,
} from './api/cliente';
import { apagarMarcaBloqueio, bloquearSessao, lerMarcaBloqueio } from './api/bloqueio';
import { calcularAlteracoes, entradaAtualizarCandidato } from './api/alteracoesRegisto';
import { versaoBasePrescricaoTerreno } from './api/versaoPrescricaoTerreno';
import { CAPACIDADE_MAX_CAMAS } from '../shared/constantes';
import type { EntradaRegistarAlta } from './dominio/comandos/alta';
import type { ResumoSincronizacao } from './dominio/comandos/terreno';
import type { ResumoOtimizacao } from './dominio/comandos/rotas';
import { equipaPorContactar } from './dominio/internados';
import { textoPorGravar, type RascunhosAvaliacao } from './dominio/rascunhosAvaliacao';
import { alterarRascunhos, doentesPorGravar, type RascunhosVisita } from './dominio/visitaAtiva';
import { CONFIG_INTEGRACAO_IT_BASE, podeAcederBackofficeIT } from './engine/policyPermissions';
import {
  avaliarDecisaoSincronizacaoHibrida,
  COORDS_CENARIOS_TERRENO,
} from './engine/hospitalSync';
import {
  avaliarEstadoInatividade,
  resolverPoliticaTimeoutAtiva,
} from './engine/sessionTimeout';
import { LoginADView } from './components/LoginADView';
import { RadarSUView } from './components/RadarSUView';
import { CamasCapacidadeView } from './components/CamasCapacidadeView';
import { MapaRotasView } from './components/MapaRotasView';
import { MalaLogisticaView } from './components/MalaLogisticaView';
import { ModoTerrenoView } from './components/ModoTerrenoView';
import { CriteriosPoliticaView } from './components/CriteriosPoliticaView';
import { GestaoImpactoView } from './components/GestaoImpactoView';
import { MetricasView } from './components/MetricasView';
import { BackofficeITView } from './components/BackofficeITView';
import { SessionTimeoutOverlay } from './components/SessionTimeoutOverlay';
import {
  EdsButton,
  EdsSystemNotification,
  EdsThemeToggle,
  type EdsThemeMode,
} from './components/eds/EdsPrimitives';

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
  | 'mapa'
  | 'mala'
  | 'terreno'
  | 'criterios'
  | 'gestao'
  | 'metricas'
  | 'backoffice';

interface Aviso {
  texto: string;
  tipo: 'success' | 'info' | 'error';
}
/** Os avisos de sucesso e de informação saem sozinhos; os erros ficam até serem fechados. */
const DURACAO_AVISO_MS = 6_000;

/** Atualização periódica do estado partilhado (além do regresso ao separador). */
const INTERVALO_POLLING_MS = 20_000;

/** Fila dos comandos de terreno feitos sem rede (localStorage; indisponível fora do browser). */
const filaOffline: FilaOffline | null =
  typeof window !== 'undefined' && window.localStorage ? criarFilaOffline(window.localStorage) : null;

/** Comandos de terreno que se podem guardar na fila offline (os que devolvem `ResultadoEnvio`). */
const COMANDOS_FILAVEIS = new Set([
  'registarCheckIn',
  'registarSinaisVitais',
  'registarAdministracao',
  'registarColheitaSangue',
  'registarAtrasoCascata',
  'registarCheckOut',
  'registarMonitorizacaoVisita',
]);

/** Estado do servidor + a fila offline do utilizador por cima. */
const comFila = (estado: PersistedState, perfil: SessaoAD['perfil']): PersistedState =>
  reaplicarFila(estado, filaOffline?.itens(perfil.id) ?? [], perfil);

const MSG_CONFLITO = 'Este registo foi alterado por outro utilizador. Os dados foram atualizados.';
const MSG_REDE =
  'Sem ligação ao servidor: o registo não foi enviado. Os dados do formulário foram mantidos — tente novamente quando houver rede.';

function nowHHMM(): string {
  return new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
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
  | { tipo: 'bloqueada'; sessao: SessaoAD; modo: ModoBloqueio }
  | { tipo: 'erro'; sessao: SessaoAD | null }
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

  const carregar = useCallback(async (sessaoConhecida: SessaoAD | null, mensagemInicial?: string) => {
    setFase({ tipo: 'a_carregar', sessao: sessaoConhecida });
    let sessao = sessaoConhecida;
    try {
      sessao ??= await obterSessao();
      if (!sessao) {
        setFase({ tipo: 'login' });
        return;
      }
      // Entrar ou desbloquear dá a sessão por conhecida; ao recarregar a página, o bloqueio mantém-se.
      if (sessaoConhecida) {
        apagarMarcaBloqueio();
      } else {
        const modo = sessao.bloqueio ?? lerMarcaBloqueio(sessao.perfil.id);
        if (modo) {
          if (!sessao.bloqueio) void bloquearSessao(sessao.perfil.id, modo);
          setFase({ tipo: 'bloqueada', sessao, modo });
          return;
        }
      }
      const estado = await obterEstado();
      setFase({ tipo: 'pronto', sessao, estado, mensagemInicial });
    } catch (e) {
      if (e instanceof ErroApi && e.estado === 401) {
        setFase({ tipo: 'login' });
        return;
      }
      // Bloqueada entretanto noutro separador.
      if (sessao && e instanceof ErroApi && e.estado === 423) {
        setFase({ tipo: 'bloqueada', sessao, modo: 'clinico' });
        return;
      }
      setFase({ tipo: 'erro', sessao: sessaoConhecida });
    }
  }, []);

  useEffect(() => {
    void carregar(null);
  }, [carregar]);

  if (fase.tipo === 'login') {
    return (
      <LoginADView
        themeMode={themeMode}
        onChangeThemeMode={setThemeMode}
        onAutenticado={(sessao) => void carregar(sessao, `Bem-vindo(a), ${sessao.perfil.nome}.`)}
      />
    );
  }

  if (fase.tipo === 'bloqueada') {
    const { sessao, modo } = fase;
    return (
      <SessionTimeoutOverlay
        estado="bloqueada"
        aposRecarregar
        segundosRestantes={0}
        motivoBloqueio="bloqueio_manual"
        politicaAtiva={resolverPoliticaTimeoutAtiva(sessao.perfil, modo === 'terreno', CONFIG_INTEGRACAO_IT_BASE)}
        perfilAtivo={sessao.perfil}
        configuracaoIT={CONFIG_INTEGRACAO_IT_BASE}
        modoAviao={false}
        onContinuarSessao={() => undefined}
        onBloquearAgora={() => undefined}
        onDesbloqueado={(_metodo, nova) => void carregar(nova ?? sessao)}
        onTerminarSessao={() => {
          void terminarSessao()
            .catch(() => undefined) // Sem rede ou já expirada: o servidor expira-a sozinho.
            .then(() => setFase({ tipo: 'login' }));
        }}
      />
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
        onSessaoTerminada={() => setFase({ tipo: 'login' })}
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
    () => filaOffline?.recusados(sessaoInicial.perfil.id) ?? []
  );
  const [filaOfflineCount, setFilaOfflineCount] = useState<number>(
    () => filaOffline?.tamanho(sessaoInicial.perfil.id) ?? 0
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    podeAcederBackofficeIT(sessaoInicial.perfil) ? 'backoffice' : 'camas'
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
  /** Por gravar no Modo Terreno: mantêm-se ao mudar de doente ou de ecrã, até ao fim da sessão. */
  const [rascunhosVisita, setRascunhosVisita] = useState<RascunhosVisita>({});
  const rascunhosMonitorizacaoRef = useRef(new Map<string, RascunhoMonitorizacaoVisita>());
  /** Muda a cada limpeza do dispositivo, para os formulários abertos começarem de novo. */
  const rascunhosAvaliacaoRef = useRef<RascunhosAvaliacao>(new Map());
  const [limpezas, setLimpezas] = useState(0);
  /** Registos à espera do servidor, pelo id do que mudam: o botão fica desativado e o segundo clique não conta. */
  const [emCurso, setEmCurso] = useState<ReadonlySet<string>>(new Set());
  const emCursoRef = useRef(new Set<string>());
  /** Hora da última leitura boa quando as seguintes falharam; `null` com tudo em dia. */
  const [semAtualizarDesde, setSemAtualizarDesde] = useState<Date | null>(null);
  const ultimaLeituraBoaRef = useRef(new Date());
  /** Ecrã a que se volta ao sair do Modo Terreno. */
  const ecraAnteriorRef = useRef<ActiveTab>('camas');
  if (activeTab !== 'terreno') ecraAnteriorRef.current = activeTab;
  const [episodioFocoTerrenoId, setEpisodioFocoTerrenoId] = useState<string | null>(null);
  const [candidatoAjustePinId, setCandidatoAjustePinId] = useState<string | null>(null);
  const [ultimoOtimizacao, setUltimoOtimizacao] = useState<{
    kmPoupados: number;
    minutosPoupados: number;
  } | null>(null);
  const [notificacao, setNotificacao] = useState<Aviso | null>(
    mensagemInicial ? { texto: mensagemInicial, tipo: 'info' } : null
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
  /** Comandos recusados com 401 ou 423, repetidos (mesmo idComando) depois do desbloqueio. */
  const pendentesRef = useRef<ComandoPendente[]>([]);
  /** Estado mais recente (também o acabado de chegar de um comando, antes de o React voltar a renderizar). */
  const stateRef = useRef(state);
  stateRef.current = state;
  /** Envios de edição em curso por candidato (série). */
  const filaCandidatoRef = useRef(new Map<string, Promise<void>>());
  const autoSyncEmCursoRef = useRef(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeTab]);

  const showToast = (texto: string, tipo: Aviso['tipo'] = 'info') => setNotificacao({ texto, tipo });
  useEffect(() => {
    // Com o ecrã bloqueado o aviso não se vê: a contagem começa depois.
    if (!notificacao || notificacao.tipo === 'error' || estadoBloqueio === 'bloqueada') return;
    const id = window.setTimeout(() => setNotificacao(null), DURACAO_AVISO_MS);
    return () => window.clearTimeout(id);
  }, [notificacao, estadoBloqueio]);

  const atualizarContagemFila = () => {
    setFilaOfflineCount(filaOffline?.tamanho(sessaoAD.perfil.id) ?? 0);
    setRecusadosOffline(filaOffline?.recusados(sessaoAD.perfil.id) ?? []);
  };

  /** Estado vindo do servidor (com as ações ainda na fila offline por cima). */
  const aplicarEstadoServidor = (estado: PersistedState) => {
    const completo = comFila(estado, sessaoAD.perfil);
    geracaoEstadoRef.current += 1;
    stateRef.current = completo;
    setState(completo);
    marcarLeituraBoa();
  };

  const marcarLeituraBoa = () => {
    ultimaLeituraBoaRef.current = new Date();
    setSemAtualizarDesde(null);
  };
  /** Uma leitura falhada (fora de sessão): os dados no ecrã podem já não ser os atuais. */
  const marcarLeituraFalhada = (e: unknown) => {
    if (e instanceof ErroApi && (e.estado === 401 || e.estado === 423)) return;
    setSemAtualizarDesde(ultimaLeituraBoaRef.current);
  };

  const marcarSessaoExpirada = () => {
    setSessaoExpirada(true);
    setSegundosRestantesTimeout(0);
    setEstadoBloqueio('bloqueada');
  };

  /** 401 (expirada) e 423 (bloqueada, por exemplo noutro separador) mostram o ecrã de bloqueio. */
  const tratarErroSessao = (e: unknown) => {
    if (!(e instanceof ErroApi)) return;
    if (e.estado === 401) marcarSessaoExpirada();
    if (e.estado === 423) handleBloquearSessaoAgora();
  };

  const recarregarEstado = async () => {
    try {
      aplicarEstadoServidor(await obterEstado());
    } catch (e) {
      tratarErroSessao(e);
      marcarLeituraFalhada(e);
    }
  };

  /**
   * Guarda um comando de terreno na fila offline e aplica-o já ao estado local (mesma `executar` do servidor), para o
   * ecrã refletir a ação. `false` (nada guardado, erro já comunicado) se o comando não é válido ou a storage falha.
   * O pedido segue com `modoAviao: true`/`estadoRede: 'offline'`: o dispositivo está sem rede, e os eventos ficam
   * `criadoOffline` e por sincronizar.
   */
  const enfileirarPedido = (pedido: PedidoComando): boolean => {
    if (!filaOffline) return false;
    const entrada = { ...(pedido.entrada as Record<string, unknown>), modoAviao: true, estadoRede: 'offline' };
    const item: PedidoFila = {
      idComando: pedido.idComando,
      nome: pedido.nome,
      entrada,
      criadoEm: new Date().toISOString(),
      utilizadorId: sessaoAD.perfil.id,
    };
    let novoEstado: PersistedState;
    try {
      novoEstado = aplicarPedidoLocal(stateRef.current, item, sessaoAD.perfil);
    } catch (e) {
      showToast(e instanceof ErroComando ? e.message : MSG_REDE, 'error');
      return false;
    }
    if (!filaOffline.enfileirar(item)) {
      showToast('Sem ligação ao servidor e sem espaço para guardar o registo no dispositivo.', 'error');
      return false;
    }
    geracaoEstadoRef.current += 1;
    stateRef.current = novoEstado;
    setState(novoEstado);
    atualizarContagemFila();
    showToast('Sem ligação: registo guardado no dispositivo e enviado quando houver rede.');
    return true;
  };

  /** Reenvio em curso (um só de cada vez; quem chega a meio recebe a mesma promessa). */
  const reenvioRef = useRef<Promise<void> | null>(null);

  /**
   * Reenvia a fila offline deste utilizador (FIFO, mesmo idComando). Pára no primeiro erro de rede; os recusados
   * (4xx) saem da fila e são listados; 401 mantém a fila e pede a reautenticação. No fim o estado vem da última
   * resposta e é refrescado com `obterEstado()`.
   */
  const reenviarFilaOffline = (): Promise<void> => {
    if (reenvioRef.current) return reenvioRef.current;
    if (!filaOffline || filaOffline.tamanho(sessaoAD.perfil.id) === 0) return Promise.resolve();
    if (modoAviao || (typeof navigator !== 'undefined' && navigator.onLine === false)) return Promise.resolve();
    const execucao = (async () => {
      comandosEmCursoRef.current += 1;
      let r;
      try {
        r = await filaOffline.reenviarFila(
          (p) => executarComando(p.nome, p.entrada, p.idComando),
          sessaoAD.perfil.id
        );
      } finally {
        comandosEmCursoRef.current -= 1;
        atualizarContagemFila();
      }
      if (r.paragem === 'sessao') marcarSessaoExpirada();
      if (r.paragem === 'bloqueada') handleBloquearSessaoAgora();
      if (r.paragem === 'armazenamento') {
        showToast('O dispositivo não deixa guardar dados. O envio parou; os registos por enviar mantêm-se.', 'error');
      }
      if (r.paragem === 'servidor') {
        showToast(
          'O servidor não conseguiu gravar um registo feito sem rede. Mantém-se no dispositivo e volta a ser enviado.',
          'error'
        );
      }
      if (r.enviados + r.falhados > 0) {
        if (r.ultimo) aplicarEstadoServidor(r.ultimo.estado);
        try {
          aplicarEstadoServidor(await obterEstado());
        } catch (e) {
          tratarErroSessao(e);
        }
      }
      if (r.falhas.length > 0) {
        showToast(
          `${r.falhas.length} registo(s) feito(s) sem rede não foi(ram) aceite(s) pelo servidor. Veja a lista no Modo Terreno.`,
          'error'
        );
      } else if (r.enviados > 0) {
        showToast(`${r.enviados} registo(s) feito(s) sem rede enviado(s) para o servidor.`, 'success');
      }
    })().finally(() => {
      reenvioRef.current = null;
    });
    reenvioRef.current = execucao;
    return execucao;
  };

  /**
   * Envia um comando e aplica o estado devolvido. Devolve o resultado, ou `null` se falhou (o erro já foi
   * comunicado). Num 401 ou 423 a promessa só resolve depois do desbloqueio, com o resultado da repetição — o
   * formulário que a aguarda mantém o rascunho entretanto.
   */
  const enviarComando = async <D,>(pedido: PedidoComando): Promise<ResultadoComando<D> | null> => {
    comandosEmCursoRef.current += 1;
    const falhar = (mensagem: string) => {
      showToast(mensagem, 'error');
      pedido.aoFalhar?.(mensagem);
    };
    try {
      const resultado = await executarComando<D>(pedido.nome, pedido.entrada, pedido.idComando);
      aplicarEstadoServidor(resultado.estado);
      if (resultado.mensagem) showToast(resultado.mensagem, 'success');
      return resultado;
    } catch (e) {
      const erro = e instanceof ErroApi ? e : new ErroApi(0, 'desconhecido');
      if (erro.estado === 401 || erro.estado === 423) {
        tratarErroSessao(erro);
        return new Promise<ResultadoComando<D> | null>((resolver) => {
          pendentesRef.current.push({
            ...pedido,
            concluir: resolver as ComandoPendente['concluir'],
          });
        });
      }
      if (erro.codigo === 'rede') {
        // Comandos de terreno: guarda na fila e aplica localmente (o chamador vê 'em_fila' pelo idComando).
        if (!(COMANDOS_FILAVEIS.has(pedido.nome) && enfileirarPedido(pedido))) falhar(MSG_REDE);
        return null;
      }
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

  /** Uma ação do utilizador = um idComando. */
  const comando = <D,>(nome: string, entrada: unknown) =>
    enviarComando<D>({ nome, entrada, idComando: gerarIdComando() });

  /** Como `comando`, mas ignora novos cliques em `chave` até haver resposta. */
  const comandoUnico = async <D,>(chave: string, nome: string, entrada: unknown) => {
    if (emCursoRef.current.has(chave)) return null;
    emCursoRef.current.add(chave);
    setEmCurso(new Set(emCursoRef.current));
    try {
      return await comando<D>(nome, entrada);
    } finally {
      emCursoRef.current.delete(chave);
      setEmCurso(new Set(emCursoRef.current));
    }
  };

  // Polling do estado partilhado: a cada 20 s com o separador visível, e logo ao voltar ao separador.
  // Não corre com o aviso de inatividade, o ecrã bloqueado ou a sessão expirada. Uma leitura sem interação
  // do utilizador desde a anterior vai marcada como automática (`auto`) e não renova a sessão no servidor;
  // se houve interação (ler, rolar, clicar), a leitura conta como atividade, como o bloqueio local.
  const pollingAtivo = estadoBloqueio === 'ativa' && !sessaoExpirada;
  const ultimaLeituraRef = useRef<number>(Date.now());
  useEffect(() => {
    if (!pollingAtivo) return;
    let cancelado = false;
    const atualizar = async () => {
      if (document.visibilityState !== 'visible' || comandosEmCursoRef.current > 0) return;
      const geracao = geracaoEstadoRef.current;
      const houveInteracao = ultimaAtividadeRef.current > ultimaLeituraRef.current;
      ultimaLeituraRef.current = Date.now();
      try {
        const estado = await obterEstado({ auto: !houveInteracao });
        if (cancelado || comandosEmCursoRef.current > 0 || geracao !== geracaoEstadoRef.current) return;
        setState(comFila(estado, sessaoAD.perfil));
        marcarLeituraBoa();
      } catch (e) {
        if (cancelado) return;
        tratarErroSessao(e);
        // Outras falhas (rede): mantém o estado atual, avisa e tenta no próximo ciclo.
        marcarLeituraFalhada(e);
      }
    };
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'visible') void atualizar();
    };
    const intervalId = window.setInterval(() => void atualizar(), INTERVALO_POLLING_MS);
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      cancelado = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollingAtivo]);

  // Reenvio da fila offline: ao carregar, ao voltar a rede (evento `online`, saída do modo offline, rede HFF) e ao
  // reautenticar. Itens de outro utilizador ficam guardados (só o próprio os envia).
  useEffect(() => {
    if (!filaOffline) return;
    const outros = filaOffline.tamanho() - filaOffline.tamanho(sessaoAD.perfil.id);
    if (outros > 0) {
      showToast(
        `Há ${outros} registo(s) por enviar de outro utilizador neste dispositivo; só são enviados quando essa pessoa iniciar sessão.`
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

  // Bloqueia também no servidor: recarregar a página ou abrir outro separador não mostra dados.
  useEffect(() => {
    if (estadoBloqueio !== 'bloqueada' || sessaoExpirada) return;
    void bloquearSessao(
      perfilAtivo.id,
      politicaTimeoutAtiva.metodoDesbloqueio === 'pin_terreno' ? 'terreno' : 'clinico'
    );
    // Só no momento em que bloqueia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estadoBloqueio]);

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
    apagarMarcaBloqueio();
    if (novaSessao) setSessaoAD(novaSessao);
    setSessaoExpirada(false);
    reiniciarTemporizadorAtividade();
    if (metodo === 'pin_terreno') {
      showToast('Ecrã desbloqueado. Visita e registos mantidos.');
    } else {
      showToast('Sessão retomada. Formulários em curso mantidos.');
    }
    const pendentes = pendentesRef.current;
    pendentesRef.current = [];
    if (pendentes.length > 0) {
      void (async () => {
        for (const p of pendentes) p.concluir(await enviarComando(p));
      })();
    } else {
      void recarregarEstado();
    }
    void reenviarFilaOffline();
  };

  const avisoPorGravar = () =>
    textoPorGravar(
      doentesPorGravar(rascunhosVisita, rascunhosMonitorizacaoRef.current),
      rascunhosAvaliacaoRef.current.size
    );
  const avisoPorGravarRef = useRef(avisoPorGravar);
  avisoPorGravarRef.current = avisoPorGravar;
  // Fechar ou recarregar a página também apaga o que não foi gravado: o browser pede confirmação.
  useEffect(() => {
    const aoFechar = (e: BeforeUnloadEvent) => {
      if (avisoPorGravarRef.current()) e.preventDefault();
    };
    window.addEventListener('beforeunload', aoFechar);
    return () => window.removeEventListener('beforeunload', aoFechar);
  }, []);

  const handleTerminarSessao = async () => {
    const porGravar = avisoPorGravar();
    if (porGravar && !window.confirm(`${porGravar} Se sair, perdem-se. Sair?`)) return;
    const pendentes = pendentesRef.current;
    pendentesRef.current = [];
    pendentes.forEach((p) => p.concluir(null));
    try {
      await terminarSessao();
    } catch {
      // Sem rede ou sessão já expirada: o servidor expira-a sozinho.
    }
    apagarMarcaBloqueio();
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
    setEstadoBloqueio('ativa');
    return true;
  };

  const handleReporDadosPiloto = async () => {
    const r = await comando('reporDadosPiloto', {});
    if (!r) return;
    setUltimoOtimizacao(null);
    setRascunhosVisita({});
    rascunhosMonitorizacaoRef.current.clear();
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
    const base = stateRef.current.candidatos.find((c) => c.id === id) ?? atualizado;
    const alteracoes = calcularAlteracoes(base, atualizado);
    if (!entradaAtualizarCandidato(id, base.versao, alteracoes)) return Promise.resolve(true);
    const anterior = filaCandidatoRef.current.get(id) ?? Promise.resolve();
    const envio = anterior.then(async () => {
      const recente = stateRef.current.candidatos.find((c) => c.id === id) ?? atualizado;
      return Boolean(await comando('atualizarCandidato', entradaAtualizarCandidato(id, recente.versao, alteracoes)));
    });
    const fim = envio.then(() => undefined);
    filaCandidatoRef.current.set(id, fim);
    void fim.then(() => {
      if (filaCandidatoRef.current.get(id) === fim) filaCandidatoRef.current.delete(id);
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
  const handleToggleEquipaAtiva = (equipaId: string, ativa: boolean) =>
    void comandoUnico(equipaId, 'toggleEquipaAtiva', { equipaId, ativa });

  const handleOtimizarRotas = async () => {
    const r = await comandoUnico<ResumoOtimizacao>('rotas', 'otimizarRotas', { fatorTransito });
    if (r?.dados) {
      setUltimoOtimizacao({ kmPoupados: r.dados.kmPoupados, minutosPoupados: r.dados.minutosPoupados });
    }
  };

  const handleResolverLoneWorker = (episodioId: string) =>
    void comandoUnico(episodioId, 'resolverLoneWorker', { episodioId });

  /** Comando de um formulário que só fecha se o servidor aceitar: `null` se aceitou, senão o motivo. */
  const comandoComRecusa = async (
    nome: string,
    entrada: unknown,
    idComando = gerarIdComando(),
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

  /** Formulários da ficha do doente. */
  const enviarFormulario = (nome: string) => (entrada: unknown, idComando: string) =>
    comandoComRecusa(nome, entrada, idComando);

  const handleResolverConflito = (
    conflitoId: string,
    decisao: 'manter_servidor_anexar_registo' | 'validar_administracao_terreno'
  ) => void comandoUnico(conflitoId, 'resolverConflito', { conflitoId, decisao });

  // --- Handlers: Mapa GIS & Rotas ---
  const handleTransferirDoenteEquipa = (episodioId: string, novaEquipaId: string) =>
    void comandoUnico('rotas', 'transferirDoenteEquipa', { episodioId, novaEquipaId });

  const handleReordenarParagem = (episodioId: string, direcao: 'up' | 'down') =>
    void comandoUnico('rotas', 'reordenarParagem', { episodioId, direcao });

  const handleConfirmarPinCandidato = async (candidatoId: string, coords: Coordenadas) => {
    const r = await comando('confirmarPinCandidato', { candidatoId, coords });
    if (!r) return;
    setCandidatoAjustePinId(null);
    setActiveTab('radar');
  };

  // --- Handlers: Mala & Logística Inversa ---
  const handleToggleItemMala = (itemKey: string, verificado: boolean) =>
    void comandoUnico(itemKey, 'toggleItemMala', { itemId: itemKey, verificado });

  const handleEntregarAmostraLab = (amostraId: string) =>
    void comandoUnico(amostraId, 'entregarAmostraLab', { amostraId });

  const handleAvancarEstadoEquipamento = (equipamentoId: string, estadoAtual: EstadoEquipamento) =>
    void comandoUnico(equipamentoId, 'avancarEstadoEquipamento', { equipamentoId, estadoAtual });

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
  const comandoTerreno = async (nome: string, entrada: unknown): Promise<ResultadoEnvio> => {
    const pedido: PedidoComando = { nome, entrada, idComando: gerarIdComando() };
    // Sem rede (ou com ações anteriores ainda por enviar, para manter a ordem): vai direto para a fila.
    const semRede = modoAviao || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (semRede || (filaOffline?.tamanho(sessaoAD.perfil.id) ?? 0) > 0) {
      if (!enfileirarPedido(pedido)) return 'falhou';
      if (!semRede) void reenviarFilaOffline();
      return 'em_fila';
    }
    if (await enviarComando(pedido)) return 'ok';
    return filaOffline?.itens(sessaoAD.perfil.id).some((p) => p.idComando === pedido.idComando) ? 'em_fila' : 'falhou';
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
    vitais: SinaisVitais
  ): Promise<ResultadoEnvio> => {
    const ep = episodioPorId(episodioId);
    if (!ep) return 'falhou';
    return comandoTerreno('registarSinaisVitais', { ...contextoTerreno(ep), episodioId, vitais });
  };

  const handleRegistarAdministracao = async (
    episodioId: string,
    nota: string,
    versaoPrescricao: number
  ): Promise<ResultadoEnvio> => {
    const ep = episodioPorId(episodioId);
    if (!ep) return 'falhou';
    // Só com MODO_DEMO: fora da rede HFF simula a versão em cache da prescrição (demonstração de conflitos).
    const versaoBase = versaoBasePrescricaoTerreno(versaoPrescricao, estadoRedeTerreno, sessaoAD.modoDemo === true);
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

  const handleAgendarVisitaNaoProgramada = (pedidoId: string) =>
    void comando('agendarVisitaNaoProgramada', { pedidoId });

  const handleResolverPedidoNaoProgramado = (pedidoId: string) =>
    void comando('resolverPedidoNaoProgramado', { pedidoId });

  const executarSincronizacaoLote = async (origem: 'automatica_rede_hff' | 'manual') => {
    // As ações feitas sem rede têm de chegar ao servidor antes de sincronizar os eventos.
    await reenviarFilaOffline();
    if ((filaOffline?.tamanho(sessaoAD.perfil.id) ?? 0) > 0) return;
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
        pendentesCount: filaOfflineCount,
        sessaoBloqueada: estadoBloqueio === 'bloqueada',
        config: state.configuracaoIT,
      }),
    [
      estadoRedeTerreno,
      coordsDispositivo,
      filaOfflineCount,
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

  const handleLimparCacheRGPD = () => {
    // A limpeza RGPD esvazia também a fila offline e os recusados; o ecrã volta ao estado do servidor.
    const naFila = filaOffline?.tamanho() ?? 0;
    const recusados = filaOffline?.recusados().length ?? 0;
    const avaliacoes = rascunhosAvaliacaoRef.current.size;
    const porGravar = doentesPorGravar(rascunhosVisita, rascunhosMonitorizacaoRef.current) + avaliacoes;
    if (naFila + recusados + porGravar > 0) {
      const ok = window.confirm(
        `Neste dispositivo há ${naFila} registo(s) por enviar, ${recusados} não aceite(s) pelo servidor e ${porGravar} doente(s) com texto ou valores por gravar. A limpeza apaga tudo definitivamente. Continuar?`
      );
      if (!ok) return;
    }
    filaOffline?.limpar();
    atualizarContagemFila();
    void recarregarEstado();
    const concluidos = state.episodios.filter((e) => e.visitaConcluidaHoje).length;
    setRascunhosVisita({});
    rascunhosMonitorizacaoRef.current.clear();
    rascunhosAvaliacaoRef.current.clear();
    setLimpezas((n) => n + 1);
    showToast(
      `Dados do turno limpos no dispositivo (${concluidos} visita(s) já concluídas)` +
        (naFila + recusados > 0 ? `; ${naFila} registo(s) por enviar e ${recusados} não aceite(s) descartados.` : '.')
    );
  };

  /** Os mesmos avisos que abrem o ecrã Internados UHD. */
  const avisosInternados =
    conflitosAbertosCount +
    pedidosNaoProgramadosPendentesCount +
    state.episodios.filter((e) => e.estado !== 'alta_concluida' && equipaPorContactar(e, new Date())).length;

  const navClinica: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof Activity;
    count?: number;
  }[] = [
    {
      id: 'camas',
      label: 'Internados UHD',
      shortLabel: 'Internados',
      icon: BedDouble,
      count: avisosInternados > 0 ? avisosInternados : undefined,
    },
    { id: 'radar', label: 'Radar SU', shortLabel: 'Radar', icon: Activity, count: pendentesSUCount },
    { id: 'mapa', label: 'Mapa & Rotas', shortLabel: 'Mapa', icon: MapIcon },
    { id: 'mala', label: 'Mala & Logística', shortLabel: 'Mala', icon: BriefcaseMedical },
    {
      id: 'terreno',
      label: 'Modo Terreno',
      shortLabel: 'Terreno',
      icon: Smartphone,
      count: filaOfflineCount > 0 ? filaOfflineCount : undefined,
    },
  ];

  const navGovernacao: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof Activity;
    count?: number;
  }[] = [
    { id: 'criterios', label: 'Critérios & Regras', shortLabel: 'Critérios', icon: SlidersHorizontal },
    { id: 'gestao', label: 'Impacto & Gestão', shortLabel: 'Gestão', icon: BarChart3 },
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
          shortLabel: 'IT',
          icon: Server,
          count: state.candidatos.length,
        },
      ]
    : [];

  const allNavItems = [...navClinica, ...navGovernacao, ...navIT];
  /** Barra do telemóvel: quatro ecrãs; os outros abrem em «Mais». */
  const mobileNavItems = [
    ...navIT,
    ...navClinica.filter((n) => ['camas', 'radar', 'mapa', 'terreno'].includes(n.id)),
  ].slice(0, 4);
  const emMais = !mobileNavItems.some((n) => n.id === activeTab);

  const activeNav = allNavItems.find((n) => n.id === activeTab) ?? navClinica[0];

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
        } min-h-[40px] py-2 text-sm rounded-[var(--eds-shape-small)] border transition-colors whitespace-nowrap cursor-pointer ${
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
            className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--eds-navigation-active)] text-[var(--eds-text-icon-inverse)] font-mono-tabular text-[10px] font-bold flex items-center justify-center"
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
        <header className="sticky top-0 z-40 h-12 bg-[var(--eds-navigation-background)] border-b border-[var(--eds-border-subtle-divider)] px-3 sm:px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Desktop Side Nav Collapse/Expand + Mobile Drawer Toggle */}
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileNavOpen((prev) => !prev);
                } else {
                  setSideNavCollapsed((prev) => !prev);
                }
              }}
              aria-label={
                mobileNavOpen
                  ? 'Fechar menu de navegação'
                  : sideNavCollapsed
                    ? 'Expandir navegação lateral'
                    : 'Recolher navegação lateral'
              }
              aria-expanded={mobileNavOpen || !sideNavCollapsed}
              className="w-9 h-9 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] transition-colors shrink-0 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            {/* Institutional ULS/SNS Brand Mark + Product Title (16px EDS clear rhythm) */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                aria-hidden="true"
                className="w-7 h-7 rounded-[var(--eds-shape-small)] bg-[var(--eds-button-primary)] text-[var(--eds-text-icon-inverse)] font-bold text-xs flex items-center justify-center shrink-0"
              >
                UHD
              </div>
              <span className="text-base font-bold text-[var(--eds-text-icon-default)] whitespace-nowrap">
                <span className="hidden sm:inline">UHD Amadora-Sintra</span>
                <span className="sm:hidden">UHD · HFF</span>
              </span>
            </div>

            <span
              aria-hidden="true"
              className="hidden lg:inline-block h-5 w-px bg-[var(--eds-border-subtle-divider)] shrink-0"
            />

            {/* Breadcrumb context */}
            <div className="hidden lg:flex items-center gap-1.5 text-sm min-w-0">
              <span className="text-[var(--eds-text-icon-label)] whitespace-nowrap">
                {activeTab === 'backoffice' ? 'Administração Técnica' : 'Coordenação UHD'}
              </span>
              <span className="text-[var(--eds-text-icon-hint)]">/</span>
              <h1 className="!text-sm !leading-5 font-semibold text-[var(--eds-text-icon-default)] truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          {/* Masthead Utilities (EDS Utility Sequence: Primary Mode Action -> User -> Lock -> Sign out) */}
          <div className="flex items-center gap-2 shrink-0">
            <EdsButton
              variant="primary"
              size="sm"
              onClick={() => setActiveTab(activeTab === 'terreno' ? ecraAnteriorRef.current : 'terreno')}
            >
              {activeTab === 'terreno' ? (
                <>
                  <span>Voltar</span>
                </>
              ) : (
                <>
                  <span className="hidden sm:inline">Modo Terreno</span>
                  <span className="sm:hidden">Terreno</span>
                </>
              )}
            </EdsButton>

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
              aria-label="Bloquear Ecrã"
              title="Bloquear Ecrã"
              className="w-8 h-8 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </button>

            <EdsButton
              variant="ghost"
              size="sm"
              onClick={handleTerminarSessao}
              aria-label="Terminar Sessão"
              className="!px-2 sm:!px-2.5"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sair</span>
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
                <nav aria-label="Menu principal móvel" className="flex-1 p-2.5 space-y-4 overflow-y-auto">
                  <div className="space-y-1">
                    <div className="px-3 pb-1 text-xs font-semibold text-[var(--eds-text-icon-label)]">
                      Operação Clínica
                    </div>
                    {navClinica.map((item) => renderSidebarItem(item, false))}
                  </div>
                  <div className="space-y-1 pt-2 border-t border-[var(--eds-border-subtle-divider)]">
                    <div className="px-3 pb-1 text-xs font-semibold text-[var(--eds-text-icon-label)]">
                      Governação Clínica
                    </div>
                    {navGovernacao.map((item) => renderSidebarItem(item, false))}
                  </div>
                  {navIT.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-[var(--eds-border-subtle-divider)]">
                      <div className="px-3 pb-1 text-xs font-semibold text-[var(--eds-navigation-active)]">
                        Administração Técnica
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
                  <EdsThemeToggle theme={themeMode} onChange={setThemeMode} />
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
              <div className="space-y-1">
                {!sideNavCollapsed && (
                  <div className="px-3 pt-1 pb-0.5 text-xs font-semibold text-[var(--eds-text-icon-label)]">
                    Operação Clínica
                  </div>
                )}
                {navClinica.map((item) => renderSidebarItem(item, sideNavCollapsed))}
              </div>

              <div className="space-y-1 pt-2 border-t border-[var(--eds-border-subtle-divider)]">
                {!sideNavCollapsed && (
                  <div className="px-3 pt-1 pb-0.5 text-xs font-semibold text-[var(--eds-text-icon-label)]">
                    Governação Clínica
                  </div>
                )}
                {navGovernacao.map((item) => renderSidebarItem(item, sideNavCollapsed))}
              </div>

              {navIT.length > 0 && (
                <div className="space-y-1 pt-2 border-t border-[var(--eds-border-subtle-divider)]">
                  {!sideNavCollapsed && (
                    <div className="px-3 pt-1 pb-0.5 text-xs font-semibold text-[var(--eds-navigation-active)]">
                      Administração Técnica
                    </div>
                  )}
                  {navIT.map((item) => renderSidebarItem(item, sideNavCollapsed))}
                </div>
              )}
            </nav>

            {/* Bottom Pinned Navigation Utility & User Identity */}
            <div className="p-2.5 border-t border-[var(--eds-border-subtle-divider)] space-y-2">
              {!sideNavCollapsed ? (
                <>
                  <div className="px-1 text-xs space-y-0.5">
                    <div className="font-semibold text-[var(--eds-text-icon-default)] truncate">
                      {perfilAtivo.nome}
                    </div>
                    <div className="text-[var(--eds-text-icon-label)] truncate">
                      {roleDisplayLabel}
                    </div>
                    {perfilAtivo.podeAcederBackoffice && (
                      <div className="font-mono-tabular text-xs text-[var(--eds-navigation-active)] truncate">
                        {grupoPrincipalAD} · {politicaTimeoutAtiva.limiteMinutos}m
                      </div>
                    )}
                  </div>
                  <EdsThemeToggle theme={themeMode} onChange={setThemeMode} />
                </>
              ) : (
                <EdsThemeToggle theme={themeMode} onChange={setThemeMode} compact />
              )}
            </div>
          </aside>

          {/* Main Workspace Canvas */}
          <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
            {/* Avisos: sempre à vista, também por cima da ficha do doente. */}
            {notificacao && !isSessaoBloqueada && (
              <div data-aviso className="fixed z-[60] top-14 inset-x-3 sm:left-auto sm:right-6 sm:w-[26rem] shadow-[var(--eds-level-04)] rounded-[var(--eds-shape-large)]">
                <EdsSystemNotification severity={notificacao.tipo} onDismiss={() => setNotificacao(null)}>
                  {notificacao.texto}
                </EdsSystemNotification>
              </div>
            )}

            {semAtualizarDesde && !isSessaoBloqueada && (
              <div role="status" className="px-4 sm:px-6 pt-4 max-w-[1440px] w-full mx-auto">
                <EdsSystemNotification
                  severity="warning"
                  action={
                    <EdsButton variant="neutral" size="touch" onClick={() => void recarregarEstado()}>
                      Atualizar agora
                    </EdsButton>
                  }
                >
                  Dados por atualizar desde as{' '}
                  {semAtualizarDesde.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}. Pode haver
                  registos de colegas que ainda não vê.
                </EdsSystemNotification>
              </div>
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
              rascunhos={rascunhosAvaliacaoRef.current}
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
              eventosLog={state.eventosLog}
              avaliacoesUHD={state.avaliacoesUHD}
              pedidosNaoProgramados={state.pedidosNaoProgramados}
              capacidadeMaximaCamas={CAPACIDADE_MAX_CAMAS}
              onToggleEquipaAtiva={handleToggleEquipaAtiva}
              emCurso={emCurso}
              onReotimizarEquipasAtivas={handleOtimizarRotas}
              onResolverLoneWorker={handleResolverLoneWorker}
              onRegistarAlta={handleRegistarAlta}
              onAnularAlta={handleAnularAlta}
              onSessaoExpirada={marcarSessaoExpirada}
              sessaoExpirada={sessaoExpirada}
              onAdicionarNota={enviarFormulario('adicionarNota')}
              onAlterarPrevisaoAlta={enviarFormulario('alterarPrevisaoAlta')}
              onAlterarPrescricao={enviarFormulario('alterarPrescricaoServidor')}
              onResolverConflito={handleResolverConflito}
              onRegistarMonitorizacaoVisita={handleRegistarMonitorizacaoVisita}
              onAgendarVisitaNaoProgramada={handleAgendarVisitaNaoProgramada}
              onResolverPedidoNaoProgramado={handleResolverPedidoNaoProgramado}
              onAbrirModoTerreno={(epId) => {
                setEpisodioFocoTerrenoId(epId);
                setActiveTab('terreno');
              }}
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
              aAlterarRotas={emCurso.has('rotas')}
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
              emCurso={emCurso}
            />
          )}

          {activeTab === 'terreno' && (
            <ModoTerrenoView
              key={limpezas}
              perfilAtivo={perfilAtivo}
              fatorTransito={fatorTransito}
              equipas={state.equipas}
              episodios={state.episodios}
              equipamentos={state.equipamentos}
              monitorizacoes={state.monitorizacoes}
              filaOfflineCount={filaOfflineCount}
              recusadosOffline={recusadosDescritos}
              onDispensarRecusado={(id) => {
                filaOffline?.dispensarRecusado(id);
                atualizarContagemFila();
              }}
              conflitosAbertosCount={conflitosAbertosCount}
              modoAviao={modoAviao}
              estadoRedeTerreno={estadoRedeTerreno}
              cenarioLocalizacao={cenarioLocalizacao}
              coordsDispositivo={coordsDispositivo}
              configuracaoIT={state.configuracaoIT}
              ultimaSincronizacaoAuto={ultimaSincronizacaoAuto}
              modoDemo={sessaoAD.modoDemo === true}
              rascunhos={rascunhosVisita}
              onAlterarRascunho={(id, alterar) => setRascunhosVisita((r) => alterarRascunhos(r, id, alterar))}
              rascunhosMonitorizacao={rascunhosMonitorizacaoRef.current}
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
              kmPoupadosHoje={state.kmPoupadosHoje}
              capacidade={CAPACIDADE_MAX_CAMAS}
              onSessaoExpirada={marcarSessaoExpirada}
              sessaoExpirada={sessaoExpirada}
            />
          )}

          {activeTab === 'metricas' && podeVerMetricas && (
            <MetricasView onSessaoExpirada={marcarSessaoExpirada} sessaoExpirada={sessaoExpirada} />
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
              onVoltarRadar={() => setActiveTab('camas')}
              onGerarHL7={handleGerarHL7}
              onSimularRegressoSU={handleSimularRegressoSU}
              onGuardarConfiguracaoIT={handleGuardarConfiguracaoIT}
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
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--eds-navigation-background)] border-t border-[var(--eds-border-subtle-divider)] grid grid-cols-5 h-14"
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
                <span className="text-[11px] leading-none truncate max-w-full px-0.5">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileNavOpen((aberto) => !aberto)}
            aria-expanded={mobileNavOpen}
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] cursor-pointer ${
              emMais ? 'text-[var(--eds-navigation-active)] font-semibold' : 'text-[var(--eds-text-icon-label)]'
            }`}
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] leading-none">Mais</span>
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
        configuracaoIT={state.configuracaoIT}
        modoAviao={modoAviao}
        onContinuarSessao={reiniciarTemporizadorAtividade}
        onBloquearAgora={() => handleBloquearSessaoAgora('bloqueio_manual')}
        onDesbloqueado={handleDesbloqueadoSessao}
        onTerminarSessao={handleTerminarSessao}
      />
    </>
  );
}
