import { horaLisboa } from '../../shared/datas';
import { lerRascunhoGuardado, prefixoRascunhos, useRascunhoGuardado } from './useRascunhoGuardado';
import { localizacaoFiavel } from '../engine/uhdAssessment';
import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  CloudOff,
  CloudUpload,
  Crosshair,
  ExternalLink,
  FlaskConical,
  Home,
  Phone,
  KeyRound,
  MapPin,
  Navigation,
  SlidersHorizontal,
  Syringe,
  Trash2,
  Wifi,
} from 'lucide-react';
import type {
  CenarioLocalizacaoTerreno,
  ConfiguracaoIntegracaoIT,
  Coordenadas,
  EpisodioUHD,
  EquipaTurno,
  EquipamentoHospitalar,
  EstadoRedeTerreno,
  EventoClinicoLog,
  PerfilUtilizador,
  RegistoMonitorizacaoVisita,
  ResultadoEnvio,
  ResultadoSincronizacaoAuto,
  SinaisVitais,
} from '../types/uhd';
import {
  gerarDeepLinksNavegacao,
  verificarGeofenceOffline,
} from '../engine/geoRouting';
import { avaliarDecisaoSincronizacaoHibrida } from '../engine/hospitalSync';
import { classificarSinaisVitais, LABELS_PROCEDIMENTO } from '../engine/clinicalOps';
import type { DescricaoRecusado } from '../api/aplicacaoLocal';
import { NOTA_CHECKOUT_DEFEITO } from '../dominio/notas';
import {
  escolhaInicial,
  rascunhoVisita,
  visitaAtiva,
  SEM_NEWS2,
  visitasDaEquipa,
  type RascunhoVisita,
} from '../dominio/visitaAtiva';
import { vitaisAConfirmar } from '../../shared/limitesVitais';
import { lerNews2, lerVitais, rotuloMedicao } from '../dominio/vitaisUi';
import { MonitorizacaoVisitaForm } from './MonitorizacaoVisitaForm';
import { HistoricoMonitorizacaoList } from './HistoricoMonitorizacaoList';
import { LABELS_CONSCIENCIA } from '../engine/news2';
import { News2 } from './News2';
import { semPlanoSePiorar } from '../dominio/fichaUi';
import type { EnviarFicha } from './ficha/FormFicha';
import { SeccaoHospital } from './ficha/SeccaoHospital';
import { AvisoAlergias, LerEscalada, SeccaoNotas } from './ficha/SeccoesFicha';
import {
  EdsBadge,
  EdsButton,
  EdsKeyValue,
  EdsPatientBanner,
  EdsSystemNotification,
  EdsTabs,
} from './eds/EdsPrimitives';
import { contar } from '../../shared/texto';

interface ModoTerrenoViewProps {
  perfilAtivo: PerfilUtilizador;
  fatorTransito: number;
  equipas: EquipaTurno[];
  episodios: EpisodioUHD[];
  equipamentos: EquipamentoHospitalar[];
  monitorizacoes: RegistoMonitorizacaoVisita[];
  eventosOfflinePendentes: EventoClinicoLog[];
  /** Ações feitas sem rede, guardadas no dispositivo e ainda por enviar ao servidor. */
  filaOfflineCount: number;
  /** Registos feitos sem rede que o servidor não aceitou no reenvio, até o utilizador tomar conhecimento. */
  recusadosOffline: DescricaoRecusado[];
  onDispensarRecusado: (idComando: string) => void;
  conflitosAbertosCount: number;
  modoAviao: boolean;
  estadoRedeTerreno: EstadoRedeTerreno;
  cenarioLocalizacao: CenarioLocalizacaoTerreno;
  coordsDispositivo: Coordenadas;
  configuracaoIT: ConfiguracaoIntegracaoIT;
  /** Mostra o simulador de rede e localização. */
  modoDemo: boolean;
  ultimaSincronizacaoAuto: ResultadoSincronizacaoAuto | null;
  episodioFocoId: string | null;
  timeoutTerrenoPinMinutos: number;
  onToggleModoAviao: () => void;
  onAplicarCenarioRedeHFF: (
    rede: EstadoRedeTerreno,
    cenario: CenarioLocalizacaoTerreno
  ) => void;
  onAtualizarGpsDispositivo: (coords: Coordenadas) => void;
  onDispensarResultadoSync: () => void;
  onAbrirConflitosCamas: () => void;
  onSincronizarLote: () => void;
  onLimparCacheRGPD: () => void;
  onBloquearTerrenoPin: () => void;
  onRegistarCheckIn: (
    episodioId: string,
    modo: 'gps_geofence' | 'manual_override',
    distanciaMetros?: number
  ) => Promise<ResultadoEnvio>;
  onRegistarSinaisVitais: (
    episodioId: string,
    vitais: SinaisVitais,
    valoresConfirmados: boolean
  ) => Promise<ResultadoEnvio>;
  onRegistarAdministracao: (episodioId: string, nota: string) => Promise<ResultadoEnvio>;
  onRegistarColheitaSangue: (
    episodioId: string,
    tipoAnalise: string,
    refrigerada: boolean
  ) => Promise<ResultadoEnvio>;
  onRegistarAtrasoCascata: (episodioId: string, minutos: 15 | 30 | 60) => Promise<ResultadoEnvio>;
  onEscreverNota: (ep: EpisodioUHD, texto: string) => Promise<string | null>;
  onEnviarFicha: EnviarFicha;
  onRegistarMonitorizacaoVisita: (registo: RegistoMonitorizacaoVisita) => Promise<ResultadoEnvio>;
  onRegistarCheckOut: (
    episodioId: string,
    notaFinal: string,
    acaoEquipamento?: 'recolhido_viatura' | 'recolha_posterior'
  ) => Promise<ResultadoEnvio>;
}

const LABEL_ESTACIONAMENTO = {
  Facil: 'fácil',
  Moderado: 'moderado',
  Critico: 'difícil',
  PorConfirmar: 'por confirmar',
} as const;

/** Posição do telemóvel, ou `null` se não houver GPS, autorização ou resposta em 8 segundos. */
function lerPosicao(): Promise<Coordenadas | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 }
    );
  });
}

const ATALHOS_NOTA = [
  'Boa tolerância à perfusão EV, sem sinais inflamatórios no cateter.',
  'Cuidador presente e instruído sobre sinais de alarme.',
  'Penso renovado com evolução cicatricial favorável.',
  'Sem intercorrências clínicas durante a visita domiciliária.',
];

export function ModoTerrenoView({
  perfilAtivo,
  fatorTransito,
  equipas,
  episodios,
  equipamentos,
  monitorizacoes,
  eventosOfflinePendentes,
  filaOfflineCount,
  recusadosOffline,
  onDispensarRecusado,
  conflitosAbertosCount,
  modoAviao,
  estadoRedeTerreno,
  cenarioLocalizacao,
  coordsDispositivo,
  configuracaoIT,
  modoDemo,
  ultimaSincronizacaoAuto,
  episodioFocoId,
  timeoutTerrenoPinMinutos,
  onToggleModoAviao,
  onAplicarCenarioRedeHFF,
  onAtualizarGpsDispositivo,
  onDispensarResultadoSync,
  onAbrirConflitosCamas,
  onSincronizarLote,
  onLimparCacheRGPD,
  onBloquearTerrenoPin,
  onRegistarCheckIn,
  onRegistarSinaisVitais,
  onRegistarAdministracao,
  onRegistarColheitaSangue,
  onRegistarAtrasoCascata,
  onEscreverNota,
  onEnviarFicha,
  onRegistarMonitorizacaoVisita,
  onRegistarCheckOut,
}: ModoTerrenoViewProps) {
  const equipasAtivas = useMemo(() => equipas.filter((e) => e.ativa), [equipas]);
  const [inicial] = useState(() => escolhaInicial(episodios, equipasAtivas[0]?.id ?? 'eq-a', episodioFocoId));
  const [equipaId, setEquipaId] = useState<string>(inicial.equipaId);
  const [visitIdSelecionado, setVisitIdSelecionado] = useState<string>(inicial.visitaId);

  const visitasEquipa = useMemo(() => visitasDaEquipa(episodios, equipaId), [episodios, equipaId]);
  const episodioAtivo = useMemo(
    () => visitaAtiva(episodios, equipaId, visitIdSelecionado),
    [episodios, equipaId, visitIdSelecionado]
  );
  // Fixa o doente mostrado: uma atualização do estado nunca o troca por outro.
  if (episodioAtivo && episodioAtivo.id !== visitIdSelecionado) setVisitIdSelecionado(episodioAtivo.id);
  const teveAlta = episodioAtivo?.estado === 'alta_concluida';

  const idRascunho = (episodioId: string) => `${prefixoRascunhos(perfilAtivo.id)}visita:${episodioId}`;
  /** O que ficou por gravar deste doente, se a aplicação fechou a meio. */
  const comecarRascunho = (ep: EpisodioUHD | null): RascunhoVisita => {
    const guardado = ep && lerRascunhoGuardado<Partial<RascunhoVisita>>(idRascunho(ep.id));
    return { ...rascunhoVisita(ep), ...(guardado && { ...guardado.valor, feedback: guardado.aviso }) };
  };
  const [rascunho, setRascunho] = useState<RascunhoVisita>(() => comecarRascunho(episodioAtivo));
  // Outro doente no ecrã: nada do que foi preenchido passa para ele (ajuste durante o render).
  if (rascunho.episodioId !== (episodioAtivo?.id ?? '')) setRascunho(comecarRascunho(episodioAtivo));
  const { pas, pad, fc, spo2, temp, fr, oxigenio, consciencia, notaEvolucao, decisaoEquipAlta, feedback, abaMonitorizacao } = rascunho;
  useRascunhoGuardado(
    idRascunho(rascunho.episodioId),
    [pas, pad, fc, spo2, temp, fr, oxigenio, consciencia, notaEvolucao, decisaoEquipAlta].some((v) => v !== '')
      ? { pas, pad, fc, spo2, temp, fr, oxigenio, consciencia, notaEvolucao, decisaoEquipAlta }
      : undefined
  );
  /** Só altera o rascunho se o doente `id` ainda é o do ecrã (as respostas do servidor chegam mais tarde). */
  const alterarRascunho = (id: string, alterar: (r: RascunhoVisita) => Partial<RascunhoVisita>) =>
    setRascunho((r) => (r.episodioId === id ? { ...r, ...alterar(r) } : r));
  const preencher = (campos: Partial<RascunhoVisita>) => alterarRascunho(rascunho.episodioId, () => campos);
  /** Registo de terreno à espera da resposta do servidor (evita submissões repetidas). */
  const [aEnviar, setAEnviar] = useState(false);

  /**
   * Envia um registo e só mostra sucesso quando o servidor o gravou ('ok') ou ficou em fila ('em_fila').
   * Numa falha o erro já foi comunicado pela App e os campos ficam como estavam.
   */
  const enviarRegisto = async (
    envio: () => Promise<ResultadoEnvio>,
    mensagemOk: string,
    mensagemFila = `${mensagemOk} (guardado no dispositivo; será enviado ao regressar à rede).`
  ): Promise<ResultadoEnvio> => {
    if (aEnviar || teveAlta) return 'falhou';
    const id = rascunho.episodioId;
    setAEnviar(true);
    // O sucesso do registo anterior não pode ficar no ecrã se este falhar.
    alterarRascunho(id, () => ({ feedback: null }));
    try {
      const resultado = await envio();
      if (resultado === 'ok') alterarRascunho(id, () => ({ feedback: mensagemOk }));
      else if (resultado === 'em_fila') alterarRascunho(id, () => ({ feedback: mensagemFila }));
      return resultado;
    } finally {
      setAEnviar(false);
    }
  };
  const [estadoGpsReal, setEstadoGpsReal] = useState<string | null>(null);
  const [confirmarLimpezaComPendentes, setConfirmarLimpezaComPendentes] = useState(false);
  const [mostrarSimulador, setMostrarSimulador] = useState(false);

  const avaliacaoSyncHFF = useMemo(
    () =>
      avaliarDecisaoSincronizacaoHibrida({
        estadoRede: estadoRedeTerreno,
        coordsDispositivo,
        pendentesCount: eventosOfflinePendentes.length,
        sessaoBloqueada: false,
        config: configuracaoIT,
      }),
    [estadoRedeTerreno, coordsDispositivo, eventosOfflinePendentes.length, configuracaoIT]
  );

  const visitaRef = useRef<HTMLElement>(null);
  /** No telemóvel a visita fica por baixo da lista: escolher um doente leva até ela. */
  const escolherVisita = (id: string) => {
    setVisitIdSelecionado(id);
    if (window.matchMedia('(max-width: 63.99rem)').matches) {
      requestAnimationFrame(() => visitaRef.current?.scrollIntoView({ block: 'start' }));
    }
  };

  const handleLerGpsReal = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setEstadoGpsReal('GPS do navegador indisponível neste dispositivo; utilize os cenários HFF.');
      return;
    }
    setEstadoGpsReal('A obter posição GPS do dispositivo...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onAtualizarGpsDispositivo({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
        setEstadoGpsReal(
          `GPS real obtido (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`
        );
      },
      () => {
        setEstadoGpsReal(
          'Permissão GPS indisponível neste ambiente — mantenha os cenários de simulação HFF.'
        );
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const equipaAtivaObj = useMemo(
    () =>
      equipas.find((eq) => eq.id === (episodioAtivo?.equipaId ?? equipaId)) ??
      equipasAtivas[0],
    [equipas, equipaId, episodioAtivo, equipasAtivas]
  );

  const monitorizacoesEpisodioAtivo = useMemo(
    () =>
      episodioAtivo
        ? monitorizacoes.filter((m) => m.episodioId === episodioAtivo.id)
        : [],
    [monitorizacoes, episodioAtivo]
  );

  const equipamentosDoDoente = useMemo(
    () =>
      episodioAtivo
        ? equipamentos.filter(
            (eq) => eq.episodioId === episodioAtivo.id && eq.estado === 'em_domicilio'
          )
        : [],
    [equipamentos, episodioAtivo]
  );

  const bloqueioAltaEquipamento =
    Boolean(episodioAtivo?.altaHoje) &&
    equipamentosDoDoente.length > 0 &&
    decisaoEquipAlta === '';

  const navLinks = useMemo(
    () =>
      episodioAtivo
        ? gerarDeepLinksNavegacao(
            episodioAtivo.moradaInternamento.coords,
            // Localização por confirmar: navega pela morada escrita, não por um ponto que pode ser outra casa.
            localizacaoFiavel(episodioAtivo.moradaInternamento)
              ? undefined
              : [episodioAtivo.moradaInternamento.texto, episodioAtivo.moradaInternamento.codigoPostal, episodioAtivo.moradaInternamento.freguesia]
                  .filter(Boolean)
                  .join(', ')
          )
        : null,
    [episodioAtivo]
  );

  /** Chegada «por GPS» só com uma leitura real do telemóvel perto da casa; sem ela, é um registo à mão. */
  const registarChegada = async (ep: EpisodioUHD): Promise<ResultadoEnvio> => {
    const gps = localizacaoFiavel(ep.moradaInternamento) ? await lerPosicao() : null;
    if (!gps) return onRegistarCheckIn(ep.id, 'manual_override');
    const { dentroDoRaio, distanciaMetros } = verificarGeofenceOffline(gps, ep.moradaInternamento.coords, 180);
    return onRegistarCheckIn(ep.id, dentroDoRaio ? 'gps_geofence' : 'manual_override', distanciaMetros);
  };

  const leituraVitais = useMemo(() => lerVitais({ pas, pad, fc, spo2, temp }), [pas, pad, fc, spo2, temp]);
  const leituraNews2 = lerNews2({ fr, oxigenio, consciencia });
  /** `null` enquanto faltar um valor: sem todos os valores não há avaliação. */
  const avaliacaoVitaisAtual = useMemo(
    () =>
      leituraVitais.valores
        ? classificarSinaisVitais({ ...leituraVitais.valores, registadoEm: 'Agora' })
        : null,
    [leituraVitais]
  );

  const aConfirmar = leituraVitais.valores ? vitaisAConfirmar(leituraVitais.valores) : [];
  /** O doente e os valores exatos à espera de confirmação: mudar qualquer um obriga a confirmar de novo. */
  const [vitaisPorConfirmar, setVitaisPorConfirmar] = useState<string | null>(null);
  const chaveVitais = `${rascunho.episodioId}|${pas}|${pad}|${fc}|${spo2}|${temp}`;
  const pedirConfirmacao = aConfirmar.length > 0 && vitaisPorConfirmar === chaveVitais;

  const handleGravarVitais = async (confirmado = false) => {
    if (!episodioAtivo || !leituraVitais.valores || !avaliacaoVitaisAtual || leituraNews2.erro) return;
    if (aConfirmar.length > 0 && !confirmado) {
      setVitaisPorConfirmar(chaveVitais);
      return;
    }
    const sv: SinaisVitais = {
      ...leituraVitais.valores,
      ...leituraNews2.valores,
      registadoEm: horaLisboa(new Date()),
    };
    const critico = avaliacaoVitaisAtual.nivel === 'critico';
    const resultado = await enviarRegisto(
      () => onRegistarSinaisVitais(episodioAtivo.id, sv, aConfirmar.length > 0),
      avaliacaoVitaisAtual.nivel === 'desvio_ligeiro'
        ? 'Sinais vitais guardados · Reavaliar em 60 minutos.'
        : avaliacaoVitaisAtual.nivel === 'critico'
          ? 'Sinais vitais críticos guardados · Alerta enviado à Coordenação UHD.'
          : 'Sinais vitais guardados.',
      critico
        ? 'Sinais vitais críticos guardados só neste dispositivo. O alerta ainda não chegou à Coordenação UHD: ligue-lhe se for urgente.'
        : undefined
    );
    // Campos limpos depois de guardar: um segundo toque não grava a mesma medição outra vez.
    if (resultado !== 'falhou') {
      setVitaisPorConfirmar(null);
      alterarRascunho(episodioAtivo.id, () => ({ pas: '', pad: '', fc: '', spo2: '', temp: '', ...SEM_NEWS2 }));
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Equipa, ligação e o que falta enviar. O resto do turno está recolhido, para as visitas virem primeiro. */}
      <div className="eds-card p-4 sm:p-5 space-y-3">
        <h2 className="sr-only">Turno</h2>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-0 max-w-sm">
            <label
              htmlFor="terreno-equipa-select"
              className="sr-only"
            >
              Equipa
            </label>
            <select
              id="terreno-equipa-select"
              value={equipaId}
              onChange={(e) => {
                setEquipaId(e.target.value);
                setVisitIdSelecionado('');
              }}
              className="eds-input w-full min-h-[44px] px-3 text-sm font-semibold"
            >
              {equipasAtivas.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.nome}
                </option>
              ))}
            </select>
          </div>
              <EdsBadge
                severity={
                  estadoRedeTerreno === 'rede_hospital_hff'
                    ? 'success'
                    : estadoRedeTerreno === 'offline'
                      ? 'mid'
                      : 'info'
                }
              >
                {estadoRedeTerreno === 'rede_hospital_hff'
                  ? 'Ligado à Rede do Hospital'
                  : estadoRedeTerreno === 'offline'
                    ? 'Sem rede'
                    : 'Em Rota (Rede Móvel)'}
              </EdsBadge>
          {(eventosOfflinePendentes.length > 0 || filaOfflineCount > 0) && (
            <EdsButton variant="primary" disabled={modoAviao} onClick={onSincronizarLote}>
              <CloudUpload className="w-4 h-4 shrink-0" aria-hidden="true" />
              Enviar {contar(eventosOfflinePendentes.length + filaOfflineCount, 'registo', 'registos')}
            </EdsButton>
          )}
        </div>

        {recusadosOffline.length > 0 && (
          <div
            role="alert"
            className="pt-4 border-t border-[var(--eds-border-subtle-divider)] text-sm"
          >
            <p className="font-semibold text-[var(--eds-text-icon-orange)]">
              {contar(recusadosOffline.length, 'registo não aceite', 'registos não aceites')} pelo servidor
            </p>
            <p className="text-[var(--eds-text-icon-default)]">
              Feitos sem rede e recusados no envio. Registe-os de novo se forem necessários.
            </p>
            <ul className="mt-2 space-y-2">
              {recusadosOffline.map((r) => (
                <li key={r.idComando} className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span>
                      <strong>{r.acao}</strong> — {r.doente} — {r.registadoEm}. Motivo: {r.motivo}
                    </span>
                    {r.texto && (
                      <p className="mt-1 select-text whitespace-pre-wrap break-words">
                        <span className="font-semibold">Texto escrito:</span> {r.texto}
                      </p>
                    )}
                  </div>
                  <EdsButton variant="neutral" size="md" onClick={() => onDispensarRecusado(r.idComando)}>
                    Tomei conhecimento
                  </EdsButton>
                </li>
              ))}
            </ul>
          </div>
        )}

        <details>
          <summary className="eds-recolher cursor-pointer min-h-[44px] flex items-center gap-1.5 text-sm font-semibold text-[var(--eds-text-icon-default)]">
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            Opções do turno
          </summary>
          <div className="pt-2 pb-1 space-y-3">
            {modoDemo && (
              <p className="text-xs text-[var(--eds-text-icon-label)]">
                Hospital a {avaliacaoSyncHFF.proximidade.distanciaFormatada}
              </p>
            )}
          <div className="flex flex-wrap items-center gap-2">
            <EdsButton variant="neutral" aria-pressed={modoAviao} onClick={onToggleModoAviao}>
              {modoAviao ? (
                <Wifi className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <CloudOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              {modoAviao ? 'Voltar a usar a rede' : 'Trabalhar sem rede'}
            </EdsButton>
            <EdsButton variant="neutral" size="md" onClick={onBloquearTerrenoPin}>
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              Bloquear ecrã
            </EdsButton>
            <EdsButton
              variant="neutral"
              size="md"
              onClick={() => {
                if (eventosOfflinePendentes.length > 0) {
                  setConfirmarLimpezaComPendentes(true);
                } else {
                  onLimparCacheRGPD();
                }
              }}
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Limpar no fim do turno
            </EdsButton>
            {modoDemo && (
            <EdsButton
              variant={mostrarSimulador ? 'secondary' : 'neutral'}
              size="md"
              aria-expanded={mostrarSimulador}
              onClick={() => setMostrarSimulador((v) => !v)}
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              Simular cenários
              {mostrarSimulador ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </EdsButton>
            )}
          </div>
        {/* Collapsible Pilot Simulator Controls */}
        {modoDemo && mostrarSimulador && (
          <div className="pt-3 border-t border-[var(--eds-border-subtle-divider)] bg-[var(--eds-background-fill-02)] -mx-4 sm:-mx-5 px-4 sm:px-5 pb-2 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-[var(--eds-text-icon-default)] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[var(--eds-navigation-active)]" aria-hidden="true" />
                Simulação de Rede e Localização (Piloto)
              </div>
              <span className="font-mono-tabular text-xs text-[var(--eds-text-icon-label)]">
                Timeout PIN {timeoutTerrenoPinMinutos}m
              </span>
            </div>

            <div
              role="group"
              aria-label="Cenários de rede e localização face ao HFF"
              className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2"
            >
              <EdsButton
                variant={
                  estadoRedeTerreno === '4g_rua' && cenarioLocalizacao === 'em_rota_amadora'
                    ? 'secondary'
                    : 'neutral'
                }
                size="sm"
                aria-pressed={
                  estadoRedeTerreno === '4g_rua' && cenarioLocalizacao === 'em_rota_amadora'
                }
                onClick={() => onAplicarCenarioRedeHFF('4g_rua', 'em_rota_amadora')}
              >
                <Navigation className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Em Rota (4,8 km)
              </EdsButton>

              <EdsButton
                variant={
                  estadoRedeTerreno !== 'rede_hospital_hff' && cenarioLocalizacao === 'parque_hff'
                    ? 'secondary'
                    : 'neutral'
                }
                size="sm"
                aria-pressed={
                  estadoRedeTerreno !== 'rede_hospital_hff' && cenarioLocalizacao === 'parque_hff'
                }
                onClick={() =>
                  onAplicarCenarioRedeHFF(
                    estadoRedeTerreno === 'offline' ? 'offline' : '4g_rua',
                    'parque_hff'
                  )
                }
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Chegada ao HFF (Sem Wi-Fi)
              </EdsButton>

              <EdsButton
                variant={estadoRedeTerreno === 'rede_hospital_hff' ? 'secondary' : 'neutral'}
                size="sm"
                aria-pressed={estadoRedeTerreno === 'rede_hospital_hff'}
                onClick={() => onAplicarCenarioRedeHFF('rede_hospital_hff', 'interior_hff')}
              >
                <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Wi-Fi do Hospital HFF
              </EdsButton>

              <EdsButton variant="neutral" size="sm" onClick={handleLerGpsReal}>
                <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Usar GPS Real
              </EdsButton>
            </div>

            {estadoGpsReal && (
              <div className="text-xs text-[var(--eds-text-icon-label)]">{estadoGpsReal}</div>
            )}
          </div>
        )}
          </div>
        </details>

        {/* Safety Guard when Clearing Shift Data with Pending Events */}
        {confirmarLimpezaComPendentes && eventosOfflinePendentes.length > 0 && (
          <EdsSystemNotification
            severity="error"
            title={`${contar(eventosOfflinePendentes.length, 'registo', 'registos')} por sincronizar`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <EdsButton
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setConfirmarLimpezaComPendentes(false);
                    onAplicarCenarioRedeHFF('rede_hospital_hff', 'interior_hff');
                  }}
                >
                  Ligar ao Wi-Fi HFF e Sincronizar
                </EdsButton>
                <EdsButton
                  variant="neutral"
                  size="sm"
                  onClick={() => setConfirmarLimpezaComPendentes(false)}
                >
                  Cancelar
                </EdsButton>
              </div>
            }
          >
            <span className="text-xs">
              Sincronize na rede do hospital antes de limpar o dispositivo para não perder registos
              clínicos.
            </span>
          </EdsSystemNotification>
        )}
      </div>

      {/* Proactive Hospital Arrival Banner */}
      {avaliacaoSyncHFF.deveMostrarAvisoGeofence && (
        <div data-testid="hff-geofence-arrival-alert">
          <EdsSystemNotification
            severity="warning"
            title={`Chegou ao hospital com ${contar(eventosOfflinePendentes.length, 'registo', 'registos')} por sincronizar`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <EdsButton
                  variant="primary"
                  size="touch"
                  onClick={() => onAplicarCenarioRedeHFF('rede_hospital_hff', 'interior_hff')}
                >
                  <Wifi className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Ligar ao Wi-Fi HFF
                </EdsButton>
                {!modoAviao && (
                  <EdsButton variant="neutral" size="touch" onClick={onSincronizarLote}>
                    <CloudUpload className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Sincronizar Agora
                  </EdsButton>
                )}
              </div>
            }
          >
            <span className="text-xs">
              Ligue-se ao Wi-Fi do HFF para enviar automaticamente os registos antes de terminar o
              turno.
            </span>
          </EdsSystemNotification>
        </div>
      )}

      {/* Auto-Sync Feedback & Partial Conflict Clinical Alert Banner */}
      {ultimaSincronizacaoAuto && (
        <div data-testid="hff-autosync-result-banner">
          <EdsSystemNotification
            severity={ultimaSincronizacaoAuto.totalConflitos > 0 ? 'error' : 'success'}
            title={
              ultimaSincronizacaoAuto.totalConflitos > 0
                ? `Sincronizado com ${contar(ultimaSincronizacaoAuto.totalConflitos, 'divergência', 'divergências')} de prescrição (${ultimaSincronizacaoAuto.horario})`
                : `Registos sincronizados às ${ultimaSincronizacaoAuto.horario}`
            }
            onDismiss={onDispensarResultadoSync}
            action={
              (ultimaSincronizacaoAuto.totalConflitos > 0 || conflitosAbertosCount > 0) && (
                <EdsButton variant="danger" size="sm" onClick={onAbrirConflitosCamas}>
                  Rever em Internados UHD
                </EdsButton>
              )
            }
          >
            <span className="text-xs">
              {ultimaSincronizacaoAuto.totalConflitos > 0
                ? `${contar(ultimaSincronizacaoAuto.totalSemConflito, 'registo enviado', 'registos enviados')}. As divergências de prescrição aguardam revisão clínica.`
                : `${contar(ultimaSincronizacaoAuto.totalEnviados, 'registo clínico enviado', 'registos clínicos enviados')}.`}
            </span>
          </EdsSystemNotification>
        </div>
      )}

      {/* Main Field Execution Layout: Route Queue + Active Visit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Route Stops Column */}
        <section
          aria-label="Rota da equipa no terreno"
          className="lg:col-span-4 eds-card overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-[var(--eds-border-subtle-divider)] bg-[var(--eds-background-fill-03)] flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
              Visitas do turno ({visitasEquipa.length})
            </h3>
            <span className="text-xs text-[var(--eds-text-icon-label)] tabular-nums">
              {contar(visitasEquipa.filter((v) => v.visitaConcluidaHoje).length, 'concluída', 'concluídas')}
            </span>
          </div>

          <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
            {visitasEquipa.map((ep) => {
              const selected = episodioAtivo?.id === ep.id;
              return (
                <li key={ep.id}>
                  <button
                    type="button"
                    onClick={() => escolherVisita(ep.id)}
                    className={`w-full min-h-[64px] text-left pl-[17px] pr-5 py-3.5 transition-colors cursor-pointer border-l-[3px] ${
                      selected
                        ? 'bg-[var(--eds-background-selected)] border-l-[var(--eds-border-container-selected)]'
                        : 'border-l-transparent hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[var(--eds-text-icon-default)] truncate">
                          <span className="tabular-nums text-[var(--eds-navigation-active)] mr-1.5">
                            #{ep.ordemNaRota}
                          </span>
                          {ep.nome}
                        </div>
                        <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5 truncate tabular-nums">
                          {ep.moradaInternamento.freguesia} · Janela {ep.prescricao.janelaInicio}–{ep.prescricao.janelaFim}
                        </div>
                      </div>
                      {ep.visitaConcluidaHoje ? (
                        <CheckCircle2
                          className="w-5 h-5 text-[var(--eds-text-icon-green)] shrink-0"
                          aria-label="Visita concluída"
                        />
                      ) : ep.visitaNaoProgramadaPendente ? (
                        <EdsBadge severity="mid">Não programada</EdsBadge>
                      ) : ep.altaHoje ? (
                        <EdsBadge severity="info">Alta</EdsBadge>
                      ) : null}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Active Visit Workspace */}
        <section
          ref={visitaRef}
          aria-label="Execução da visita domiciliária"
          className="lg:col-span-8 space-y-4 min-w-0 scroll-mt-14"
        >
          {!episodioAtivo ? (
            <div className="eds-card p-10 text-center text-sm text-[var(--eds-text-icon-label)]">
              Selecione uma visita da rota para iniciar o atendimento domiciliário.
            </div>
          ) : (
            <>
              {teveAlta && (
                <EdsSystemNotification severity="warning" title="Este doente já teve alta.">
                  <span className="text-xs">
                    O que escreveu não pode ser gravado; copie o texto antes de escolher outra visita.
                  </span>
                </EdsSystemNotification>
              )}

              {/* Sempre à vista: de quem é a visita e atalhos para cada etapa. */}
              <nav
                aria-label="Etapas da visita"
                className="sticky top-12 z-10 eds-card shadow-[var(--eds-level-02)] px-2 pt-2 -mx-2 sm:mx-0"
              >
                <p className="px-2 text-sm font-bold truncate">
                  {episodioAtivo.nome}{' '}
                  <span className="text-xs font-normal text-[var(--eds-text-icon-label)]">{episodioAtivo.processo}</span>
                </p>
                <div className="grid grid-cols-5">
                  {(
                    [
                      ['casa', 'Casa', false],
                      ['chegada', 'Chegada', Boolean(episodioAtivo.checkInAt)],
                      ['sinais', 'Sinais', false],
                      ['registo', 'Registo', false],
                      ['concluir', 'Concluir', Boolean(episodioAtivo.visitaConcluidaHoje)],
                    ] as const
                  ).map(([id, nome, feito]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => document.getElementById(`etapa-${id}`)?.scrollIntoView({ block: 'start' })}
                      className="min-h-[44px] px-1 inline-flex items-center justify-center gap-0.5 text-xs font-semibold text-[var(--eds-button-text-icon)] cursor-pointer"
                    >
                      {feito && <Check className="w-3.5 h-3.5 shrink-0" aria-label="Feito:" />}
                      {nome}
                    </button>
                  ))}
                </div>
              </nav>

              {/* Official EDS Patient Banner (Compact Field Mode) */}
              <EdsPatientBanner
                compact
                nome={episodioAtivo.nome}
                processo={episodioAtivo.processo}
                sexo={episodioAtivo.sexo}
                idade={episodioAtivo.idade}
                diagnostico={episodioAtivo.diagnostico}
                metadata={[
                  {
                    label: 'Janela',
                    value: `${episodioAtivo.prescricao.janelaInicio}–${episodioAtivo.prescricao.janelaFim}`,
                    mono: true,
                  },
                  {
                    label: 'Dia UHD',
                    value: `Dia ${episodioAtivo.diaInternamento}`,
                    mono: true,
                  },
                ]}
                statusBadge={
                  episodioAtivo.visitaConcluidaHoje ? (
                    <EdsBadge severity="success">Concluída</EdsBadge>
                  ) : episodioAtivo.altaHoje ? (
                    <EdsBadge severity="info">Alta hoje</EdsBadge>
                  ) : undefined
                }
              />

              <div className="eds-card p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <AvisoAlergias episodio={episodioAtivo} />
                  <a
                    href="tel:112"
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-sm font-bold underline text-[var(--eds-text-icon-red)]"
                  >
                    <Phone className="w-4 h-4" aria-hidden="true" />
                    Emergência: 112
                  </a>
                </div>
                <details>
                  <summary className="eds-recolher cursor-pointer min-h-[44px] flex items-center text-sm font-bold text-[var(--eds-text-icon-default)]">
                    Se piorar: o que está combinado
                    {semPlanoSePiorar(episodioAtivo) && ' (por definir)'}
                  </summary>
                  <div className="pt-3">
                    <LerEscalada plano={episodioAtivo.planoEscalada} telefone={configuracaoIT.telefoneCoordenacao} />
                  </div>
                </details>
                <SeccaoNotas
                  key={episodioAtivo.id}
                  episodio={episodioAtivo}
                  perfil={perfilAtivo}
                  soLeitura={teveAlta}
                  onEscreverNota={(texto) => onEscreverNota(episodioAtivo, texto)}
                />
                <SeccaoHospital key={`su-${episodioAtivo.id}`} episodio={episodioAtivo} perfil={perfilAtivo} soLeitura={teveAlta} enviar={onEnviarFicha} />
              </div>

              {/* Home Access Card */}
              <div id="etapa-casa" className="eds-card p-5 space-y-4 scroll-mt-36">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-bold text-[var(--eds-navigation-active)]">
                      <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Acesso a casa</span>
                    </div>
                    <p className="text-sm font-semibold text-[var(--eds-text-icon-default)] mt-1">
                      {episodioAtivo.moradaInternamento.texto},{' '}
                      {episodioAtivo.moradaInternamento.freguesia}
                    </p>
                    {episodioAtivo.fichaSobrevivencia.pontoReferencia && (
                      <p className="text-xs font-semibold text-[var(--eds-navigation-active)] mt-1">
                        Ponto de referência: {episodioAtivo.fichaSobrevivencia.pontoReferencia}
                      </p>
                    )}
                  </div>

                  {navLinks && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={navLinks.wazeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="eds-btn eds-btn-primary"
                      >
                        <Navigation className="w-4 h-4" aria-hidden="true" />
                        Waze
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                      <a
                        href={navLinks.googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="eds-btn eds-btn-neutral"
                      >
                        Google Maps
                      </a>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-3 border-t border-[var(--eds-border-subtle-divider)]">
                  <div>
                    <EdsKeyValue
                      label="Código do prédio e campainha"
                      value={episodioAtivo.fichaSobrevivencia.codigoPredio}
                      mono
                    />
                    <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                      {episodioAtivo.fichaSobrevivencia.campainha}
                    </div>
                  </div>
                  <div>
                    <EdsKeyValue
                      label="Andar e estacionamento"
                      value={episodioAtivo.fichaSobrevivencia.andarElevador}
                    />
                    <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                      Estacionamento ({LABEL_ESTACIONAMENTO[episodioAtivo.fichaSobrevivencia.estacionamento]}):{' '}
                      {episodioAtivo.fichaSobrevivencia.notaEstacionamento}
                    </div>
                  </div>
                  <div>
                    <EdsKeyValue
                      label={`Animais / ${
                        episodioAtivo.fichaSobrevivencia.doenteAutonomo ? 'Autonomia' : 'Cuidador'
                      }`}
                      value={episodioAtivo.fichaSobrevivencia.animais}
                    />
                    <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5 font-mono-tabular">
                      {episodioAtivo.fichaSobrevivencia.cuidadorPrincipalResumo ??
                        episodioAtivo.fichaSobrevivencia.cuidadorSecundario}
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 1: Arrival Check-in & Delay Notification */}
              <div id="etapa-chegada" className="eds-card p-5 space-y-4 scroll-mt-36">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                    1. Chegada e atrasos
                  </h4>

                  <div className="flex flex-wrap items-center gap-3">
                    {episodioAtivo.checkInAt && (
                      <EdsBadge severity="success">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Chegada às {episodioAtivo.checkInAt}
                      </EdsBadge>
                    )}

                    <EdsButton
                      variant={episodioAtivo.checkInAt ? 'neutral' : 'primary'}
                      size="touch"
                      disabled={aEnviar || teveAlta}
                      onClick={() =>
                        void enviarRegisto(
                          () => registarChegada(episodioAtivo),
                          'Chegada registada.'
                        )
                      }
                    >
                      <MapPin className="w-4 h-4" aria-hidden="true" />
                      {episodioAtivo.checkInAt ? 'Registar chegada de novo' : 'Registar chegada'}
                    </EdsButton>
                  </div>
                </div>

                {/* Cascade Delay */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--eds-border-subtle-divider)]">
                  <div className="text-xs text-[var(--eds-text-icon-label)]">
                    <span className="font-bold text-[var(--eds-text-icon-default)]">
                      Avisar atraso na rota:
                    </span>{' '}
                    recalcula a hora prevista das visitas seguintes.
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {([15, 30, 60] as const).map((mins) => (
                      <EdsButton
                        key={mins}
                        variant="neutral"
                        size="touch"
                        disabled={aEnviar || teveAlta}
                        onClick={() =>
                          void enviarRegisto(
                            () => onRegistarAtrasoCascata(episodioAtivo.id, mins),
                            `Atraso de +${mins} min comunicado à Coordenação UHD.`
                          )
                        }
                        className="font-mono-tabular !min-w-[60px]"
                      >
                        +{mins} min
                      </EdsButton>
                    ))}
                  </div>
                </div>
              </div>

              {/* Step 2: Clinical Vitals & Acts */}
              <div id="etapa-sinais" className="eds-card p-5 space-y-4 scroll-mt-36">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                    2. Sinais vitais e atos clínicos
                  </h4>
                  <span className="text-xs text-[var(--eds-text-icon-label)]">
                    {episodioAtivo.prescricao.descricao} ·{' '}
                    {episodioAtivo.procedimentos.map((p) => LABELS_PROCEDIMENTO[p]).join(', ')}
                  </span>
                </div>

                <p className="text-xs text-[var(--eds-text-icon-label)]">
                  Última medição ({rotuloMedicao(episodioAtivo.sinaisVitaisAtuais)}):{' '}
                  <span className="font-semibold text-[var(--eds-text-icon-default)]">
                    PA {episodioAtivo.sinaisVitaisAtuais.pas}/{episodioAtivo.sinaisVitaisAtuais.pad} · FC{' '}
                    {episodioAtivo.sinaisVitaisAtuais.fc} · SpO2 {episodioAtivo.sinaisVitaisAtuais.spo2}% ·{' '}
                    {episodioAtivo.sinaisVitaisAtuais.temp.toFixed(1).replace('.', ',')} °C
                  </span>
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[
                    { id: 'sv-pas', label: 'PAS (mmHg)', val: pas, campo: 'pas' },
                    { id: 'sv-pad', label: 'PAD (mmHg)', val: pad, campo: 'pad' },
                    { id: 'sv-fc', label: 'FC (bpm)', val: fc, campo: 'fc' },
                    { id: 'sv-spo2', label: 'SpO2 (%)', val: spo2, campo: 'spo2' },
                    { id: 'sv-temp', label: 'Temp (°C)', val: temp, campo: 'temp' },
                  ].map((field) => (
                    <label key={field.id} className="space-y-1 block">
                      <span className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
                        {field.label}
                      </span>
                      <input
                        id={field.id}
                        type="number"
                        step={field.id === 'sv-temp' ? '0.1' : '1'}
                        inputMode="decimal"
                        value={field.val}
                        onChange={(e) => preencher({ [field.campo]: e.target.value })}
                        className="eds-input w-full min-h-[48px] px-3 text-lg font-bold font-mono-tabular"
                      />
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1 block">
                    <span className="text-xs font-semibold text-[var(--eds-text-icon-label)]">Respirações por minuto</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={fr}
                      onChange={(e) => preencher({ fr: e.target.value })}
                      className="eds-input w-full min-h-[48px] px-3 text-lg font-bold font-mono-tabular"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-xs font-semibold text-[var(--eds-text-icon-label)]">A receber oxigénio?</span>
                    <select
                      value={oxigenio}
                      onChange={(e) => preencher({ oxigenio: e.target.value as typeof oxigenio })}
                      className="eds-input w-full min-h-[48px] px-3 text-sm"
                    >
                      <option value="">Por registar</option>
                      <option value="nao">Não, ar ambiente</option>
                      <option value="sim">Sim</option>
                    </select>
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-xs font-semibold text-[var(--eds-text-icon-label)]">Consciência</span>
                    <select
                      value={consciencia}
                      onChange={(e) => preencher({ consciencia: e.target.value as typeof consciencia })}
                      className="eds-input w-full min-h-[48px] px-3 text-sm"
                    >
                      <option value="">Por registar</option>
                      {Object.entries(LABELS_CONSCIENCIA).map(([valor, texto]) => (
                        <option key={valor} value={valor}>
                          {texto}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {leituraNews2.erro ? (
                  <p role="alert" className="text-xs font-semibold text-[var(--eds-text-icon-red)]">
                    {leituraNews2.erro}
                  </p>
                ) : (
                  leituraVitais.valores && (
                    <News2
                      idade={episodioAtivo.idade}
                      sinais={{ ...leituraVitais.valores, ...leituraNews2.valores, escalaSpo2: episodioAtivo.escalaSpo2, registadoEm: '' }}
                    />
                  )
                )}

                {/* Live Erasmus 60-min Evaluation Preview */}
                <EdsSystemNotification
                  severity={
                    !avaliacaoVitaisAtual || avaliacaoVitaisAtual.nivel === 'desvio_ligeiro'
                      ? 'warning'
                      : avaliacaoVitaisAtual.nivel === 'critico'
                        ? 'error'
                        : 'success'
                  }
                >
                  <span className="text-xs">
                    {avaliacaoVitaisAtual ? (
                      <>
                        <strong>
                          {avaliacaoVitaisAtual.nivel === 'critico'
                            ? 'Desvio Crítico'
                            : avaliacaoVitaisAtual.nivel === 'desvio_ligeiro'
                              ? 'Desvio Ligeiro (Regra dos 60 minutos)'
                              : 'Parâmetros Estáveis'}
                        </strong>{' '}
                        — {avaliacaoVitaisAtual.acaoRecomendada}
                      </>
                    ) : (
                      leituraVitais.erro
                    )}
                  </span>
                </EdsSystemNotification>

                {pedirConfirmacao && (
                  <div
                    role="alertdialog"
                    aria-label="Confirmar sinais vitais"
                    className="p-4 space-y-3 rounded-[var(--eds-shape-small)] border-2 border-[var(--eds-status-high-fill)]"
                  >
                    <p className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                      {aConfirmar.length > 1 ? 'Confirma estes valores?' : 'Confirma este valor?'}
                    </p>
                    <p className="text-sm text-[var(--eds-text-icon-default)]">
                      {aConfirmar.join('; ')}. Se mediu bem, confirme: fica gravado e em alerta clínico.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <EdsButton
                        variant="primary"
                        size="touch"
                        disabled={aEnviar || teveAlta}
                        onClick={() => void handleGravarVitais(true)}
                      >
                        Sim, confirmo e gravo
                      </EdsButton>
                      <EdsButton variant="neutral" size="touch" autoFocus onClick={() => setVitaisPorConfirmar(null)}>
                        Não, vou corrigir
                      </EdsButton>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <EdsButton
                    variant="primary"
                    size="touch"
                    onClick={() => void handleGravarVitais()}
                    disabled={aEnviar || teveAlta || !leituraVitais.valores || Boolean(leituraNews2.erro) || pedirConfirmacao}
                  >
                    Gravar sinais vitais
                  </EdsButton>

                  <EdsButton
                    variant="secondary"
                    size="touch"
                    disabled={aEnviar || teveAlta}
                    onClick={() =>
                      void enviarRegisto(
                        () =>
                          onRegistarAdministracao(
                            episodioAtivo.id,
                            `Terapêutica administrada: ${episodioAtivo.prescricao.descricao}`
                          ),
                        'Administração terapêutica registada.'
                      )
                    }
                  >
                    <Syringe className="w-4 h-4" aria-hidden="true" />
                    Confirmar terapêutica EV
                  </EdsButton>

                  <EdsButton
                    variant="neutral"
                    size="touch"
                    disabled={aEnviar || teveAlta}
                    onClick={() =>
                      void enviarRegisto(
                        () =>
                          onRegistarColheitaSangue(
                            episodioAtivo.id,
                            'Hemograma + PCR + Ionograma',
                            true
                          ),
                        'Colheita registada · Cronómetro de estabilidade (180 min refrigerado) iniciado.'
                      )
                    }
                  >
                    <FlaskConical className="w-4 h-4" aria-hidden="true" />
                    Registar colheita de sangue
                  </EdsButton>
                </div>

                {/* Quick Clinical Text Shortcuts */}
                <div className="space-y-2 pt-3 border-t border-[var(--eds-border-subtle-divider)]">
                  <label
                    htmlFor="nota-evolucao-input"
                    className="text-xs font-bold text-[var(--eds-text-icon-default)] block"
                  >
                    Nota de evolução rápida (toque nos atalhos para preencher):
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {ATALHOS_NOTA.map((atalho) => (
                      <button
                        key={atalho}
                        type="button"
                        onClick={() =>
                          alterarRascunho(episodioAtivo.id, (r) => ({
                            notaEvolucao: r.notaEvolucao ? `${r.notaEvolucao} ${atalho}` : atalho,
                          }))
                        }
                        className="min-h-[44px] px-3 py-1.5 text-xs font-medium text-[var(--eds-text-icon-default)] bg-[var(--eds-background-fill-03)] hover:bg-[var(--eds-state-hovered-alt-neutral)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-small)] text-left cursor-pointer transition-colors"
                      >
                        + {atalho}
                      </button>
                    ))}
                  </div>
                  <textarea
                    id="nota-evolucao-input"
                    rows={2}
                    value={notaEvolucao}
                    onChange={(e) => preencher({ notaEvolucao: e.target.value })}
                    placeholder="Adicionar observação clínica da visita..."
                    className="eds-input w-full p-3 text-sm"
                  />
                </div>
              </div>

              {/* Step 3: Monitorização de Visita UHD */}
              <div id="etapa-registo" className="eds-card p-5 space-y-4 scroll-mt-36">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck
                      className="w-4 h-4 text-[var(--eds-navigation-active)] shrink-0"
                      aria-hidden="true"
                    />
                    <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                      3. Registo da visita
                    </h4>
                  </div>

                  <EdsTabs
                    ariaLabel="Separadores de monitorização de visita"
                    activeId={abaMonitorizacao}
                    onChange={(aba) => preencher({ abaMonitorizacao: aba })}
                    className="border-b-0"
                    tabs={[
                      { id: 'formulario', label: 'Novo registo' },
                      {
                        id: 'historico',
                        label: 'Histórico',
                        count: monitorizacoesEpisodioAtivo.length,
                      },
                    ]}
                  />
                </div>

                {abaMonitorizacao === 'formulario' ? (
                  <MonitorizacaoVisitaForm
                    key={episodioAtivo.id}
                    bloqueado={teveAlta}
                    contexto="terreno"
                    episodio={episodioAtivo}
                    perfilAtivo={perfilAtivo}
                    equipaTurno={equipaAtivaObj}
                    fatorTransito={fatorTransito}
                    modoAviao={modoAviao}
                    notaSugerida={notaEvolucao}
                    onSubmeter={(registo) =>
                      enviarRegisto(
                        () => onRegistarMonitorizacaoVisita(registo),
                        modoAviao
                          ? 'Monitorização guardada (será enviada ao regressar à rede).'
                          : 'Monitorização registada.'
                      )
                    }
                  />
                ) : (
                  <HistoricoMonitorizacaoList
                    key={episodioAtivo.id}
                    registos={monitorizacoesEpisodioAtivo}
                    onCriarNovo={() => preencher({ abaMonitorizacao: 'formulario' })}
                  />
                )}
              </div>

              {/* Step 4: Visit Completion */}
              <div id="etapa-concluir" className="eds-card p-5 space-y-4 scroll-mt-36">
                <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                  4. Concluir visita{episodioAtivo.altaHoje ? ' (dia de alta)' : ''}
                </h4>

                {episodioAtivo.altaHoje && equipamentosDoDoente.length > 0 && (
                  <div className="space-y-3">
                    <EdsSystemNotification
                      severity="warning"
                      title="Equipamento do hospital em casa"
                    >
                      <span className="text-xs">
                        Confirme o destino antes de concluir a alta:{' '}
                        <strong>{equipamentosDoDoente.map((e) => e.nome).join(', ')}</strong>.
                      </span>
                    </EdsSystemNotification>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <EdsButton
                        variant={decisaoEquipAlta === 'recolhido_viatura' ? 'primary' : 'neutral'}
                        size="touch"
                        aria-pressed={decisaoEquipAlta === 'recolhido_viatura'}
                        disabled={teveAlta}
                        onClick={() => preencher({ decisaoEquipAlta: 'recolhido_viatura' })}
                      >
                        Equipamento recolhido para a viatura
                      </EdsButton>
                      <EdsButton
                        variant={decisaoEquipAlta === 'recolha_posterior' ? 'secondary' : 'neutral'}
                        size="touch"
                        aria-pressed={decisaoEquipAlta === 'recolha_posterior'}
                        disabled={teveAlta}
                        onClick={() => preencher({ decisaoEquipAlta: 'recolha_posterior' })}
                      >
                        Agendada recolha posterior
                      </EdsButton>
                    </div>
                  </div>
                )}

                {feedback && (
                  <EdsSystemNotification severity="info">
                    <span className="text-xs">{feedback}</span>
                  </EdsSystemNotification>
                )}

                <EdsButton
                  variant="primary"
                  size="touch"
                  disabled={bloqueioAltaEquipamento || aEnviar || teveAlta}
                  onClick={async () => {
                    const notaEnviada = notaEvolucao;
                    const resultado = await enviarRegisto(
                      () =>
                        onRegistarCheckOut(
                          episodioAtivo.id,
                          notaEvolucao || NOTA_CHECKOUT_DEFEITO,
                          decisaoEquipAlta || undefined
                        ),
                      modoAviao ? 'Visita concluída (guardada para sincronizar).' : 'Visita concluída.'
                    );
                    // Numa falha a nota de evolução fica para nova tentativa.
                    if (resultado !== 'falhou') {
                      alterarRascunho(episodioAtivo.id, (r) =>
                        r.notaEvolucao === notaEnviada ? { notaEvolucao: '' } : {}
                      );
                    }
                  }}
                  className="w-full"
                >
                  {bloqueioAltaEquipamento
                    ? 'Confirmar recolha de equipamento para concluir'
                    : 'Concluir visita'}
                </EdsButton>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
