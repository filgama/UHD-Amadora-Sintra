import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  CloudOff,
  CloudUpload,
  Crosshair,
  ExternalLink,
  Home,
  KeyRound,
  MapPin,
  Navigation,
  SlidersHorizontal,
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
  RascunhoMonitorizacaoVisita,
  RegistoMonitorizacaoVisita,
  ResultadoEnvio,
  ResultadoSincronizacaoAuto,
  SinaisVitais,
} from '../types/uhd';
import { dataLisboa } from '../../shared/datas';
import {
  gerarDeepLinksNavegacao,
  verificarGeofenceOffline,
} from '../engine/geoRouting';
import { avaliarDecisaoSincronizacaoHibrida } from '../engine/hospitalSync';
import { classificarSinaisVitais, LABELS_PROCEDIMENTO } from '../engine/clinicalOps';
import type { DescricaoRecusado } from '../api/aplicacaoLocal';
import { visitaEmCurso } from '../dominio/altaUi';
import { MAX_NOTA_CHARS } from '../dominio/comandos/ficha';
import {
  escolhaInicial,
  rascunhoVisita,
  visitaAtiva,
  visitasDaEquipa,
  escreverVital,
  vitaisEscritosHaMuito,
  VITAIS_VAZIOS,
  type CampoVital,
  type RascunhosVisita,
  type RascunhoVisita,
} from '../dominio/visitaAtiva';
import { lerVitais, quandoMedido, vitaisErrados, vitaisPorPreencher } from '../dominio/vitaisUi';
import { dataHoraLisboa } from '../dominio/comandos/tempo';
import { AtosVisita } from './AtosVisita';
import { MonitorizacaoVisitaForm } from './MonitorizacaoVisitaForm';
import { HistoricoMonitorizacaoList } from './HistoricoMonitorizacaoList';
import {
  EdsBadge,
  EdsButton,
  EdsKeyValue,
  EdsPatientBanner,
  EdsSystemNotification,
  EdsTabs,
} from './eds/EdsPrimitives';

interface ModoTerrenoViewProps {
  perfilAtivo: PerfilUtilizador;
  fatorTransito: number;
  equipas: EquipaTurno[];
  episodios: EpisodioUHD[];
  equipamentos: EquipamentoHospitalar[];
  monitorizacoes: RegistoMonitorizacaoVisita[];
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
  ultimaSincronizacaoAuto: ResultadoSincronizacaoAuto | null;
  /** Mostra o simulador de rede e de localização; fora da demonstração a posição vem do GPS do dispositivo. */
  modoDemo: boolean;
  rascunhos: RascunhosVisita;
  onAlterarRascunho: (episodioId: string, alterar: (r: RascunhoVisita) => Partial<RascunhoVisita>) => void;
  /** Monitorizações por gravar, por doente. */
  rascunhosMonitorizacao: Map<string, RascunhoMonitorizacaoVisita>;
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
  onRegistarSinaisVitais: (episodioId: string, vitais: SinaisVitais) => Promise<ResultadoEnvio>;
  onRegistarAdministracao: (episodioId: string, nota: string, versaoPrescricao: number) => Promise<ResultadoEnvio>;
  onRegistarColheitaSangue: (
    episodioId: string,
    tipoAnalise: string,
    refrigerada: boolean
  ) => Promise<ResultadoEnvio>;
  onRegistarAtrasoCascata: (episodioId: string, minutos: 15 | 30 | 60) => Promise<ResultadoEnvio>;
  onRegistarMonitorizacaoVisita: (registo: RegistoMonitorizacaoVisita) => Promise<ResultadoEnvio>;
  onRegistarCheckOut: (
    episodioId: string,
    notaFinal: string,
    acaoEquipamento?: 'recolhido_viatura' | 'recolha_posterior'
  ) => Promise<ResultadoEnvio>;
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
  filaOfflineCount,
  recusadosOffline,
  onDispensarRecusado,
  conflitosAbertosCount,
  modoAviao,
  estadoRedeTerreno,
  cenarioLocalizacao,
  coordsDispositivo,
  configuracaoIT,
  ultimaSincronizacaoAuto,
  modoDemo,
  rascunhos,
  onAlterarRascunho,
  rascunhosMonitorizacao,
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

  const [gpsDriftMetros, setGpsDriftMetros] = useState<number>(65);
  const rascunho = (episodioAtivo && rascunhos[episodioAtivo.id]) || rascunhoVisita(episodioAtivo);
  const { pas, pad, fc, spo2, temp, notaEvolucao, decisaoEquipAlta, feedback, avisoVitais, abaMonitorizacao } = rascunho;
  const alterarRascunho = onAlterarRascunho;
  const preencher = (campos: Partial<RascunhoVisita>) => {
    if (episodioAtivo) onAlterarRascunho(episodioAtivo.id, () => campos);
  };
  const escolherVisita = (id: string) => {
    // A mensagem do último registo não acompanha o doente quando se volta a ele.
    if (episodioAtivo && (feedback || avisoVitais)) preencher({ feedback: null, avisoVitais: null });
    setVisitIdSelecionado(id);
  };
  /** Registo de terreno à espera da resposta do servidor (evita submissões repetidas). */
  const [aEnviar, setAEnviar] = useState(false);

  /**
   * Envia um registo e só mostra sucesso quando o servidor o gravou ('ok') ou ficou em fila ('em_fila').
   * Numa falha o erro já foi comunicado pela App e os campos ficam como estavam.
   */
  const enviarRegisto = async (
    envio: () => Promise<ResultadoEnvio>,
    /** Função quando a mensagem só se sabe depois do envio (ex.: distância do GPS). */
    mensagem: string | (() => string),
    /** Onde fica a mensagem; por omissão, ao fundo do ecrã. */
    mostrar: (texto: string) => Partial<RascunhoVisita> = (texto) => ({ feedback: texto })
  ): Promise<ResultadoEnvio> => {
    if (aEnviar || teveAlta) return 'falhou';
    const id = rascunho.episodioId;
    setAEnviar(true);
    try {
      const resultado = await envio();
      const texto = typeof mensagem === 'function' ? mensagem() : mensagem;
      if (resultado === 'ok') alterarRascunho(id, () => mostrar(texto));
      else if (resultado === 'em_fila') {
        alterarRascunho(id, () => mostrar(`${texto} Sem rede: fica no dispositivo e é enviado quando houver.`));
      }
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
        pendentesCount: filaOfflineCount,
        sessaoBloqueada: false,
        config: configuracaoIT,
      }),
    [estadoRedeTerreno, coordsDispositivo, filaOfflineCount, configuracaoIT]
  );

  const handleLerGpsReal = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setEstadoGpsReal('Este dispositivo não tem GPS. Use os cenários de simulação.');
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
          'Sem acesso ao GPS. Use os cenários de simulação.'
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

  const pedeDestinoEquipamento = Boolean(episodioAtivo?.altaHoje) && equipamentosDoDoente.length > 0;
  const bloqueioAltaEquipamento = pedeDestinoEquipamento && decisaoEquipAlta === '';

  /** Posição do dispositivo; `null` sem GPS, sem autorização ou sem resposta. Na demonstração, a do simulador. */
  const obterPosicao = (): Promise<Coordenadas | null> => {
    if (modoDemo && episodioAtivo) {
      const { lat, lon } = episodioAtivo.moradaInternamento.coords;
      return Promise.resolve({ lat: lat + gpsDriftMetros / 111111, lon });
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return Promise.resolve(null);
    return new Promise((resolver) => {
      // O `timeout` do browser não conta enquanto o pedido de autorização está aberto; este conta sempre.
      window.setTimeout(() => resolver(null), 10_000);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolver({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        () => resolver(null),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 }
      );
    });
  };

  const registarChegada = () => {
    if (!episodioAtivo) return;
    const { id, moradaInternamento } = episodioAtivo;
    let mensagem = 'Chegada registada.';
    void enviarRegisto(
      async () => {
        const posicao = await obterPosicao();
        const gps =
          posicao &&
          verificarGeofenceOffline(posicao, moradaInternamento.coords, configuracaoIT.raioGeofenceMetros);
        if (gps?.dentroDoRaio) return onRegistarCheckIn(id, 'gps_geofence', gps.distanciaMetros);
        mensagem = gps
          ? `Chegada registada como manual: o GPS está a ${gps.distanciaMetros} m da morada.`
          : 'Chegada registada como manual: sem GPS neste dispositivo.';
        return onRegistarCheckIn(id, 'manual_override', gps?.distanciaMetros);
      },
      () => mensagem
    );
  };

  const navLinks = useMemo(
    () =>
      episodioAtivo ? gerarDeepLinksNavegacao(episodioAtivo.moradaInternamento.coords) : null,
    [episodioAtivo]
  );

  const camposErrados = vitaisErrados({ pas, pad, fc, spo2, temp });
  const leituraVitais = useMemo(() => lerVitais({ pas, pad, fc, spo2, temp }), [pas, pad, fc, spo2, temp]);
  /** `null` enquanto faltar um valor: sem todos os valores não há avaliação. */
  const avaliacaoVitaisAtual = useMemo(
    () =>
      leituraVitais.valores
        ? classificarSinaisVitais({ ...leituraVitais.valores, registadoEm: 'Agora' })
        : null,
    [leituraVitais]
  );

  const handleGravarVitais = async () => {
    if (!episodioAtivo || !leituraVitais.valores || !avaliacaoVitaisAtual) return;
    const sv: SinaisVitais = {
      ...leituraVitais.valores,
      registadoEm: new Date().toLocaleTimeString('pt-PT', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    const enviados = { pas, pad, fc, spo2, temp };
    const resultado = await enviarRegisto(
      () => onRegistarSinaisVitais(episodioAtivo.id, sv),
      avaliacaoVitaisAtual.nivel === 'desvio_ligeiro'
        ? 'Sinais vitais gravados. Reavaliar em 60 minutos.'
        : avaliacaoVitaisAtual.nivel === 'critico'
          ? 'Sinais vitais gravados. Valores críticos: contacte já o médico da UHD.'
          : 'Sinais vitais gravados.',
      (texto) => ({ avisoVitais: { texto, nivel: avaliacaoVitaisAtual.nivel } })
    );
    // Os campos voltam a vazio, salvo se entretanto se escreveu outra leitura.
    if (resultado !== 'falhou') {
      alterarRascunho(episodioAtivo.id, (r) =>
        (Object.keys(enviados) as (keyof typeof enviados)[]).every((c) => r[c] === enviados[c])
          ? VITAIS_VAZIOS
          : {}
      );
    }
  };

  const agoraRender = new Date();
  /** O dia faz parte da chave: a data da visita vem preenchida e a de ontem já não serve. */
  const chaveMonitorizacao = `${episodioAtivo?.id}|${dataLisboa(new Date())}`;
  const vitaisAntigos = vitaisEscritosHaMuito(rascunho, agoraRender);
  const semLigacao = modoAviao || (typeof navigator !== 'undefined' && navigator.onLine === false);
  const agora = agoraRender;

  return (
    <div className="space-y-5">
      {/* Field Status & Sync Bar (EDS Card) */}
      <div className="eds-card p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <h2 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">Modo Terreno</h2>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-[var(--eds-text-icon-label)]">
              <EdsBadge severity={semLigacao ? 'mid' : 'success'}>
                {semLigacao
                  ? 'Sem ligação'
                  : estadoRedeTerreno === 'rede_hospital_hff'
                    ? 'Ligado à rede do hospital'
                    : 'Com ligação'}
              </EdsBadge>
              {modoDemo && (
                <span className="tabular-nums">
                  Hospital a {avaliacaoSyncHFF.proximidade.distanciaFormatada} (simulado)
                </span>
              )}
              <span
                className={`tabular-nums font-semibold ${
                  filaOfflineCount > 0 ? 'text-[var(--eds-text-icon-orange)]' : 'text-[var(--eds-text-icon-default)]'
                }`}
              >
                {filaOfflineCount > 0 ? `${filaOfflineCount} por enviar` : 'Tudo enviado'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
            {modoDemo && (
            <EdsButton
              variant={modoAviao ? 'secondary' : 'neutral'}
              size="md"
              aria-pressed={modoAviao}
              onClick={onToggleModoAviao}
              className="!min-h-[42px] sm:!min-h-9"
            >
              {modoAviao ? (
                <CloudOff className="w-4 h-4 text-[var(--eds-text-icon-orange)] shrink-0" aria-hidden="true" />
              ) : (
                <Wifi className="w-4 h-4 text-[var(--eds-text-icon-green)] shrink-0" aria-hidden="true" />
              )}
              {modoAviao ? 'Voltar a ligar' : 'Simular sem rede'}
            </EdsButton>
            )}

            <EdsButton
              variant="primary"
              size="md"
              disabled={semLigacao || filaOfflineCount === 0}
              onClick={onSincronizarLote}
              className="col-span-2 sm:col-span-1 !min-h-[42px] sm:!min-h-9"
            >
              <CloudUpload className="w-4 h-4 shrink-0" aria-hidden="true" />
              {filaOfflineCount > 0 ? `Enviar agora (${filaOfflineCount})` : 'Enviar agora'}
            </EdsButton>
          </div>
        </div>

        {recusadosOffline.length > 0 && (
          <div
            role="alert"
            className="pt-4 border-t border-[var(--eds-border-subtle-divider)] text-sm"
          >
            <p className="font-semibold text-[var(--eds-text-icon-orange)]">
              {recusadosOffline.length} registo(s) não aceite(s) pelo servidor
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

        {/* Team Selector & Quick Shift Actions (Unified 36px EDS Control Height & Edge Alignment) */}
        <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <label
              htmlFor="terreno-equipa-select"
              className="text-xs font-semibold text-[var(--eds-text-icon-label)]"
            >
              Equipa
            </label>
            <select
              id="terreno-equipa-select"
              value={equipaId}
              onChange={(e) => {
                setEquipaId(e.target.value);
                escolherVisita('');
              }}
              className="eds-input h-9 px-3 pr-8 text-sm font-medium"
            >
              {equipasAtivas.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <EdsButton variant="neutral" size="md" onClick={onBloquearTerrenoPin}>
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              Bloquear ecrã
            </EdsButton>
            <EdsButton
              variant="neutral"
              size="md"
              onClick={() => {
                if (filaOfflineCount > 0) {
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
                Bloqueio ao fim de {timeoutTerrenoPinMinutos} min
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

            <label className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs text-[var(--eds-text-icon-default)] pt-1">
              <span className="font-medium whitespace-nowrap">
                Simular distância GPS ao domicílio:
              </span>
              <input
                type="range"
                min={10}
                max={260}
                step={5}
                value={gpsDriftMetros}
                onChange={(e) => setGpsDriftMetros(Number(e.target.value))}
                className="flex-1 accent-[var(--eds-button-primary)]"
              />
              <span className="font-mono-tabular font-semibold whitespace-nowrap">
                {gpsDriftMetros} m
              </span>
            </label>

            {estadoGpsReal && (
              <div className="text-xs text-[var(--eds-text-icon-label)]">{estadoGpsReal}</div>
            )}
          </div>
        )}

        {/* Safety Guard when Clearing Shift Data with Pending Events */}
        {confirmarLimpezaComPendentes && filaOfflineCount > 0 && (
          <EdsSystemNotification
            severity="error"
            title={`Existem ${filaOfflineCount} registo(s) por sincronizar`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <EdsButton
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setConfirmarLimpezaComPendentes(false);
                    onSincronizarLote();
                  }}
                >
                  Sincronizar agora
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
              Sincronize antes de limpar o dispositivo para não perder registos
              clínicos.
            </span>
          </EdsSystemNotification>
        )}
      </div>

      {/* Proactive Hospital Arrival Banner */}
      {modoDemo && avaliacaoSyncHFF.deveMostrarAvisoGeofence && (
        <div data-testid="hff-geofence-arrival-alert">
          <EdsSystemNotification
            severity="warning"
            title={`Chegou ao hospital com ${filaOfflineCount} registo(s) por sincronizar`}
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
                ? `Sincronizado com ${ultimaSincronizacaoAuto.totalConflitos} divergência(s) de prescrição (${ultimaSincronizacaoAuto.horario})`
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
                ? `${ultimaSincronizacaoAuto.totalSemConflito} registo(s) enviados. As divergências de prescrição aguardam revisão clínica.`
                : `${ultimaSincronizacaoAuto.totalEnviados} registo(s) clínicos enviados com sucesso.`}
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
              {visitasEquipa.filter((v) => v.visitaConcluidaHoje).length} concluída(s)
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
                        <EdsBadge severity="mid">Não Prog.</EdsBadge>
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
          aria-label="Visita ao domicílio"
          className="lg:col-span-8 space-y-4"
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
                    <EdsBadge severity="info">Alta Hoje</EdsBadge>
                  ) : undefined
                }
              />

              {/* Home Access Card */}
              <div className="eds-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-bold text-[var(--eds-navigation-active)]">
                      <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Acesso ao domicílio</span>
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
                        className="eds-btn eds-btn-primary !min-h-[42px] sm:!min-h-9"
                      >
                        <Navigation className="w-4 h-4" aria-hidden="true" />
                        Waze
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                      <a
                        href={navLinks.googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="eds-btn eds-btn-neutral !min-h-[42px] sm:!min-h-9"
                      >
                        Google Maps
                      </a>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-3 border-t border-[var(--eds-border-subtle-divider)]">
                  <div>
                    <EdsKeyValue
                      label="Código do prédio / campainha"
                      value={episodioAtivo.fichaSobrevivencia.codigoPredio}
                      mono
                    />
                    <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                      {episodioAtivo.fichaSobrevivencia.campainha}
                    </div>
                  </div>
                  <div>
                    <EdsKeyValue
                      label="Andar / estacionamento"
                      value={episodioAtivo.fichaSobrevivencia.andarElevador}
                    />
                    <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                      Estacionamento ({episodioAtivo.fichaSobrevivencia.estacionamento}):{' '}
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
              <div className="eds-card p-5 space-y-4">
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
                      variant="primary"
                      size="touch"
                      disabled={aEnviar || teveAlta || visitaEmCurso(episodioAtivo)}
                      onClick={registarChegada}
                    >
                      <MapPin className="w-4 h-4" aria-hidden="true" />
                      Registar chegada
                    </EdsButton>
                  </div>
                </div>

                {/* Cascade Delay */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--eds-border-subtle-divider)]">
                  <div className="text-xs text-[var(--eds-text-icon-label)]">
                    <span className="font-bold text-[var(--eds-text-icon-default)]">
                      Avisar atraso:
                    </span>{' '}
                    muda a hora prevista das visitas seguintes.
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
                            `Atraso de ${mins} min avisado.`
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
              <div className="eds-card p-5 space-y-4">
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
                  Última leitura ({quandoMedido(episodioAtivo.sinaisVitaisAtuais, agora)}):{' '}
                  <span className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                    PA {episodioAtivo.sinaisVitaisAtuais.pas}/{episodioAtivo.sinaisVitaisAtuais.pad} · FC{' '}
                    {episodioAtivo.sinaisVitaisAtuais.fc} · SpO2 {episodioAtivo.sinaisVitaisAtuais.spo2}% ·{' '}
                    {episodioAtivo.sinaisVitaisAtuais.temp.toFixed(1)} °C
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
                        type="text"
                        inputMode={field.id === 'sv-temp' ? 'decimal' : 'numeric'}
                        autoComplete="off"
                        value={field.val}
                        onChange={(e) => {
                          const valor = e.target.value;
                          alterarRascunho(episodioAtivo.id, (r) => escreverVital(r, field.campo as CampoVital, valor, new Date()));
                        }}
                        aria-invalid={camposErrados.includes(field.campo as CampoVital)}
                        aria-describedby="sv-avaliacao"
                        className={`eds-input w-full min-h-[48px] px-3 text-lg font-bold font-mono-tabular ${
                          camposErrados.includes(field.campo as CampoVital) ? 'eds-input-error' : ''
                        }`}
                      />
                    </label>
                  ))}
                </div>

                {vitaisAntigos && rascunho.vitaisDesde && (
                  <EdsSystemNotification
                    severity="warning"
                    title={`Valores escritos em ${dataHoraLisboa(new Date(rascunho.vitaisDesde))} e não gravados`}
                    action={
                      <div className="flex flex-wrap gap-2">
                        <EdsButton size="touch" onClick={() => preencher(VITAIS_VAZIOS)}>
                          Apagar valores
                        </EdsButton>
                        <EdsButton
                          variant="neutral"
                          size="touch"
                          onClick={() => preencher({ vitaisDesde: new Date().toISOString() })}
                        >
                          Medi agora, manter
                        </EdsButton>
                      </div>
                    }
                  >
                    Ao gravar, ficam com a hora atual. Se não os mediu agora, apague-os.
                  </EdsSystemNotification>
                )}

                {/* O que aconteceu à última leitura, à vista de quem a gravou. Sai quando se começa outra. */}
                {avisoVitais && vitaisPorPreencher({ pas, pad, fc, spo2, temp }) && (
                  <EdsSystemNotification
                    severity={
                      avisoVitais.nivel === 'critico' ? 'error' : avisoVitais.nivel === 'desvio_ligeiro' ? 'warning' : 'success'
                    }
                  >
                    <strong role={avisoVitais.nivel === 'critico' ? 'alert' : 'status'}>{avisoVitais.texto}</strong>
                  </EdsSystemNotification>
                )}

                {/* Avaliação dos valores escritos */}
                <div id="sv-avaliacao">
                <EdsSystemNotification
                  severity={
                    !avaliacaoVitaisAtual
                      ? camposErrados.length > 0
                        ? 'error'
                        : 'info'
                      : avaliacaoVitaisAtual.nivel === 'desvio_ligeiro'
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
                            ? 'Valores críticos'
                            : avaliacaoVitaisAtual.nivel === 'desvio_ligeiro'
                              ? 'Desvio ligeiro'
                              : 'Valores normais'}
                        </strong>{' '}
                        — {avaliacaoVitaisAtual.acaoRecomendada}
                      </>
                    ) : vitaisPorPreencher({ pas, pad, fc, spo2, temp }) ? (
                      'Escreva os valores que mediu agora.'
                    ) : (
                      leituraVitais.erro
                    )}
                  </span>
                </EdsSystemNotification>
                </div>

                <EdsButton
                  variant="primary"
                  size="touch"
                  onClick={() => void handleGravarVitais()}
                  disabled={aEnviar || teveAlta || !leituraVitais.valores || vitaisAntigos}
                  className="max-sm:w-full"
                >
                  Gravar sinais vitais
                </EdsButton>

                <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)]">
                  <AtosVisita
                    key={episodioAtivo.id}
                    prescricao={episodioAtivo.prescricao}
                    disabled={aEnviar || teveAlta}
                    colheita={rascunho.colheita}
                    onAlterarColheita={(colheita) => preencher({ colheita })}
                    onAdministrar={async (vista) =>
                      (await enviarRegisto(
                        () =>
                          onRegistarAdministracao(
                            episodioAtivo.id,
                            `Terapêutica administrada: ${vista.descricao}`,
                            vista.versao
                          ),
                        'Terapêutica registada.'
                      )) !== 'falhou'
                    }
                    onColher={async (tipoAnalise, refrigerada) =>
                      (await enviarRegisto(
                        () => onRegistarColheitaSangue(episodioAtivo.id, tipoAnalise, refrigerada),
                        `Colheita registada (${tipoAnalise}). Entregar no laboratório em ${refrigerada ? 180 : 120} min.`
                      )) !== 'falhou'
                    }
                  />
                </div>
              </div>

              {/* Step 3: Monitorização de Visita UHD */}
              <div className="eds-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck
                      className="w-4 h-4 text-[var(--eds-navigation-active)] shrink-0"
                      aria-hidden="true"
                    />
                    <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                      3. Monitorização da visita
                    </h4>
                  </div>

                  <EdsTabs
                    ariaLabel="Separadores de monitorização de visita"
                    activeId={abaMonitorizacao}
                    onChange={(aba) => preencher({ abaMonitorizacao: aba })}
                    className="border-b-0"
                    tabs={[
                      { id: 'formulario', label: 'Novo Registo' },
                      {
                        id: 'historico',
                        label: 'Histórico',
                        count: monitorizacoesEpisodioAtivo.length,
                      },
                    ]}
                  />
                </div>

                {/* Escondido, e não retirado, ao ver o histórico: o que está escrito mantém-se. */}
                <div hidden={abaMonitorizacao !== 'formulario'}>
                  <MonitorizacaoVisitaForm
                    key={episodioAtivo.id}
                    rascunhoInicial={rascunhosMonitorizacao.get(chaveMonitorizacao)}
                    onRascunho={(r) =>
                      r
                        ? rascunhosMonitorizacao.set(chaveMonitorizacao, r)
                        : rascunhosMonitorizacao.delete(chaveMonitorizacao)
                    }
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
                        'Monitorização registada.'
                      )
                    }
                  />
                </div>
                {abaMonitorizacao === 'historico' && (
                  <HistoricoMonitorizacaoList
                    key={episodioAtivo.id}
                    registos={monitorizacoesEpisodioAtivo}
                    onCriarNovo={() => preencher({ abaMonitorizacao: 'formulario' })}
                  />
                )}
              </div>

              {/* Step 4: Visit Completion */}
              <div className="eds-card p-5 space-y-4">
                <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                  4. Nota e conclusão{episodioAtivo.altaHoje ? ' (dia de alta)' : ''}
                </h4>

                {/* Nota da visita, obrigatória */}
                <div className="space-y-2">
                  <label
                    htmlFor="nota-evolucao-input"
                    className="text-xs font-bold text-[var(--eds-text-icon-default)] block"
                  >
                    Nota da visita (obrigatória)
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
                    rows={4}
                    maxLength={MAX_NOTA_CHARS}
                    value={notaEvolucao}
                    onChange={(e) => preencher({ notaEvolucao: e.target.value })}
                    placeholder="O que encontrou e o que fez nesta visita"
                    className="eds-input w-full p-3 text-sm"
                  />
                </div>

                {pedeDestinoEquipamento && (
                  <div className="space-y-3">
                    <EdsSystemNotification
                      severity="warning"
                      title="Equipamento Hospitalar no Domicílio"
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
                  disabled={bloqueioAltaEquipamento || aEnviar || teveAlta || notaEvolucao.trim() === ''}
                  onClick={async () => {
                    const notaEnviada = notaEvolucao;
                    const resultado = await enviarRegisto(
                      () =>
                        onRegistarCheckOut(
                          episodioAtivo.id,
                          notaEnviada.trim(),
                          // Só o que está à vista: a escolha pode ter ficado de quando a alta era hoje.
                          (pedeDestinoEquipamento && decisaoEquipAlta) || undefined
                        ),
                      'Visita concluída.'
                    );
                    // Numa falha a nota de evolução fica para nova tentativa.
                    if (resultado !== 'falhou') {
                      alterarRascunho(episodioAtivo.id, (r) => ({
                        decisaoEquipAlta: '',
                        ...(r.notaEvolucao === notaEnviada && { notaEvolucao: '' }),
                      }));
                    }
                  }}
                  className="w-full"
                >
                  {bloqueioAltaEquipamento
                    ? 'Indique o destino do equipamento para concluir'
                    : notaEvolucao.trim() === ''
                      ? 'Escreva a nota para concluir'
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
