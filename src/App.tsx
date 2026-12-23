import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BedDouble,
  BriefcaseMedical,
  Lock,
  LogOut,
  Map as MapIcon,
  Menu,
  Server,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  AmostraBiologica,
  CandidatoSU,
  CenarioLocalizacaoTerreno,
  ConfiguracaoIntegracaoIT,
  ConflitoSync,
  Coordenadas,
  EntradaAuditoriaPolitica,
  EpisodioUHD,
  EquipaTurno,
  EquipamentoHospitalar,
  EstadoBloqueioSessao,
  EstadoRedeTerreno,
  EventoClinicoLog,
  MotivoBloqueioSessao,
  PedidoVisitaNaoProgramada,
  PoliticaElegibilidade,
  RascunhoAvaliacaoUHD,
  RegistoAvaliacaoUHD,
  RegistoMonitorizacaoVisita,
  RegistoRecusa,
  ResultadoSincronizacaoAuto,
  SessaoAD,
  SinaisVitais,
} from './types/uhd';
import {
  SEED_AMOSTRAS,
  SEED_CANDIDATOS_SU,
  SEED_EPISODIOS_UHD,
  SEED_EQUIPAMENTOS,
  SEED_EQUIPAS,
  SEED_RECUSAS,
} from './data/seedAmadoraSintra';
import {
  classificarSinaisVitais,
  gerarCandidatoHL7,
  proximoEstadoEquipamento,
  sincronizarEventosOffline,
} from './engine/clinicalOps';
import { avaliarCandidatoDGS, POLITICA_DGS_BASE } from './engine/dgsRules';
import {
  aplicarAlteracaoPolitica,
  autenticarUtilizadorAD,
  CONFIG_INTEGRACAO_IT_BASE,
  PERFIS_PILOTO,
  podeAcederBackofficeIT,
} from './engine/policyPermissions';
import { removerDadosClinicosDispositivo } from './engine/dataRetention';
import { otimizarRotasVRP } from './engine/geoRouting';
import {
  avaliarDecisaoSincronizacaoHibrida,
  COORDS_CENARIOS_TERRENO,
} from './engine/hospitalSync';
import {
  avaliarEscalonamentoP2P4,
  SEED_MONITORIZACOES_INICIAIS,
} from './engine/visitMonitoring';
import {
  avaliarEstadoInatividade,
  resolverPoliticaTimeoutAtiva,
} from './engine/sessionTimeout';
import {
  comporTextoMorada,
  construirRegistoAvaliacaoUHD,
  formatarResumoCuidador,
  LABELS_TIPO_AVALIACAO_UHD,
  normalizarRegistoRecusa,
  SEED_AVALIACOES_UHD_INICIAIS,
  validarRascunhoAvaliacaoUHD,
} from './engine/uhdAssessment';
import { LoginADView } from './components/LoginADView';
import { RadarSUView } from './components/RadarSUView';
import { CamasCapacidadeView } from './components/CamasCapacidadeView';
import { MapaRotasView } from './components/MapaRotasView';
import { MalaLogisticaView } from './components/MalaLogisticaView';
import { ModoTerrenoView } from './components/ModoTerrenoView';
import { CriteriosPoliticaView } from './components/CriteriosPoliticaView';
import { GestaoImpactoView } from './components/GestaoImpactoView';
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
  | 'backoffice';

const STORAGE_KEY = 'uhd_amadora_sintra_pilot_v1';
const CAPACIDADE_MAX_CAMAS = 10;

interface PersistedState {
  candidatos: CandidatoSU[];
  episodios: EpisodioUHD[];
  equipas: EquipaTurno[];
  amostras: AmostraBiologica[];
  equipamentos: EquipamentoHospitalar[];
  recusas: RegistoRecusa[];
  eventosLog: EventoClinicoLog[];
  conflitos: ConflitoSync[];
  monitorizacoes: RegistoMonitorizacaoVisita[];
  avaliacoesUHD: RegistoAvaliacaoUHD[];
  pedidosNaoProgramados: PedidoVisitaNaoProgramada[];
  malaCheckedIds: Record<string, boolean>;
  kmPoupadosHoje: number;
  politicaElegibilidade: PoliticaElegibilidade;
  auditoriaPolitica: EntradaAuditoriaPolitica[];
  configuracaoIT: ConfiguracaoIntegracaoIT;
}

function buildCleanSeedState(): PersistedState {
  return {
    candidatos: SEED_CANDIDATOS_SU,
    episodios: SEED_EPISODIOS_UHD,
    equipas: SEED_EQUIPAS,
    amostras: SEED_AMOSTRAS,
    equipamentos: SEED_EQUIPAMENTOS,
    recusas: SEED_RECUSAS,
    eventosLog: [],
    conflitos: [],
    monitorizacoes: SEED_MONITORIZACOES_INICIAIS,
    avaliacoesUHD: SEED_AVALIACOES_UHD_INICIAIS,
    pedidosNaoProgramados: [],
    malaCheckedIds: {},
    kmPoupadosHoje: 14.6,
    politicaElegibilidade: POLITICA_DGS_BASE,
    auditoriaPolitica: [],
    configuracaoIT: CONFIG_INTEGRACAO_IT_BASE,
  };
}

function loadInitialState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed.episodios && parsed.candidatos && parsed.equipas) {
        return {
          candidatos: parsed.candidatos,
          episodios: parsed.episodios,
          equipas: parsed.equipas,
          amostras: parsed.amostras ?? SEED_AMOSTRAS,
          equipamentos: parsed.equipamentos ?? SEED_EQUIPAMENTOS,
          recusas: (parsed.recusas ?? SEED_RECUSAS).map(normalizarRegistoRecusa),
          eventosLog: parsed.eventosLog ?? [],
          conflitos: parsed.conflitos ?? [],
          monitorizacoes: parsed.monitorizacoes ?? SEED_MONITORIZACOES_INICIAIS,
          avaliacoesUHD: parsed.avaliacoesUHD ?? SEED_AVALIACOES_UHD_INICIAIS,
          pedidosNaoProgramados: parsed.pedidosNaoProgramados ?? [],
          malaCheckedIds: parsed.malaCheckedIds ?? {},
          kmPoupadosHoje: parsed.kmPoupadosHoje ?? 14.6,
          politicaElegibilidade: parsed.politicaElegibilidade ?? POLITICA_DGS_BASE,
          auditoriaPolitica: parsed.auditoriaPolitica ?? [],
          configuracaoIT: {
            ...CONFIG_INTEGRACAO_IT_BASE,
            ...(parsed.configuracaoIT ?? {}),
          },
        };
      }
    }
  } catch {
    // Fallback to clean seed
  }
  return buildCleanSeedState();
}

function resolveOptionalAutostartSession(config: ConfiguracaoIntegracaoIT): SessaoAD | null {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const res = autenticarUtilizadorAD(
        PERFIS_PILOTO[0].upn,
        '',
        'AD_SSO_OIDC',
        config
      );
      if (res.ok) return res.sessao;
    }
  } catch {
    // Ignore URL parsing issues
  }
  return null;
}

function nowHHMM(): string {
  return new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
}

export default function App() {
  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const [sessaoAD, setSessaoAD] = useState<SessaoAD | null>(() =>
    resolveOptionalAutostartSession(loadInitialState().configuracaoIT)
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('radar');
  const [fatorTransito, setFatorTransito] = useState<number>(1.1);
  const [hl7Counter, setHl7Counter] = useState<number>(0);
  const [estadoRedeTerreno, setEstadoRedeTerreno] = useState<EstadoRedeTerreno>('4g_rua');
  const [cenarioLocalizacao, setCenarioLocalizacao] =
    useState<CenarioLocalizacaoTerreno>('em_rota_amadora');
  const [coordsDispositivo, setCoordsDispositivo] = useState<Coordenadas>(
    COORDS_CENARIOS_TERRENO.em_rota_amadora
  );
  const [ultimaSincronizacaoAuto, setUltimaSincronizacaoAuto] =
    useState<ResultadoSincronizacaoAuto | null>(null);
  const modoAviao = estadoRedeTerreno === 'offline';
  const [rotaDescarregadaEm, setRotaDescarregadaEm] = useState<string | null>('07:55');
  const [episodioFocoTerrenoId, setEpisodioFocoTerrenoId] = useState<string | null>(null);
  const [candidatoAjustePinId, setCandidatoAjustePinId] = useState<string | null>(null);
  const [ultimoOtimizacao, setUltimoOtimizacao] = useState<{
    kmPoupados: number;
    minutosPoupados: number;
  } | null>(null);
  const [notificacao, setNotificacao] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<EdsThemeMode>(() => loadInitialTheme());
  const [sideNavCollapsed, setSideNavCollapsed] = useState<boolean>(false);
  const [limpezasDispositivo, setLimpezasDispositivo] = useState<number>(0);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);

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

  // Session Timeout (RGPD) in-memory state — preserves mounted forms during lock
  const ultimaAtividadeRef = useRef<number>(Date.now());
  const ultimoThrottleRef = useRef<number>(0);
  const [estadoBloqueio, setEstadoBloqueio] = useState<EstadoBloqueioSessao>('ativa');
  const [segundosRestantesTimeout, setSegundosRestantesTimeout] = useState<number>(
    state.configuracaoIT.timeoutClinicoMinutos * 60
  );
  const [motivoBloqueio, setMotivoBloqueio] =
    useState<MotivoBloqueioSessao>('inatividade_clinica');

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeTab]);

  const showToast = (msg: string) => {
    setNotificacao(msg);
  };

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

  const tamanhoCacheKb = useMemo(() => {
    const bytes = new Blob([JSON.stringify(state.episodios)]).size;
    return Math.max(12, Math.round(bytes / 1024));
  }, [state.episodios]);

  const perfilAtivo = sessaoAD?.perfil ?? PERFIS_PILOTO[0];
  const podeAcederIT = sessaoAD ? podeAcederBackofficeIT(sessaoAD.perfil) : false;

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
    if (!sessaoAD) return;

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
  }, [sessaoAD, estadoBloqueio, politicaTimeoutAtiva]);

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

  const handleDesbloqueadoSessao = (metodo: 'pin_terreno' | SessaoAD['metodoAuth']) => {
    reiniciarTemporizadorAtividade();
    if (metodo === 'pin_terreno') {
      showToast('Ecrã desbloqueado. Visita e registos mantidos.');
    } else {
      showToast('Sessão retomada. Formulários em curso mantidos.');
    }
  };

  const handleAutenticado = (sessao: SessaoAD) => {
    setSessaoAD(sessao);
    ultimaAtividadeRef.current = Date.now();
    setEstadoBloqueio('ativa');
    if (podeAcederBackofficeIT(sessao.perfil)) {
      setActiveTab('backoffice');
    } else {
      setActiveTab('radar');
    }
    showToast(`Bem-vindo(a), ${sessao.perfil.nome}.`);
  };

  const handleTerminarSessao = () => {
    setSessaoAD(null);
    setEstadoBloqueio('ativa');
    setActiveTab('radar');
    setNotificacao(null);
    setUltimaSincronizacaoAuto(null);
  };

  const handleGuardarConfiguracaoIT = (novaConfig: ConfiguracaoIntegracaoIT) => {
    if (!podeAcederIT) {
      showToast('Permissão negada: apenas a Informática Hospitalar pode alterar endpoints.');
      return;
    }
    setState((prev) => ({
      ...prev,
      configuracaoIT: novaConfig,
    }));
    ultimaAtividadeRef.current = Date.now();
    setEstadoBloqueio('ativa');
    showToast(
      `Configuração IT guardada (Rede HFF: raio ${novaConfig.raioGeofenceHospitalMetros} m · Auto-sync ${
        novaConfig.sincronizacaoAutomaticaRedeHFF ? 'ativo' : 'manual'
      } · Timeouts ${novaConfig.timeoutClinicoMinutos}m/${novaConfig.timeoutBackofficeITMinutos}m/${novaConfig.timeoutTerrenoPinMinutos}m).`
    );
  };

  const handleReporDadosPiloto = () => {
    if (!podeAcederIT) return;
    setState(buildCleanSeedState());
    setHl7Counter(0);
    setUltimoOtimizacao(null);
    setEstadoRedeTerreno('4g_rua');
    setCenarioLocalizacao('em_rota_amadora');
    setCoordsDispositivo(COORDS_CENARIOS_TERRENO.em_rota_amadora);
    setUltimaSincronizacaoAuto(null);
    showToast('Dados sintéticos do piloto repostos para o estado inicial.');
  };

  const handlePublicarPolitica = (
    rascunho: PoliticaElegibilidade,
    resumoAlteracao: string
  ) => {
    const res = aplicarAlteracaoPolitica(
      state.politicaElegibilidade,
      rascunho,
      perfilAtivo,
      resumoAlteracao
    );
    if (!res.ok) {
      showToast(res.erro);
      return;
    }
    setState((prev) => ({
      ...prev,
      politicaElegibilidade: res.politicaPublicada,
      auditoriaPolitica: [res.entradaAuditoria, ...prev.auditoriaPolitica],
    }));
    showToast(
      `Política ${res.politicaPublicada.policyId} publicada por ${perfilAtivo.nome}. Radar SU reavaliado imediatamente.`
    );
  };

  // --- Handlers: Backoffice IT HL7 Ingestion ---
  const handleGerarHL7 = () => {
    const novo = gerarCandidatoHL7(hl7Counter);
    setHl7Counter((c) => c + 1);
    setState((prev) => ({
      ...prev,
      candidatos: [novo, ...prev.candidatos],
    }));
    showToast(
      `Mensagem ${novo.hl7Tipo} ingerida no canal Mirth e encaminhada para o Radar SU (${novo.nome}).`
    );
  };

  // Edge Case #4: Active UHD patient returns to the Emergency Department
  const handleSimularRegressoSU = () => {
    const alvo = state.episodios.find(
      (e) => e.estado !== 'alta_concluida' && e.estado !== 'alerta_su'
    );
    if (!alvo) {
      showToast('Não há doentes UHD elegíveis para simular regresso ao SU.');
      return;
    }
    setState((prev) => ({
      ...prev,
      episodios: prev.episodios.map((e) =>
        e.id === alvo.id
          ? {
              ...e,
              estado: 'alerta_su',
              riscoPrioridade: 1,
              alertaSuDetalhe: `Entrada registada às ${nowHHMM()} no SU HFF — visita cancelada automaticamente.`,
            }
          : e
      ),
    }));
    showToast(
      `Evento ADT^A04 processado: ${alvo.nome} sinalizado em Camas Virtuais para cancelamento automático da visita.`
    );
  };

  const handleAtualizarCandidato = (atualizado: CandidatoSU) => {
    setState((prev) => ({
      ...prev,
      candidatos: prev.candidatos.map((c) => (c.id === atualizado.id ? atualizado : c)),
    }));
  };

  const handleSubmeterAvaliacaoUHD = (
    candidato: CandidatoSU,
    rascunho: RascunhoAvaliacaoUHD,
    equipaRecomendadaId?: string
  ) => {
    const decisaoDGS = avaliarCandidatoDGS(candidato, state.politicaElegibilidade);
    const vagasDisponiveis =
      CAPACIDADE_MAX_CAMAS - state.episodios.filter((e) => e.estado !== 'alta_concluida').length;
    // Repete a validação do formulário: nenhuma admissão é gravada sem passar por aqui
    const validacao = validarRascunhoAvaliacaoUHD(rascunho, vagasDisponiveis, {
      decisaoDGS,
      perfilAtivo,
    });
    if (!validacao.valido) {
      showToast(Object.values(validacao.errosPorCampo)[0]);
      return;
    }
    const hora = nowHHMM();
    const textoMoradaAtualizado =
      comporTextoMorada(rascunho.ruaAvTravessa, rascunho.numeroAndar) ||
      candidato.moradaInternamento.texto;
    const moradaAtualizada = {
      ...candidato.moradaInternamento,
      texto: textoMoradaAtualizado,
    };
    const cuidadorResumo = formatarResumoCuidador(rascunho);
    const pontoRefLimpo = rascunho.pontoReferencia.trim() || undefined;

    if (rascunho.admissaoUHD === 'sim') {
      const episodioExistente = state.episodios.find(
        (e) => e.candidatoOrigemId === candidato.id && e.estado !== 'alta_concluida'
      );

      const equipaDestino =
        equipaRecomendadaId ??
        episodioExistente?.equipaId ??
        state.equipas.find((e) => e.ativa)?.id ??
        state.equipas[0]?.id ??
        'eq-a';

      const episodioId = episodioExistente?.id ?? `ep-${Date.now()}`;
      const registoAvaliacao = construirRegistoAvaliacaoUHD({
        candidato,
        rascunho,
        decisaoDGS,
        perfilAtivo,
        episodioId,
        registadoEm: `Hoje ${hora}`,
      });

      const notasExcecao = registoAvaliacao.excecaoAdmissao
        ? [
            `${hora} · Admissão por exceção autorizada por ${perfilAtivo.nome}: ${registoAvaliacao.excecaoAdmissao.justificacao}`,
          ]
        : [];

      const maxOrdem = state.episodios
        .filter((e) => e.equipaId === equipaDestino)
        .reduce((max, e) => Math.max(max, e.ordemNaRota), 0);

      const novoOuAtualizadoEpisodio: EpisodioUHD = episodioExistente
        ? {
            ...episodioExistente,
            moradaInternamento: moradaAtualizada,
            dataTransferenciaPrevista: rascunho.dataTransferenciaPrevista || undefined,
            tipoTransporteAdmissao: rascunho.tipoTransporte || undefined,
            outroTipoTransporte:
              rascunho.tipoTransporte === 'outro'
                ? rascunho.outroTipoTransporte.trim() || undefined
                : undefined,
            fichaSobrevivencia: {
              ...episodioExistente.fichaSobrevivencia,
              andarElevador: rascunho.numeroAndar.trim() || episodioExistente.fichaSobrevivencia.andarElevador,
              cuidadorSecundario: cuidadorResumo,
              cuidadorPrincipalResumo: cuidadorResumo,
              doenteAutonomo: rascunho.cuidadorNaoAplicavelAutonomo,
              pontoReferencia: pontoRefLimpo ?? episodioExistente.fichaSobrevivencia.pontoReferencia,
            },
            notasEvolucao: [
              ...notasExcecao,
              `${hora} · ${LABELS_TIPO_AVALIACAO_UHD[registoAvaliacao.tipoAvaliacao]} UHD atualizada por ${perfilAtivo.nome}.`,
              ...episodioExistente.notasEvolucao,
            ],
          }
        : {
            id: episodioId,
            candidatoOrigemId: candidato.id,
            processo: candidato.processo.replace('HFF', 'UHD'),
            nome: candidato.nome,
            idade: candidato.idade,
            sexo: candidato.sexo,
            diagnostico: candidato.diagnostico,
            diaInternamento: 1,
            previsaoAltaDias: 4,
            altaHoje: false,
            estado: 'ativo',
            riscoPrioridade: 3,
            moradaFiscalHL7: candidato.moradaFiscalHL7,
            moradaInternamento: moradaAtualizada,
            fichaSobrevivencia: {
              codigoPredio: 'Confirmar na 1ª visita',
              andarElevador: rascunho.numeroAndar.trim() || 'Confirmar acesso',
              estacionamento: 'Moderado',
              notaEstacionamento: pontoRefLimpo
                ? `Referência: ${pontoRefLimpo}`
                : 'Validado na avaliação de admissão UHD.',
              campainha: 'Funcional',
              animais: 'Sem registo',
              cuidadorSecundario: cuidadorResumo,
              cuidadorPrincipalResumo: cuidadorResumo,
              doenteAutonomo: rascunho.cuidadorNaoAplicavelAutonomo,
              pontoReferencia: pontoRefLimpo,
            },
            sinaisVitaisAtuais: candidato.sinaisVitais,
            procedimentos: candidato.procedimentosPrevistos,
            prescricao: {
              versao: 1,
              descricao: `Plano admissão UHD (${candidato.codigoDiagnostico})`,
              janelaInicio: candidato.janelaHorariaSugerida.inicio,
              janelaFim: candidato.janelaHorariaSugerida.fim,
              atualizadoPor: perfilAtivo.nome,
              atualizadoEm: `Hoje ${hora}`,
            },
            competenciaNecessaria: candidato.competenciaNecessaria,
            duracaoVisitaMin: candidato.duracaoVisitaMin,
            equipaId: equipaDestino,
            ordemNaRota: maxOrdem + 1,
            visitaConcluidaHoje: false,
            tempoPrevistoMin: candidato.duracaoVisitaMin,
            atrasoAcumuladoMin: 0,
            dataTransferenciaPrevista: rascunho.dataTransferenciaPrevista || undefined,
            tipoTransporteAdmissao: rascunho.tipoTransporte || undefined,
            outroTipoTransporte:
              rascunho.tipoTransporte === 'outro'
                ? rascunho.outroTipoTransporte.trim() || undefined
                : undefined,
            notasEvolucao: [
              ...notasExcecao,
              `Admitido em UHD às ${hora} (${LABELS_TIPO_AVALIACAO_UHD[registoAvaliacao.tipoAvaliacao]} · ${candidato.moradaInternamento.freguesia}).`,
            ],
          };

      setState((prev) => ({
        ...prev,
        candidatos: prev.candidatos.map((c) =>
          c.id === candidato.id
            ? {
                ...c,
                moradaInternamento: moradaAtualizada,
                estadoTriagem: 'admitido',
                motivoRecusa: undefined,
              }
            : c
        ),
        episodios: episodioExistente
          ? prev.episodios.map((e) => (e.id === episodioId ? novoOuAtualizadoEpisodio : e))
          : [novoOuAtualizadoEpisodio, ...prev.episodios],
        avaliacoesUHD: [
          registoAvaliacao,
          ...prev.avaliacoesUHD.map((a) =>
            a.candidatoId === candidato.id && !a.episodioId ? { ...a, episodioId } : a
          ),
        ],
      }));

      showToast(
        `${candidato.nome} admitido em cama virtual UHD (${LABELS_TIPO_AVALIACAO_UHD[registoAvaliacao.tipoAvaliacao]} registada com dados para o Terreno).`
      );
      return;
    }

    // Não Admissão UHD -> guarda avaliação cronológica + registo de recusa com os 11 motivos oficiais
    const registoAvaliacao = construirRegistoAvaliacaoUHD({
      candidato,
      rascunho,
      decisaoDGS,
      perfilAtivo,
      registadoEm: `Hoje ${hora}`,
    });
    const motivosSelecionados = registoAvaliacao.motivosIncumprimento;
    const motivoPrincipal = motivosSelecionados[0] ?? 'outros';

    const registoRecusa: RegistoRecusa = {
      id: `rec-${Date.now()}`,
      candidatoId: candidato.id,
      avaliacaoId: registoAvaliacao.id,
      candidatoNome: candidato.nome,
      diagnostico: candidato.diagnostico,
      freguesia: candidato.moradaInternamento.freguesia,
      motivo: motivoPrincipal,
      motivos: motivosSelecionados,
      outroMotivoTexto: registoAvaliacao.outrosMotivosTexto || undefined,
      data: `Hoje ${hora}`,
    };

    setState((prev) => ({
      ...prev,
      candidatos: prev.candidatos.map((c) =>
        c.id === candidato.id
          ? {
              ...c,
              moradaInternamento: moradaAtualizada,
              estadoTriagem: 'recusado',
              motivoRecusa: motivoPrincipal,
            }
          : c
      ),
      recusas: [registoRecusa, ...prev.recusas],
      avaliacoesUHD: [registoAvaliacao, ...prev.avaliacoesUHD],
    }));

    showToast(
      `${LABELS_TIPO_AVALIACAO_UHD[registoAvaliacao.tipoAvaliacao]} de não admissão registada para ${candidato.nome} (${motivosSelecionados.length} motivo(s) oficiais HFF).`
    );
  };

  // --- Handlers: Camas Virtuais & Capacidade ---
  const handleToggleEquipaAtiva = (equipaId: string) => {
    setState((prev) => ({
      ...prev,
      equipas: prev.equipas.map((eq) =>
        eq.id === equipaId ? { ...eq, ativa: !eq.ativa } : eq
      ),
    }));
  };

  const handleOtimizarRotas = () => {
    const res = otimizarRotasVRP(state.equipas, state.episodios, fatorTransito);
    setState((prev) => ({
      ...prev,
      episodios: res.episodiosOtimizados,
      kmPoupadosHoje: Number((prev.kmPoupadosHoje + res.kmPoupados).toFixed(1)),
    }));
    setUltimoOtimizacao({
      kmPoupados: res.kmPoupados,
      minutosPoupados: res.minutosPoupados,
    });
    const detalheJanelas =
      res.violacoesResolvidas > 0
        ? ` · ${res.violacoesResolvidas} conflito(s) de janela resolvido(s)`
        : '';
    showToast(
      `Rotas otimizadas (${res.rotasDepois.length} equipas ativas · -${res.kmPoupados} km / -${res.minutosPoupados} min${detalheJanelas}).`
    );
  };

  const handleResolverLoneWorker = (episodioId: string) => {
    setState((prev) => ({
      ...prev,
      episodios: prev.episodios.map((e) =>
        e.id === episodioId ? { ...e, loneWorkerOverdue: false } : e
      ),
    }));
    showToast('Contacto com a equipa confirmado.');
  };

  const handleCancelarVisitaDoenteSU = (episodioId: string) => {
    setState((prev) => ({
      ...prev,
      episodios: prev.episodios.map((e) =>
        e.id === episodioId ? { ...e, estado: 'alta_concluida' } : e
      ),
    }));
    showToast('Visita removida da rota de hoje — equipa avisada.');
  };

  const handleAlterarPrescricaoServidor = (episodioId: string) => {
    setState((prev) => ({
      ...prev,
      episodios: prev.episodios.map((e) =>
        e.id === episodioId
          ? {
              ...e,
              prescricao: {
                ...e.prescricao,
                versao: e.prescricao.versao + 1,
                descricao: `${e.prescricao.descricao} (dose ajustada)`,
                atualizadoPor: 'Dr. Tiago Mendes (Coordenação UHD)',
                atualizadoEm: `Hoje ${nowHHMM()}`,
              },
            }
          : e
      ),
    }));
    showToast('Prescrição atualizada. A equipa será alertada se houver divergência.');
  };

  const handleResolverConflito = (
    conflitoId: string,
    decisao: 'manter_servidor_anexar_registo' | 'validar_administracao_terreno'
  ) => {
    setState((prev) => ({
      ...prev,
      conflitos: prev.conflitos.map((c) =>
        c.id === conflitoId ? { ...c, resolvido: true, resolucao: decisao } : c
      ),
    }));
    showToast('Divergência de prescrição resolvida.');
  };

  // --- Handlers: Mapa GIS & Rotas ---
  const handleTransferirDoenteEquipa = (episodioId: string, novaEquipaId: string) => {
    setState((prev) => {
      const maxOrdem = prev.episodios
        .filter((e) => e.equipaId === novaEquipaId && e.id !== episodioId)
        .reduce((m, e) => Math.max(m, e.ordemNaRota), 0);
      return {
        ...prev,
        episodios: prev.episodios.map((e) =>
          e.id === episodioId ? { ...e, equipaId: novaEquipaId, ordemNaRota: maxOrdem + 1 } : e
        ),
      };
    });
    showToast('Doente transferido de viatura com recálculo imediato de ETAs e mala.');
  };

  const handleReordenarParagem = (episodioId: string, direcao: 'up' | 'down') => {
    setState((prev) => {
      const alvo = prev.episodios.find((e) => e.id === episodioId);
      if (!alvo) return prev;
      const mesmaEquipa = prev.episodios
        .filter(
          (e) =>
            e.equipaId === alvo.equipaId &&
            e.estado !== 'alta_concluida' &&
            e.estado !== 'alerta_su'
        )
        .sort((a, b) => a.ordemNaRota - b.ordemNaRota);

      const idx = mesmaEquipa.findIndex((e) => e.id === episodioId);
      const swapIdx = direcao === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= mesmaEquipa.length) return prev;

      const reordered = [...mesmaEquipa];
      [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
      const ordemMap = new Map(reordered.map((ep, i) => [ep.id, i + 1]));

      return {
        ...prev,
        episodios: prev.episodios.map((e) =>
          ordemMap.has(e.id) ? { ...e, ordemNaRota: ordemMap.get(e.id)! } : e
        ),
      };
    });
  };

  const handleConfirmarPinCandidato = (candidatoId: string, coords: Coordenadas) => {
    setState((prev) => ({
      ...prev,
      candidatos: prev.candidatos.map((c) =>
        c.id === candidatoId
          ? {
              ...c,
              moradaInternamento: {
                ...c.moradaInternamento,
                coords,
                pinConfirmadoManualmente: true,
              },
            }
          : c
      ),
    }));
    setCandidatoAjustePinId(null);
    setActiveTab('radar');
    showToast('Pin ajustado manualmente no mapa. Morada desbloqueada para admissão e rota.');
  };

  // --- Handlers: Mala & Logística Inversa ---
  const handleToggleItemMala = (itemKey: string) => {
    setState((prev) => ({
      ...prev,
      malaCheckedIds: {
        ...prev.malaCheckedIds,
        [itemKey]: !prev.malaCheckedIds[itemKey],
      },
    }));
  };

  const handleEntregarAmostraLab = (amostraId: string) => {
    setState((prev) => ({
      ...prev,
      amostras: prev.amostras.map((a) =>
        a.id === amostraId
          ? { ...a, estado: 'entregue_laboratorio', entregueEm: nowHHMM() }
          : a
      ),
    }));
    showToast('Entrega de amostra biológica confirmada no laboratório HFF.');
  };

  const handleAvancarEstadoEquipamento = (equipamentoId: string) => {
    setState((prev) => ({
      ...prev,
      equipamentos: prev.equipamentos.map((eqp) => {
        if (eqp.id !== equipamentoId) return eqp;
        const next = proximoEstadoEquipamento(eqp.estado);
        return {
          ...eqp,
          estado: next,
          episodioId: next === 'pronto' ? undefined : eqp.episodioId,
          nomeDoente: next === 'pronto' ? undefined : eqp.nomeDoente,
          ultimaAtualizacao: `Hoje ${nowHHMM()}`,
        };
      }),
    }));
  };

  // --- Handlers: Modo Terreno Offline-First ---
  const appendFieldEvent = (
    episodio: EpisodioUHD,
    tipo: EventoClinicoLog['tipo'],
    resumo: string,
    payload: Record<string, unknown>,
    basePrescricaoVersaoOverride?: number,
    sincronizadoOverride?: boolean
  ) => {
    const sincronizadoImediato =
      sincronizadoOverride ??
      (estadoRedeTerreno === 'rede_hospital_hff' &&
        state.configuracaoIT.sincronizacaoAutomaticaRedeHFF);
    const ev: EventoClinicoLog = {
      id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      episodioId: episodio.id,
      equipaId: episodio.equipaId,
      tipo,
      timestamp: nowHHMM(),
      criadoOffline: modoAviao,
      sincronizado: sincronizadoImediato,
      basePrescricaoVersao: basePrescricaoVersaoOverride ?? episodio.prescricao.versao,
      payload,
      resumo,
    };
    setState((prev) => ({
      ...prev,
      eventosLog: [ev, ...prev.eventosLog],
    }));
  };

  const handleRegistarCheckIn = (
    episodioId: string,
    modo: 'gps_geofence' | 'manual_override',
    distanciaMetros: number
  ) => {
    const ep = state.episodios.find((e) => e.id === episodioId);
    if (!ep) return;
    const hora = nowHHMM();
    setState((prev) => ({
      ...prev,
      episodios: prev.episodios.map((e) =>
        e.id === episodioId
          ? { ...e, checkInAt: hora, checkInModo: modo, loneWorkerOverdue: false }
          : e
      ),
    }));
    appendFieldEvent(
      ep,
      'check_in',
      modo === 'gps_geofence'
        ? `Check-in EVV por GPS local (${distanciaMetros}m)`
        : `Check-in manual (deriva GPS ${distanciaMetros}m)`,
      { modo, distanciaMetros }
    );
  };

  const handleRegistarSinaisVitais = (episodioId: string, vitais: SinaisVitais) => {
    const ep = state.episodios.find((e) => e.id === episodioId);
    if (!ep) return;
    const cls = classificarSinaisVitais(vitais);
    const reavHora = new Date(Date.now() + 60 * 60000).toLocaleTimeString('pt-PT', {
      hour: '2-digit',
      minute: '2-digit',
    });

    setState((prev) => ({
      ...prev,
      episodios: prev.episodios.map((e) =>
        e.id === episodioId
          ? {
              ...e,
              sinaisVitaisAtuais: vitais,
              estado:
                cls.nivel === 'critico'
                  ? 'alerta_clinico'
                  : cls.nivel === 'desvio_ligeiro'
                    ? 'reavaliacao_60m'
                    : e.altaHoje
                      ? 'alta_prevista'
                      : 'ativo',
              riscoPrioridade:
                cls.nivel === 'critico' ? 1 : cls.nivel === 'desvio_ligeiro' ? 1 : e.riscoPrioridade,
              reavaliacaoAte: cls.nivel === 'desvio_ligeiro' ? reavHora : undefined,
            }
          : e
      ),
    }));

    appendFieldEvent(
      ep,
      'sinais_vitais',
      `Sinais vitais: PA ${vitais.pas}/${vitais.pad}, FC ${vitais.fc}, SpO2 ${vitais.spo2}%, Temp ${vitais.temp}°C (${cls.nivel})`,
      { vitais, classificacao: cls.nivel }
    );
  };

  const handleRegistarAdministracao = (episodioId: string, nota: string) => {
    const ep = state.episodios.find((e) => e.id === episodioId);
    if (!ep) return;
    // Outside HFF internal network (4G or offline), simulate team acting on cached prescription version if server bumped it
    const versaoBase =
      estadoRedeTerreno !== 'rede_hospital_hff'
        ? Math.max(1, ep.prescricao.versao - (ep.prescricao.versao > 1 ? 1 : 0))
        : ep.prescricao.versao;
    appendFieldEvent(ep, 'administracao_terapeutica', nota, { nota }, versaoBase);
  };

  const handleRegistarColheitaSangue = (
    episodioId: string,
    tipoAnalise: string,
    refrigerada: boolean
  ) => {
    const ep = state.episodios.find((e) => e.id === episodioId);
    if (!ep) return;
    const novaAmostra: AmostraBiologica = {
      id: `amo-${Date.now()}`,
      episodioId: ep.id,
      nomeDoente: ep.nome,
      equipaId: ep.equipaId,
      tipoAnalise,
      refrigerada,
      colhidaEmMs: Date.now(),
      limiteEstabilidadeMin: refrigerada ? 180 : 120,
      estado: 'em_transporte',
    };
    setState((prev) => ({
      ...prev,
      amostras: [novaAmostra, ...prev.amostras],
    }));
    appendFieldEvent(
      ep,
      'colheita_sangue',
      `Colheita de sangue (${tipoAnalise}) · estabilidade ${novaAmostra.limiteEstabilidadeMin} min`,
      { tipoAnalise, refrigerada }
    );
  };

  const handleRegistarAtrasoCascata = (episodioId: string, minutos: 15 | 30 | 60) => {
    const ep = state.episodios.find((e) => e.id === episodioId);
    if (!ep) return;
    setState((prev) => ({
      ...prev,
      episodios: prev.episodios.map((e) =>
        e.id === episodioId
          ? { ...e, atrasoAcumuladoMin: e.atrasoAcumuladoMin + minutos }
          : e
      ),
    }));
    appendFieldEvent(
      ep,
      'atraso_cascata',
      `Atraso em cascata (+${minutos} min) reportado no domicílio`,
      { minutos }
    );
  };

  const handleRegistarCheckOut = (
    episodioId: string,
    notaFinal: string,
    acaoEquipamento?: 'recolhido_viatura' | 'recolha_posterior'
  ) => {
    const ep = state.episodios.find((e) => e.id === episodioId);
    if (!ep) return;
    const hora = nowHHMM();

    setState((prev) => ({
      ...prev,
      episodios: prev.episodios.map((e) =>
        e.id === episodioId
          ? {
              ...e,
              visitaConcluidaHoje: true,
              checkOutAt: hora,
              loneWorkerOverdue: false,
              notasEvolucao: [`${hora} · ${notaFinal}`, ...e.notasEvolucao],
            }
          : e
      ),
      equipamentos:
        acaoEquipamento === 'recolhido_viatura'
          ? prev.equipamentos.map((eqp) =>
              eqp.episodioId === episodioId && eqp.estado === 'em_domicilio'
                ? { ...eqp, estado: 'recolhido', ultimaAtualizacao: `Hoje ${hora}` }
                : eqp
            )
          : prev.equipamentos,
    }));

    appendFieldEvent(ep, 'check_out', `Check-out concluído: ${notaFinal}`, {
      notaFinal,
      acaoEquipamento,
    });
  };

  const handleRegistarMonitorizacaoVisita = (registo: RegistoMonitorizacaoVisita) => {
    const ep = state.episodios.find((e) => e.id === registo.episodioId);
    if (!ep) return;

    const emModoTerreno = registo.contextoOrigem === 'terreno';
    const sincronizadoMonitorizacao = emModoTerreno
      ? estadoRedeTerreno === 'rede_hospital_hff' &&
        state.configuracaoIT.sincronizacaoAutomaticaRedeHFF
      : true;
    const registoNormalizado: RegistoMonitorizacaoVisita = {
      ...registo,
      criadoOffline: emModoTerreno ? modoAviao : false,
      sincronizado: sincronizadoMonitorizacao,
    };

    const pedidoEscalonado = avaliarEscalonamentoP2P4(
      registoNormalizado,
      ep,
      state.equipas,
      fatorTransito
    );
    const encerraNaoProgramada =
      registoNormalizado.incluiPresencial &&
      registoNormalizado.presencial?.modalidade === 'nao_programada';
    const nivelTel = registoNormalizado.telefonica?.nivelPrevencao;

    setState((prev) => ({
      ...prev,
      monitorizacoes: [registoNormalizado, ...prev.monitorizacoes],
      pedidosNaoProgramados: pedidoEscalonado
        ? [pedidoEscalonado, ...prev.pedidosNaoProgramados]
        : encerraNaoProgramada
          ? prev.pedidosNaoProgramados.map((p) =>
              p.episodioId === ep.id && p.estado !== 'resolvida'
                ? { ...p, estado: 'resolvida' }
                : p
            )
          : prev.pedidosNaoProgramados,
      episodios: prev.episodios.map((e) => {
        if (e.id !== ep.id) return e;
        return {
          ...e,
          ultimoNivelPrevencao:
            nivelTel === 'P1' || nivelTel === 'P2' || nivelTel === 'P3' || nivelTel === 'P4'
              ? nivelTel
              : e.ultimoNivelPrevencao,
          visitaNaoProgramadaPendente: pedidoEscalonado
            ? true
            : encerraNaoProgramada
              ? false
              : e.visitaNaoProgramadaPendente,
          riscoPrioridade: pedidoEscalonado ? 1 : e.riscoPrioridade,
        };
      }),
    }));

    const modalidades: string[] = [];
    if (registoNormalizado.incluiPresencial) {
      modalidades.push(
        registoNormalizado.presencial?.modalidade === 'nao_programada'
          ? 'Presencial (Não prog.)'
          : 'Presencial (Prog.)'
      );
    }
    if (registoNormalizado.incluiTelefonica) {
      modalidades.push(nivelTel ? `Telefónica (${nivelTel})` : 'Telefónica');
    }

    appendFieldEvent(
      ep,
      'monitorizacao_visita',
      `Monitorização HFF registada: ${modalidades.join(' + ')}`,
      {
        monitorizacaoId: registoNormalizado.id,
        incluiPresencial: registoNormalizado.incluiPresencial,
        incluiTelefonica: registoNormalizado.incluiTelefonica,
        nivelPrevencao: nivelTel ?? null,
      },
      undefined,
      sincronizadoMonitorizacao
    );

    if (pedidoEscalonado) {
      showToast(
        `Alerta ${pedidoEscalonado.nivelPrevencao} criado para ${ep.nome}: sugerida visita não programada com ${pedidoEscalonado.equipaSugeridaNome} (~${pedidoEscalonado.tempoDeslocacaoEstMin} min).`
      );
    } else if (!sincronizadoMonitorizacao) {
      showToast(
        `Monitorização de ${ep.nome} guardada em fila local (será sincronizada automaticamente na rede interna HFF).`
      );
    } else {
      showToast(
        `Monitorização de visita registada para ${ep.nome} (${modalidades.join(' + ')}).`
      );
    }
  };

  const handleAgendarVisitaNaoProgramada = (pedidoId: string) => {
    const pedido = state.pedidosNaoProgramados.find((p) => p.id === pedidoId);
    if (!pedido) return;
    const hora = nowHHMM();

    setState((prev) => {
      const maxOrdemEquipa = prev.episodios
        .filter((e) => e.equipaId === pedido.equipaSugeridaId && e.id !== pedido.episodioId)
        .reduce((max, e) => Math.max(max, e.ordemNaRota), 0);

      return {
        ...prev,
        pedidosNaoProgramados: prev.pedidosNaoProgramados.map((p) =>
          p.id === pedidoId ? { ...p, estado: 'agendada_rota' } : p
        ),
        episodios: prev.episodios.map((e) => {
          if (e.id !== pedido.episodioId) return e;
          const mudouEquipa = e.equipaId !== pedido.equipaSugeridaId;
          return {
            ...e,
            equipaId: pedido.equipaSugeridaId,
            ordemNaRota: mudouEquipa ? maxOrdemEquipa + 1 : e.ordemNaRota,
            visitaConcluidaHoje: false,
            visitaNaoProgramadaPendente: true,
            competenciaNecessaria: pedido.competenciaRequerida,
            riscoPrioridade: 1,
            notasEvolucao: [
              `${hora} · Visita não programada (${pedido.nivelPrevencao}) adicionada à rota de ${pedido.equipaSugeridaNome}.`,
              ...e.notasEvolucao,
            ],
          };
        }),
      };
    });

    showToast(
      `Visita não programada (${pedido.nivelPrevencao}) de ${pedido.nomeDoente} adicionada à rota de ${pedido.equipaSugeridaNome}.`
    );
  };

  const handleResolverPedidoNaoProgramado = (pedidoId: string) => {
    const pedido = state.pedidosNaoProgramados.find((p) => p.id === pedidoId);
    if (!pedido) return;

    setState((prev) => ({
      ...prev,
      pedidosNaoProgramados: prev.pedidosNaoProgramados.map((p) =>
        p.id === pedidoId ? { ...p, estado: 'resolvida' } : p
      ),
      episodios: prev.episodios.map((e) =>
        e.id === pedido.episodioId
          ? { ...e, visitaNaoProgramadaPendente: false }
          : e
      ),
    }));
    showToast(`Alerta ${pedido.nivelPrevencao} de ${pedido.nomeDoente} marcado como resolvido.`);
  };

  const executarSincronizacaoLote = useCallback(
    (origem: 'automatica_rede_hff' | 'manual') => {
      if (eventosOfflinePendentes.length === 0) return;
      const res = sincronizarEventosOffline(eventosOfflinePendentes, state.episodios);
      const syncedIds = new Set(res.eventosSincronizados.map((e) => e.id));
      const hora = nowHHMM();
      const totalEnviados = res.eventosSincronizados.length;
      const totalConflitos = res.novosConflitos.length;
      const totalSemConflito = Math.max(0, totalEnviados - totalConflitos);

      setState((prev) => ({
        ...prev,
        eventosLog: prev.eventosLog.map((ev) =>
          syncedIds.has(ev.id) ? { ...ev, sincronizado: true } : ev
        ),
        monitorizacoes: prev.monitorizacoes.map((m) =>
          m.sincronizado ? m : { ...m, sincronizado: true }
        ),
        conflitos: [...res.novosConflitos, ...prev.conflitos],
      }));
      setRotaDescarregadaEm(hora);
      setUltimaSincronizacaoAuto({
        origem,
        horario: hora,
        totalEnviados,
        totalSemConflito,
        totalConflitos,
      });

      const prefixo =
        origem === 'automatica_rede_hff'
          ? 'Rede interna HFF detetada — sincronização automática concluída'
          : 'Sincronização manual concluída';

      if (totalConflitos > 0) {
        setNotificacao(
          `${prefixo}: ${totalSemConflito} registo(s) sem conflito sincronizados e ${totalConflitos} conflito(s) clínico(s) enviados para Camas Virtuais (sem sobrescrever).`
        );
      } else {
        setNotificacao(
          `${prefixo}: ${totalEnviados} evento(s) clínicos sincronizados com o servidor HFF.`
        );
      }
    },
    [eventosOfflinePendentes, state.episodios]
  );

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
    if (!sessaoAD) return;
    if (!decisaoSyncHibrida.deveDispararAutoSync) return;
    executarSincronizacaoLote('automatica_rede_hff');
  }, [sessaoAD, decisaoSyncHibrida.deveDispararAutoSync, executarSincronizacaoLote]);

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
    if (eventosOfflinePendentes.length > 0) {
      showToast('Sincronize os registos pendentes antes de limpar o dispositivo.');
      return;
    }
    const estadoLimpo = removerDadosClinicosDispositivo(state);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(estadoLimpo));
    } catch {
      showToast('Não foi possível apagar os dados deste dispositivo. Contacte a Informática.');
      return;
    }
    setState(estadoLimpo);
    setRotaDescarregadaEm(null);
    setEpisodioFocoTerrenoId(null);
    setCandidatoAjustePinId(null);
    setUltimoOtimizacao(null);
    setUltimaSincronizacaoAuto(null);
    setLimpezasDispositivo((n) => n + 1);
    showToast('Dados de doentes apagados deste dispositivo.');
  };

  const navClinica: {
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: typeof Activity;
    count?: number;
  }[] = [
    { id: 'radar', label: 'Radar SU', shortLabel: 'Radar', icon: Activity, count: pendentesSUCount },
    {
      id: 'camas',
      label: 'Camas Virtuais',
      shortLabel: 'Camas',
      icon: BedDouble,
      count:
        conflitosAbertosCount + pedidosNaoProgramadosPendentesCount > 0
          ? conflitosAbertosCount + pedidosNaoProgramadosPendentesCount
          : undefined,
    },
    { id: 'mapa', label: 'Mapa & Rotas', shortLabel: 'Mapa', icon: MapIcon },
    { id: 'mala', label: 'Mala & Logística', shortLabel: 'Mala', icon: BriefcaseMedical },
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
    { id: 'criterios', label: 'Critérios & Regras', shortLabel: 'Critérios', icon: SlidersHorizontal },
    { id: 'gestao', label: 'Impacto & Gestão', shortLabel: 'Gestão', icon: BarChart3 },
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
  const mobileNavItems = podeAcederIT
    ? [...navClinica.slice(0, 5), ...navIT]
    : [...navClinica, navGovernacao[0]];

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

  if (!sessaoAD) {
    return (
      <LoginADView
        configuracaoIT={state.configuracaoIT}
        themeMode={themeMode}
        onChangeThemeMode={setThemeMode}
        onAutenticado={handleAutenticado}
      />
    );
  }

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
              onClick={() => setActiveTab(activeTab === 'terreno' ? 'radar' : 'terreno')}
            >
              {activeTab === 'terreno' ? (
                <>
                  <span className="hidden sm:inline">Voltar à Coordenação</span>
                  <span className="sm:hidden">Coordenação</span>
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
                <span className="text-[11px] text-[var(--eds-text-icon-label)] whitespace-nowrap">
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
                <div className="px-3 pt-3 pb-2 border-b border-[var(--eds-border-subtle-divider)] flex items-center justify-between">
                  <EdsThemeToggle theme={themeMode} onChange={setThemeMode} />
                  <span className="text-xs text-[var(--eds-text-icon-label)]">Tema</span>
                </div>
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
                  <EdsButton
                    variant="neutral"
                    size="sm"
                    onClick={() => {
                      setMobileNavOpen(false);
                      handleBloquearSessaoAgora('bloqueio_manual');
                    }}
                    className="w-full"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Bloquear Ecrã
                  </EdsButton>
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
            {/* Official EDS Top Theme Toggle inside Side Navigation */}
            <div
              className={`border-b border-[var(--eds-border-subtle-divider)] flex items-center ${
                sideNavCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
              }`}
            >
              <EdsThemeToggle
                theme={themeMode}
                onChange={setThemeMode}
                compact={sideNavCollapsed}
              />
              {!sideNavCollapsed && (
                <span className="text-xs text-[var(--eds-text-icon-label)]">
                  {themeMode === 'light' ? 'Modo Claro' : 'Modo Escuro'}
                </span>
              )}
            </div>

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
                      <div className="font-mono-tabular text-[11px] text-[var(--eds-navigation-active)] truncate">
                        {grupoPrincipalAD} · {politicaTimeoutAtiva.limiteMinutos}m
                      </div>
                    )}
                  </div>
                  <EdsButton
                    variant="neutral"
                    size="sm"
                    onClick={() => handleBloquearSessaoAgora('bloqueio_manual')}
                    className="w-full"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Bloquear Ecrã
                  </EdsButton>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleBloquearSessaoAgora('bloqueio_manual')}
                  aria-label="Bloquear Ecrã"
                  title="Bloquear Ecrã"
                  className="w-9 h-9 mx-auto flex items-center justify-center rounded-[var(--eds-shape-small)] border border-[var(--eds-border-default)] bg-[var(--eds-background-fill-01)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                </button>
              )}
            </div>
          </aside>

          {/* Main Workspace Canvas */}
          <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
            {/* Live EDS System Notification Feedback */}
            {notificacao && (
              <div className="px-4 sm:px-6 pt-4 max-w-[1440px] w-full mx-auto">
                <EdsSystemNotification
                  severity="info"
                  onDismiss={() => setNotificacao(null)}
                >
                  {notificacao}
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
              onCancelarVisitaDoenteSU={handleCancelarVisitaDoenteSU}
              onAlterarPrescricaoServidor={handleAlterarPrescricaoServidor}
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
            <ModoTerrenoView
              key={`terreno-${limpezasDispositivo}`}
              perfilAtivo={perfilAtivo}
              fatorTransito={fatorTransito}
              equipas={state.equipas}
              episodios={state.episodios}
              equipamentos={state.equipamentos}
              monitorizacoes={state.monitorizacoes}
              eventosOfflinePendentes={eventosOfflinePendentes}
              conflitosAbertosCount={conflitosAbertosCount}
              modoAviao={modoAviao}
              estadoRedeTerreno={estadoRedeTerreno}
              cenarioLocalizacao={cenarioLocalizacao}
              coordsDispositivo={coordsDispositivo}
              configuracaoIT={state.configuracaoIT}
              ultimaSincronizacaoAuto={ultimaSincronizacaoAuto}
              rotaDescarregadaEm={rotaDescarregadaEm}
              tamanhoCacheKb={tamanhoCacheKb}
              episodioFocoId={episodioFocoTerrenoId}
              timeoutTerrenoPinMinutos={state.configuracaoIT.timeoutTerrenoPinMinutos}
              onToggleModoAviao={handleToggleModoAviao}
              onAplicarCenarioRedeHFF={handleAplicarCenarioRedeHFF}
              onAtualizarGpsDispositivo={handleAtualizarGpsDispositivo}
              onDispensarResultadoSync={() => setUltimaSincronizacaoAuto(null)}
              onAbrirConflitosCamas={() => setActiveTab('camas')}
              onDescarregarRota={() => {
                setRotaDescarregadaEm(nowHHMM());
                showToast('Rota do dia guardada no dispositivo.');
              }}
              onSincronizarLote={() => executarSincronizacaoLote('manual')}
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
              episodios={state.episodios}
              candidatos={state.candidatos}
              recusas={state.recusas}
              monitorizacoes={state.monitorizacoes}
              pedidosNaoProgramados={state.pedidosNaoProgramados}
              kmPoupadosHoje={state.kmPoupadosHoje}
              politicaAtiva={state.politicaElegibilidade}
            />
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
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--eds-navigation-background)] border-t border-[var(--eds-border-subtle-divider)] grid grid-cols-6 h-14"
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
        </nav>
      </div>

      <SessionTimeoutOverlay
        estado={estadoBloqueio}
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
