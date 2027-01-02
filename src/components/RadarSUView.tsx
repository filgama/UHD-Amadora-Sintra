import { useMemo, useReducer, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Route,
  Search,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import type {
  CandidatoSU,
  EpisodioUHD,
  EquipaTurno,
  PerfilUtilizador,
  PoliticaElegibilidade,
  RascunhoAvaliacaoUHD,
  RegistoAvaliacaoUHD,
  SimulacaoWhatIf,
} from '../types/uhd';
import { avaliarCandidatoDGS } from '../engine/dgsRules';
import { candidatoAberto, chaveRascunhoAvaliacao, type RascunhosAvaliacao } from '../dominio/rascunhosAvaliacao';
import { simularImpactoWhatIf } from '../engine/geoRouting';
import { AvaliacaoUHDForm } from './AvaliacaoUHDForm';
import { HistoricoAvaliacoesList } from './HistoricoAvaliacoesList';
import {
  EdsBadge,
  EdsButton,
  EdsPatientBanner,
  EdsSystemNotification,
  EdsTabs,
  type EdsSeverity,
} from './eds/EdsPrimitives';

interface RadarSUViewProps {
  perfilAtivo: PerfilUtilizador;
  candidatos: CandidatoSU[];
  episodios: EpisodioUHD[];
  equipas: EquipaTurno[];
  avaliacoesUHD: RegistoAvaliacaoUHD[];
  politicaAtiva: PoliticaElegibilidade;
  capacidadeMaximaCamas: number;
  fatorTransito: number;
  onAtualizarCandidato: (atualizado: CandidatoSU) => void;
  onSubmeterAvaliacaoUHD: (
    candidato: CandidatoSU,
    rascunho: RascunhoAvaliacaoUHD,
    equipaRecomendadaId?: string
  ) => Promise<boolean>;
  onAbrirMapaAjustePin: (candidatoId: string) => void;
  onAbrirCriterios: () => void;
  /** Avaliações começadas e não gravadas; vivem na App para resistirem à mudança de ecrã. */
  rascunhos: RascunhosAvaliacao;
}

export function RadarSUView({
  perfilAtivo,
  candidatos,
  episodios,
  equipas,
  avaliacoesUHD,
  politicaAtiva,
  capacidadeMaximaCamas,
  fatorTransito,
  onAtualizarCandidato,
  onSubmeterAvaliacaoUHD,
  onAbrirMapaAjustePin,
  onAbrirCriterios,
  rascunhos,
}: RadarSUViewProps) {
  const [modoFila, setModoFila] = useState<'pendentes' | 'historico'>('pendentes');
  const [filtroSemaforo, setFiltroSemaforo] = useState<'todos' | 'verde' | 'amarelo' | 'vermelho'>('todos');
  const [pesquisa, setPesquisa] = useState('');
  const [selecionadoId, setSelecionadoId] = useState('');
  const [whatIfResult, setWhatIfResult] = useState<SimulacaoWhatIf | null>(null);
  const [emReavaliacao, setEmReavaliacao] = useState(false);
  const [aSubmeter, setASubmeter] = useState(false);
  /** `rascunhos` não é estado do React: volta a desenhar depois de apagar um. */
  const [, atualizar] = useReducer((n: number) => n + 1, 0);
  const [mostrarTodosCriterios, setMostrarTodosCriterios] = useState(false);

  const pendentes = useMemo(
    () => candidatos.filter((c) => c.estadoTriagem === 'pendente'),
    [candidatos]
  );

  const jaAvaliados = useMemo(
    () => candidatos.filter((c) => c.estadoTriagem !== 'pendente'),
    [candidatos]
  );

  const criteriosChecklistPersonalizados = useMemo(
    () =>
      politicaAtiva.criterios.filter(
        (c) => c.ativo && c.parametro === 'checklist_personalizado'
      ),
    [politicaAtiva]
  );

  const avaliacoesPorCandidato = useMemo(() => {
    const mapa = new Map<string, RegistoAvaliacaoUHD[]>();
    for (const av of avaliacoesUHD) {
      const lista = mapa.get(av.candidatoId) ?? [];
      lista.push(av);
      mapa.set(av.candidatoId, lista);
    }
    return mapa;
  }, [avaliacoesUHD]);

  const filaAtivaBase = modoFila === 'pendentes' ? pendentes : jaAvaliados;

  const avaliados = useMemo(
    () =>
      filaAtivaBase.map((c) => ({
        candidato: c,
        decisao: avaliarCandidatoDGS(c, politicaAtiva),
      })),
    [filaAtivaBase, politicaAtiva]
  );

  const filtrados = useMemo(() => {
    const q = pesquisa.trim().toLowerCase();
    return avaliados.filter(({ candidato, decisao }) => {
      if (modoFila === 'pendentes' && filtroSemaforo !== 'todos' && decisao.semaforo !== filtroSemaforo) {
        return false;
      }
      if (!q) return true;
      return (
        candidato.nome.toLowerCase().includes(q) ||
        candidato.processo.toLowerCase().includes(q) ||
        candidato.diagnostico.toLowerCase().includes(q) ||
        candidato.moradaInternamento.freguesia.toLowerCase().includes(q)
      );
    });
  }, [avaliados, modoFila, filtroSemaforo, pesquisa]);

  const aberto = candidatoAberto(
    candidatos,
    selecionadoId,
    (filtrados.length > 0 ? filtrados : avaliados).map((a) => a.candidato)
  );
  // Fixa o candidato mostrado: uma atualização da lista nunca o troca por outro.
  if (aberto && aberto.id !== selecionadoId) setSelecionadoId(aberto.id);
  const itemAtivo = useMemo(
    () => (aberto ? { candidato: aberto, decisao: avaliarCandidatoDGS(aberto, politicaAtiva) } : null),
    [aberto, politicaAtiva]
  );
  const chaveRascunho = aberto ? chaveRascunhoAvaliacao(perfilAtivo.id, aberto.id) : '';

  const avaliacoesDoItemAtivo = useMemo(
    () => (itemAtivo ? avaliacoesPorCandidato.get(itemAtivo.candidato.id) ?? [] : []),
    [itemAtivo, avaliacoesPorCandidato]
  );

  const camasOcupadas = episodios.filter((e) => e.estado !== 'alta_concluida').length;
  const vagasDisponiveis = Math.max(0, capacidadeMaximaCamas - camasOcupadas);
  const equipasAtivasCount = equipas.filter((e) => e.ativa).length;

  const contagensPendentes = useMemo(() => {
    const avaliadosPend = pendentes.map((c) => avaliarCandidatoDGS(c, politicaAtiva));
    return {
      todos: avaliadosPend.length,
      verde: avaliadosPend.filter((d) => d.semaforo === 'verde').length,
      amarelo: avaliadosPend.filter((d) => d.semaforo === 'amarelo').length,
      vermelho: avaliadosPend.filter((d) => d.semaforo === 'vermelho').length,
    };
  }, [pendentes, politicaAtiva]);

  const handleConfirmarPinRapido = (candidato: CandidatoSU) => {
    onAtualizarCandidato({
      ...candidato,
      moradaInternamento: {
        ...candidato.moradaInternamento,
        pinConfirmadoManualmente: true,
      },
    });
  };

  const handleCorrerWhatIf = (candidato: CandidatoSU) => {
    const res = simularImpactoWhatIf(candidato, equipas, episodios, fatorTransito);
    setWhatIfResult(res);
  };

  const mostrarFormulario =
    itemAtivo !== null &&
    (itemAtivo.candidato.estadoTriagem === 'pendente' || emReavaliacao || rascunhos.has(chaveRascunho));
  const avaliadoPorOutro =
    modoFila === 'pendentes' && !aSubmeter && itemAtivo !== null && itemAtivo.candidato.estadoTriagem !== 'pendente';

  const getStatusMeta = (
    candidato: CandidatoSU,
    semaforo: 'verde' | 'amarelo' | 'vermelho'
  ): { icon: typeof CheckCircle2; severity: EdsSeverity; text: string } => {
    if (candidato.estadoTriagem === 'admitido') {
      return { icon: CheckCircle2, severity: 'success', text: 'Admitido' };
    }
    if (candidato.estadoTriagem === 'recusado') {
      return { icon: XCircle, severity: 'high', text: 'Não Admitido' };
    }
    if (semaforo === 'verde') {
      return { icon: CheckCircle2, severity: 'success', text: 'Elegível' };
    }
    if (semaforo === 'amarelo') {
      return { icon: AlertTriangle, severity: 'mid', text: 'Validar' };
    }
    return { icon: XCircle, severity: 'high', text: 'Excluído' };
  };

  return (
    <div className="space-y-5">
      {/* Contextual Capacity & Active Clinical Policy Header */}
      <div className="eds-card px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">
            Radar da Urgência
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--eds-text-icon-label)]">
            <span className="font-mono-tabular text-[var(--eds-text-icon-default)] font-semibold">
              {camasOcupadas}/{capacidadeMaximaCamas} camas ocupadas
            </span>
            <EdsBadge severity={vagasDisponiveis > 0 ? 'success' : 'high'}>
              {vagasDisponiveis > 0
                ? `${vagasDisponiveis} vaga(s) disponível(eis) · ${equipasAtivasCount} equipas ativas`
                : 'Sem vagas disponíveis'}
            </EdsBadge>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <EdsButton variant="neutral" size="sm" onClick={onAbrirCriterios}>
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            Critérios de Elegibilidade
          </EdsButton>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Candidate Queue (Pendentes + Avaliados / Recusados for Reavaliação) */}
        <section
          aria-label="Lista de candidatos do Serviço de Urgência"
          className="xl:col-span-5 xl:sticky xl:top-16 eds-card overflow-hidden"
        >
          <div className="border-b border-[var(--eds-border-subtle-divider)]">
            <EdsTabs
              ariaLabel="Estado dos candidatos no Radar SU"
              activeId={modoFila}
              onChange={(id) => {
                setModoFila(id);
                setSelecionadoId('');
                setEmReavaliacao(false);
              }}
              tabs={[
                { id: 'pendentes', label: 'Pendentes', count: pendentes.length },
                { id: 'historico', label: 'Avaliados (30 dias)', count: jaAvaliados.length },
              ]}
            />
          </div>

          <div className="px-5 py-4 border-b border-[var(--eds-border-subtle-divider)] space-y-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-[var(--eds-text-icon-hint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={pesquisa}
                onChange={(e) => setPesquisa(e.target.value)}
                placeholder="Pesquisar doente, processo, diagnóstico ou freguesia..."
                aria-label="Pesquisar candidatos da urgência"
                className="eds-input w-full pl-9 pr-3 py-2"
              />
            </div>

            {modoFila === 'pendentes' && (
              <div
                className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-subtle-divider)] rounded-[var(--eds-shape-small)]"
                role="tablist"
                aria-label="Filtrar por semáforo DGS"
              >
                {(
                  [
                    { id: 'todos', label: `Todos (${contagensPendentes.todos})` },
                    { id: 'verde', label: `Elegíveis (${contagensPendentes.verde})` },
                    { id: 'amarelo', label: `Validar (${contagensPendentes.amarelo})` },
                    { id: 'vermelho', label: `Excluídos (${contagensPendentes.vermelho})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filtroSemaforo === tab.id}
                    onClick={() => setFiltroSemaforo(tab.id)}
                    className={`px-2 py-1.5 text-xs rounded-[var(--eds-shape-small)] transition-colors whitespace-nowrap truncate cursor-pointer ${
                      filtroSemaforo === tab.id
                        ? 'bg-[var(--eds-background-fill-01)] text-[var(--eds-navigation-active)] font-semibold shadow-[var(--eds-level-01)]'
                        : 'text-[var(--eds-text-icon-label)] font-medium hover:text-[var(--eds-text-icon-default)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filtrados.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--eds-text-icon-default)]">
                {modoFila === 'pendentes'
                  ? 'Sem candidatos pendentes para este filtro.'
                  : 'Sem candidatos avaliados nos últimos 30 dias.'}
              </p>
              <p className="text-xs text-[var(--eds-text-icon-label)]">
                {modoFila === 'pendentes'
                  ? 'Novos doentes sinalizados no Serviço de Urgência surgem automaticamente nesta lista.'
                  : 'Assim que concluir uma Avaliação UHD (Admissão ou Não Admissão), o registo fica disponível aqui para consulta ou Reavaliação.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--eds-border-subtle-divider)] max-h-[680px] overflow-y-auto">
              {filtrados.map(({ candidato, decisao }) => {
                const isSelected = itemAtivo?.candidato.id === candidato.id;
                const numAvals = (avaliacoesPorCandidato.get(candidato.id) ?? []).length;
                const statusInfo = getStatusMeta(candidato, decisao.semaforo);
                const StatusIcon = statusInfo.icon;

                return (
                  <li key={candidato.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelecionadoId(candidato.id);
                        setWhatIfResult(null);
                        setEmReavaliacao(false);
                        setMostrarTodosCriterios(false);
                      }}
                      className={`w-full text-left pl-[17px] pr-5 py-4 transition-colors cursor-pointer border-l-[3px] ${
                        isSelected
                          ? 'bg-[var(--eds-background-selected)] border-l-[var(--eds-border-container-selected)]'
                          : 'border-l-transparent hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[var(--eds-text-icon-default)] truncate">
                            {candidato.nome}
                          </div>
                          <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                            <span className="font-mono-tabular">{candidato.processo}</span>
                            <span aria-hidden="true">·</span>
                            <span>{candidato.idade} anos</span>
                            <span aria-hidden="true">·</span>
                            <span>Entrada SU · {candidato.hl7Timestamp}</span>
                          </div>
                        </div>
                        <EdsBadge severity={statusInfo.severity}>
                          <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          {statusInfo.text}
                        </EdsBadge>
                      </div>

                      <p className="text-xs text-[var(--eds-text-icon-default)] mt-2 line-clamp-1">
                        {candidato.diagnostico}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-[var(--eds-text-icon-label)]">
                        <span>{candidato.moradaInternamento.freguesia}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">~{decisao.tempoConducaoMin} min</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          PAS {candidato.sinaisVitais.pas}/{candidato.sinaisVitais.pad} · SpO2{' '}
                          {candidato.sinaisVitais.spo2}%
                        </span>
                        {numAvals > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular font-semibold text-[var(--eds-navigation-active)]">
                              {numAvals} aval.
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Official EDS Patient Banner + DGS Summary + Avaliação UHD Form & History */}
        <section
          aria-label="Detalhe do candidato e Avaliação UHD"
          className="xl:col-span-7 space-y-5"
        >
          {!itemAtivo ? (
            <div className="eds-card py-16 px-6 text-center text-sm text-[var(--eds-text-icon-label)]">
              Selecione um candidato da lista da urgência para rever os critérios DGS e preencher a
              Avaliação UHD.
            </div>
          ) : (
            <>
              {/* Official EDS 2.0 Patient Banner: Name -> ID -> Sex -> Age -> Context */}
              {(() => {
                const statusInfo = getStatusMeta(itemAtivo.candidato, itemAtivo.decisao.semaforo);
                const StatusIcon = statusInfo.icon;
                return (
                  <EdsPatientBanner
                    nome={itemAtivo.candidato.nome}
                    processo={itemAtivo.candidato.processo}
                    sexo={itemAtivo.candidato.sexo}
                    idade={itemAtivo.candidato.idade}
                    diagnostico={itemAtivo.candidato.diagnostico}
                    metadata={[
                      {
                        label: 'Janela Sugerida',
                        value: `${itemAtivo.candidato.janelaHorariaSugerida.inicio}–${itemAtivo.candidato.janelaHorariaSugerida.fim}`,
                        mono: true,
                      },
                      {
                        label: 'Sinalizado SU',
                        value: itemAtivo.candidato.hl7Timestamp,
                        mono: true,
                      },
                    ]}
                    statusBadge={
                      <EdsBadge severity={statusInfo.severity}>
                        <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        {statusInfo.text}
                      </EdsBadge>
                    }
                  />
                );
              })()}

              <div className="eds-card p-6 space-y-6">
                {/* Compact DGS Criteria Summary with Progressive Disclosure */}
                {(() => {
                  const alertasCriterios = [
                    ...itemAtivo.decisao.failedRules,
                    ...itemAtivo.decisao.pendingRules,
                  ];
                  const totalCriterios =
                    alertasCriterios.length + itemAtivo.decisao.passedRules.length;
                  const regrasVisiveis = mostrarTodosCriterios
                    ? [...alertasCriterios, ...itemAtivo.decisao.passedRules]
                    : alertasCriterios;

                  return (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                            Critérios de Elegibilidade
                          </h3>
                          <span className="text-xs text-[var(--eds-text-icon-label)] font-mono-tabular">
                            {itemAtivo.decisao.failedRules.length > 0
                              ? `${itemAtivo.decisao.failedRules.length} exclusão(ões) · ${itemAtivo.decisao.passedRules.length} cumpridos`
                              : itemAtivo.decisao.pendingRules.length > 0
                                ? `${itemAtivo.decisao.pendingRules.length} por validar · ${itemAtivo.decisao.passedRules.length} cumpridos`
                                : `Todos cumpridos (${itemAtivo.decisao.passedRules.length}/${totalCriterios})`}
                          </span>
                        </div>

                        <EdsButton
                          variant="ghost"
                          size="sm"
                          aria-expanded={mostrarTodosCriterios}
                          onClick={() => setMostrarTodosCriterios((v) => !v)}
                        >
                          {mostrarTodosCriterios ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                              Ocultar cumpridos
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                              Ver todos os critérios ({totalCriterios})
                            </>
                          )}
                        </EdsButton>
                      </div>

                      {regrasVisiveis.length > 0 && (
                        <div className="divide-y divide-[var(--eds-border-subtle-divider)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-medium)] overflow-hidden">
                          {regrasVisiveis.map((regra) => {
                            const Icon =
                              regra.estado === 'passou'
                                ? CheckCircle2
                                : regra.estado === 'pendente'
                                  ? AlertTriangle
                                  : XCircle;
                            const iconColor =
                              regra.estado === 'passou'
                                ? 'text-[var(--eds-text-icon-green)]'
                                : regra.estado === 'pendente'
                                  ? 'text-[var(--eds-text-icon-orange)]'
                                  : 'text-[var(--eds-text-icon-red)]';
                            const severity: EdsSeverity =
                              regra.estado === 'passou'
                                ? 'success'
                                : regra.estado === 'pendente'
                                  ? 'mid'
                                  : 'high';

                            return (
                              <div
                                key={regra.id}
                                className="px-4 py-2.5 flex items-start justify-between gap-4 bg-[var(--eds-background-fill-01)]"
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <Icon
                                    className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`}
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
                                      {regra.label}
                                    </div>
                                    <div className="text-xs text-[var(--eds-text-icon-label)]">
                                      {regra.detalhe}
                                    </div>
                                  </div>
                                </div>
                                <EdsBadge severity={severity}>
                                  {regra.estado === 'passou'
                                    ? 'Cumprido'
                                    : regra.estado === 'pendente'
                                      ? 'Por validar'
                                      : 'Exclusão'}
                                </EdsBadge>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Route Impact Simulator */}
                <div className="eds-card-filled px-4 py-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-[var(--eds-text-icon-default)]">
                        Impacto na Rota de Amanhã
                      </h4>
                      <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                        Estima o acréscimo de tempo e equipa recomendada antes da admissão.
                      </p>
                    </div>
                    <EdsButton
                      variant="tertiary"
                      size="sm"
                      onClick={() => handleCorrerWhatIf(itemAtivo.candidato)}
                    >
                      <Route className="w-3.5 h-3.5" aria-hidden="true" />
                      Simular impacto na rota
                    </EdsButton>
                  </div>

                  {whatIfResult && whatIfResult.candidatoId === itemAtivo.candidato.id && (
                    <EdsSystemNotification
                      severity={whatIfResult.viavel ? 'success' : 'warning'}
                      title={`${whatIfResult.equipaRecomendadaNome} (+${whatIfResult.deltaMinutos} min · +${whatIfResult.deltaKm} km)`}
                    >
                      <div className="space-y-1.5 text-xs">
                        <p className="inline-flex items-center gap-1.5">
                          <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{whatIfResult.resumo}</span>
                        </p>
                        {whatIfResult.impactoJanelas.length > 0 && (
                          <ul className="list-disc pl-4 space-y-0.5 text-[var(--eds-text-icon-orange)]">
                            {whatIfResult.impactoJanelas.map((imp) => (
                              <li key={imp}>{imp}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </EdsSystemNotification>
                  )}
                </div>

                {/* Official HFF Avaliação UHD Form OR Evaluated History with Reavaliação */}
                {mostrarFormulario ? (
                  <>
                    <AvaliacaoUHDForm
                      key={chaveRascunho}
                      rascunhoGuardado={rascunhos.get(chaveRascunho)}
                      onGuardarRascunho={(r) => rascunhos.set(chaveRascunho, r)}
                      candidato={itemAtivo.candidato}
                      decisaoDGS={itemAtivo.decisao}
                      perfilAtivo={perfilAtivo}
                      avaliacaoAnterior={avaliacoesDoItemAtivo[0]}
                      criteriosPersonalizados={criteriosChecklistPersonalizados}
                      vagasDisponiveis={vagasDisponiveis}
                      equipaWhatIfNome={
                        whatIfResult?.candidatoId === itemAtivo.candidato.id
                          ? whatIfResult.equipaRecomendadaNome
                          : undefined
                      }
                      onSincronizarCandidato={onAtualizarCandidato}
                      onConfirmarPinRapido={handleConfirmarPinRapido}
                      onAbrirMapaAjustePin={onAbrirMapaAjustePin}
                      onSubmeter={async (rascunho) => {
                        setASubmeter(true);
                        const gravado = await onSubmeterAvaliacaoUHD(
                          itemAtivo.candidato,
                          rascunho,
                          whatIfResult?.candidatoId === itemAtivo.candidato.id
                            ? whatIfResult.equipaRecomendadaId
                            : undefined
                        ).finally(() => setASubmeter(false));
                        // Falhou (rede, validação, conflito): o formulário fica aberto com o rascunho.
                        if (!gravado) return;
                        rascunhos.delete(chaveRascunho);
                        // Na fila de pendentes passa ao seguinte, salvo se entretanto se abriu outro.
                        if (modoFila === 'pendentes') {
                          setSelecionadoId((atual) => (atual === itemAtivo.candidato.id ? '' : atual));
                        }
                        setWhatIfResult(null);
                        setEmReavaliacao(false);
                      }}
                      onCancelar={
                        itemAtivo.candidato.estadoTriagem !== 'pendente'
                          ? () => {
                              if (
                                rascunhos.has(chaveRascunho) &&
                                !window.confirm('O que escreveu nesta avaliação não foi gravado e perde-se. Cancelar?')
                              ) {
                                return;
                              }
                              rascunhos.delete(chaveRascunho);
                              setEmReavaliacao(false);
                              atualizar();
                            }
                          : undefined
                      }
                    />

                    {avaliacoesDoItemAtivo.length > 0 && (
                      <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)]">
                        <HistoricoAvaliacoesList registos={avaliacoesDoItemAtivo} />
                      </div>
                    )}
                  </>
                ) : (
                  <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)] space-y-4">
                    {avaliadoPorOutro && (
                      <EdsSystemNotification severity="warning">
                        Este doente foi avaliado entretanto por outra pessoa e já não está na lista de pendentes.
                      </EdsSystemNotification>
                    )}
                    <EdsSystemNotification
                      severity={itemAtivo.candidato.estadoTriagem === 'admitido' ? 'success' : 'error'}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <span>
                          Estado atual no Radar SU:{' '}
                          <strong>
                            {itemAtivo.candidato.estadoTriagem === 'admitido'
                              ? 'Admitido em Internados UHD'
                              : 'Não Admitido (disponível para Reavaliação)'}
                          </strong>
                        </span>
                        <span className="font-mono-tabular text-[var(--eds-text-icon-label)]">
                          {avaliacoesDoItemAtivo.length} registo(s) de avaliação
                        </span>
                      </div>
                    </EdsSystemNotification>

                    <HistoricoAvaliacoesList
                      registos={avaliacoesDoItemAtivo}
                      onIniciarReavaliacao={() => setEmReavaliacao(true)}
                      textoBotaoReavaliacao={
                        itemAtivo.candidato.estadoTriagem === 'recusado'
                          ? 'Iniciar Reavaliação UHD'
                          : 'Registar Nova Reavaliação'
                      }
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
