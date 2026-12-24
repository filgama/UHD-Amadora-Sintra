import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  PhoneCall,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import { quandoLisboa } from '../../shared/datas';
import { reavaliacaoPendente, segurancaEquipaPorConfirmar } from '../engine/situacaoClinica';
import { porVisitar } from '../dominio/comandos/rotas';
import { useAgora } from './useAgora';
import type {
  ConflitoSync,
  EpisodioUHD,
  EquipaTurno,
  PedidoVisitaNaoProgramada,
  PerfilUtilizador,
  RegistoAvaliacaoUHD,
  RegistoMonitorizacaoVisita,
  ResultadoEnvio,
} from '../types/uhd';
import { LABELS_TIPO_FECHO, type TipoFecho } from '../../shared/alta';
import { altasAnulaveis, formatarDataAlta } from '../dominio/altaUi';
import type { EntradaRegistarAlta } from '../dominio/comandos/alta';
import { LABELS_PROCEDIMENTO } from '../engine/clinicalOps';
import { LABELS_TIPO_TRANSPORTE_UHD } from '../engine/uhdAssessment';
import { MonitorizacaoVisitaForm } from './MonitorizacaoVisitaForm';
import { HistoricoMonitorizacaoList } from './HistoricoMonitorizacaoList';
import { HistoricoAvaliacoesList } from './HistoricoAvaliacoesList';
import { HistoricoSinaisVitais } from './HistoricoSinaisVitais';
import { ListaNotas } from './ListaNotas';
import { RegistarAltaDialogo } from './RegistarAltaDialogo';
import {
  EdsBadge,
  EdsButton,
  EdsPatientBanner,
  EdsSystemNotification,
  EdsTabs,
  type EdsSeverity,
} from './eds/EdsPrimitives';

interface CamasCapacidadeViewProps {
  perfilAtivo: PerfilUtilizador;
  fatorTransito: number;
  episodios: EpisodioUHD[];
  equipas: EquipaTurno[];
  conflitos: ConflitoSync[];
  monitorizacoes: RegistoMonitorizacaoVisita[];
  avaliacoesUHD: RegistoAvaliacaoUHD[];
  pedidosNaoProgramados: PedidoVisitaNaoProgramada[];
  capacidadeMaximaCamas: number;
  onToggleEquipaAtiva: (equipaId: string, confirmarSemEquipa?: boolean) => void;
  onReotimizarEquipasAtivas: () => void;
  onResolverLoneWorker: (episodioId: string) => void;
  /** `null` se o servidor aceitou; senão o motivo da recusa. */
  onRegistarAlta: (entrada: EntradaRegistarAlta, idComando: string) => Promise<string | null>;
  onAnularAlta: (episodioId: string) => Promise<string | null>;
  onSessaoExpirada: () => void;
  sessaoExpirada: boolean;
  /** Só na demonstração: `undefined` esconde o botão. */
  onAlterarPrescricaoServidor?: (episodioId: string) => void;
  onResolverConflito: (
    conflitoId: string,
    decisao: 'manter_servidor_anexar_registo' | 'validar_administracao_terreno'
  ) => void;
  onRegistarMonitorizacaoVisita: (registo: RegistoMonitorizacaoVisita) => Promise<ResultadoEnvio>;
  onAgendarVisitaNaoProgramada: (pedidoId: string) => void;
  onResolverPedidoNaoProgramado: (pedidoId: string) => void;
  onAbrirModoTerreno: (episodioId: string) => void;
}

const textoPrevisaoAlta = (ep: EpisodioUHD) =>
  ep.previsaoAltaDias === null
    ? 'Alta por confirmar'
    : ep.altaHoje
      ? 'Alta hoje'
      : ep.previsaoAltaDias < 0
        ? `Alta prevista há ${-ep.previsaoAltaDias}d`
        : `Alta em ${ep.previsaoAltaDias}d`;

export function CamasCapacidadeView({
  perfilAtivo,
  fatorTransito,
  episodios,
  equipas,
  conflitos,
  monitorizacoes,
  avaliacoesUHD,
  pedidosNaoProgramados,
  capacidadeMaximaCamas,
  onToggleEquipaAtiva,
  onReotimizarEquipasAtivas,
  onResolverLoneWorker,
  onRegistarAlta,
  onAnularAlta,
  onSessaoExpirada,
  sessaoExpirada,
  onAlterarPrescricaoServidor,
  onResolverConflito,
  onRegistarMonitorizacaoVisita,
  onAgendarVisitaNaoProgramada,
  onResolverPedidoNaoProgramado,
  onAbrirModoTerreno,
}: CamasCapacidadeViewProps) {
  const [filtroRisco, setFiltroRisco] = useState<'todos' | 'alertas' | 'alta'>('todos');
  const [episodioModalId, setEpisodioModalId] = useState<string | null>(null);
  const [abaModal, setAbaModal] = useState<'novo' | 'historico' | 'avaliacao' | 'sinais' | 'notas'>('novo');
  const [altaPedida, setAltaPedida] = useState<{ episodioId: string; tipo?: TipoFecho } | null>(null);
  const [anulacao, setAnulacao] = useState<{ episodioId: string; aEnviar: boolean; erro?: string } | null>(null);

  const [equipaADesativar, setEquipaADesativar] = useState<string | null>(null);

  const agora = useAgora();

  const episodiosAtivos = useMemo(
    () =>
      episodios
        .filter((e) => e.estado !== 'alta_concluida')
        .sort((a, b) => a.riscoPrioridade - b.riscoPrioridade || a.nome.localeCompare(b.nome)),
    [episodios]
  );

  const filtrados = useMemo(() => {
    if (filtroRisco === 'alertas') {
      return episodiosAtivos.filter(
        (e) =>
          e.estado === 'alerta_clinico' ||
          e.estado === 'reavaliacao_60m' ||
          e.estado === 'alerta_su' ||
          segurancaEquipaPorConfirmar(e, agora) ||
          e.atrasoAcumuladoMin > 0 ||
          e.visitaNaoProgramadaPendente
      );
    }
    if (filtroRisco === 'alta') {
      return episodiosAtivos.filter((e) => e.altaHoje || (e.previsaoAltaDias !== null && e.previsaoAltaDias <= 1));
    }
    return episodiosAtivos;
  }, [episodiosAtivos, filtroRisco, agora]);

  const conflitosAbertos = conflitos.filter((c) => !c.resolvido);
  const loneWorkerAlertas = episodiosAtivos.filter((e) => segurancaEquipaPorConfirmar(e, agora));
  const reavaliacoesAtrasadas = episodiosAtivos.filter((e) => reavaliacaoPendente(e, agora)?.atrasada);
  const alertasSU = episodiosAtivos.filter((e) => e.estado === 'alerta_su');
  const pedidosPendentes = pedidosNaoProgramados.filter((p) => p.estado === 'pendente');
  const equipasAtivas = equipas.filter((e) => e.ativa);

  // Procura em todos os episódios: se um colega registar a alta, a janela fica aberta e o rascunho não se perde.
  const episodioModal = useMemo(
    () => (episodioModalId ? episodios.find((e) => e.id === episodioModalId) ?? null : null),
    [episodioModalId, episodios]
  );
  const modalTeveAlta = episodioModal?.estado === 'alta_concluida';

  // A janela de alta usa todos os episódios: se outro profissional der a alta, o texto escrito não se perde.
  const episodioAlta = altaPedida ? episodios.find((e) => e.id === altaPedida.episodioId) ?? null : null;
  const altasRecentes = altasAnulaveis(episodios, new Date());

  /** A alta registada pelo próprio utilizador fecha a janela do doente. */
  const registarAlta = async (entrada: EntradaRegistarAlta, idComando: string) => {
    const recusa = await onRegistarAlta(entrada, idComando);
    if (recusa === null) setEpisodioModalId((id) => (id === entrada.episodioId ? null : id));
    return recusa;
  };

  // A linha pode sair da lista (alta anulada por um colega, ou fora do prazo): o erro sai com ela.
  const anulacaoSemLinha =
    anulacao !== null && !anulacao.aEnviar && !altasRecentes.some((e) => e.id === anulacao.episodioId);
  useEffect(() => {
    if (anulacaoSemLinha) setAnulacao(null);
  }, [anulacaoSemLinha]);

  const confirmarAnulacao = async (episodioId: string) => {
    setAnulacao({ episodioId, aEnviar: true });
    const recusa = await onAnularAlta(episodioId);
    setAnulacao(recusa === null ? null : { episodioId, aEnviar: false, erro: recusa });
  };

  const monitorizacoesPorEpisodio = useMemo(() => {
    const mapa = new Map<string, RegistoMonitorizacaoVisita[]>();
    for (const m of monitorizacoes) {
      const lista = mapa.get(m.episodioId) ?? [];
      lista.push(m);
      mapa.set(m.episodioId, lista);
    }
    return mapa;
  }, [monitorizacoes]);

  const avaliacoesPorEpisodio = useMemo(() => {
    const mapa = new Map<string, RegistoAvaliacaoUHD[]>();
    for (const ep of episodios) {
      const lista = avaliacoesUHD.filter(
        (a) =>
          a.episodioId === ep.id ||
          (ep.candidatoOrigemId !== undefined && a.candidatoId === ep.candidatoOrigemId)
      );
      mapa.set(ep.id, lista);
    }
    return mapa;
  }, [avaliacoesUHD, episodios]);

  const getEquipaNome = (id: string) =>
    equipas.find((eq) => eq.id === id)?.nome.split('·')[0].trim() ?? id;

  return (
    <div className="space-y-5">
      {/* Critical Operational Alerts Row (EDS System Notifications) */}
      {(alertasSU.length > 0 ||
        pedidosPendentes.length > 0 ||
        loneWorkerAlertas.length > 0 ||
        reavaliacoesAtrasadas.length > 0 ||
        conflitosAbertos.length > 0) && (
        <div className="space-y-3">
          {pedidosPendentes.map((ped) => {
            const isMedico = ped.nivelPrevencao === 'P4';
            return (
              <EdsSystemNotification
                key={ped.id}
                severity={isMedico ? 'error' : 'warning'}
                title={`Alerta ${ped.nivelPrevencao} · Sugestão de Visita Não Programada (${
                  isMedico ? 'Avaliação Médica' : 'Avaliação Enfermagem'
                })`}
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <EdsButton
                      variant="neutral"
                      size="sm"
                      onClick={() => onResolverPedidoNaoProgramado(ped.id)}
                    >
                      Marcar Resolvido
                    </EdsButton>
                    <EdsButton
                      variant={isMedico ? 'danger' : 'primary'}
                      size="sm"
                      onClick={() => onAgendarVisitaNaoProgramada(ped.id)}
                    >
                      Adicionar Visita à Rota
                    </EdsButton>
                  </div>
                }
              >
                <div className="text-xs space-y-0.5">
                  <p>
                    <strong>{ped.nomeDoente}</strong> ({ped.freguesia}) — {ped.motivoResumo}
                  </p>
                  <p className="text-[var(--eds-text-icon-label)]">
                    Equipa recomendada: <strong>{ped.equipaSugeridaNome}</strong> · Deslocação
                    estimada{' '}
                    <span className="font-mono-tabular font-semibold">
                      ~{ped.tempoDeslocacaoEstMin} min
                    </span>{' '}
                    · Registado {ped.criadoEm}
                  </p>
                </div>
              </EdsSystemNotification>
            );
          })}

          {alertasSU.map((ep) => (
            <EdsSystemNotification
              key={ep.id}
              severity="error"
              title="Doente a caminho do hospital"
              action={
                <EdsButton
                  variant="danger"
                  size="sm"
                  className="max-sm:!min-h-[44px]"
                  onClick={() => setAltaPedida({ episodioId: ep.id, tipo: 'transferencia_hospitalar' })}
                >
                  Transferido para o hospital
                </EdsButton>
              }
            >
              <span className="text-xs">
                {ep.nome} ({ep.processo}) vai a caminho do hospital.{' '}
                {ep.alertaSuDetalhe ?? 'Evitar deslocação em vão.'}
              </span>
            </EdsSystemNotification>
          ))}

          {reavaliacoesAtrasadas.map((ep) => (
            <EdsSystemNotification
              key={`reav-${ep.id}`}
              severity="error"
              title="Reavaliação em atraso"
              action={
                <EdsButton variant="neutral" size="sm" className="max-sm:!min-h-[44px]" onClick={() => onAbrirModoTerreno(ep.id)}>
                  Abrir no Terreno
                </EdsButton>
              }
            >
              <span className="text-xs">
                <strong>{ep.nome}</strong> tinha um desvio nos sinais vitais e devia ter sido reavaliado{' '}
                {quandoLisboa(reavaliacaoPendente(ep, agora)!.prazo!, agora)}. Não há medição nova.
              </span>
            </EdsSystemNotification>
          ))}

          {loneWorkerAlertas.map((ep) => {
            const eq = equipas.find((t) => t.id === ep.equipaId);
            return (
              <EdsSystemNotification
                key={`lw-${ep.id}`}
                severity="warning"
                title="Verificação de Segurança da Equipa"
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`tel:${eq?.telefoneDireto?.replace(/\s+/g, '') ?? ''}`}
                      className="eds-btn eds-btn-neutral !min-h-8 !px-3 !py-1 !text-xs"
                    >
                      <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                      Ligar Equipa
                    </a>
                    <EdsButton
                      variant="primary"
                      size="sm"
                      onClick={() => onResolverLoneWorker(ep.id)}
                    >
                      Confirmar Equipa Segura
                    </EdsButton>
                  </div>
                }
              >
                <span className="text-xs">
                  {eq?.nome ?? ep.equipaId} em domicílio de <strong>{ep.nome}</strong> há mais do
                  dobro do tempo previsto ({ep.tempoPrevistoMin} min), sem saída registada
                  {ep.checkInAt ? ` (chegada às ${ep.checkInAt})` : ''} · Tel:{' '}
                  <span className="font-mono-tabular">{eq?.telefoneDireto}</span>
                </span>
              </EdsSystemNotification>
            );
          })}

          {conflitosAbertos.map((conf) => (
            <div
              key={conf.id}
              role="alert"
              className="eds-card p-4 border-[var(--eds-status-mid-border)] space-y-3"
            >
              <EdsSystemNotification
                severity="warning"
                title={`Divergência de Prescrição · ${conf.nomeDoente}`}
              >
                <span className="text-xs">
                  A prescrição foi alterada enquanto a equipa estava no domicílio. Valide qual a
                  conduta a manter:
                </span>
              </EdsSystemNotification>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="eds-card-filled p-3">
                  <div className="font-semibold text-[var(--eds-text-icon-default)]">
                    Registo da Equipa no Terreno
                  </div>
                  <p className="text-[var(--eds-text-icon-default)] mt-1">
                    {conf.eventoLocal.resumo}
                  </p>
                  <div className="text-[var(--eds-text-icon-label)] mt-1 font-mono-tabular">
                    {conf.eventoLocal.timestamp}
                  </div>
                </div>
                <div className="p-3 bg-[var(--eds-status-mid-surface)] border border-[var(--eds-status-mid-border)] rounded-[var(--eds-shape-medium)]">
                  <div className="font-semibold text-[var(--eds-text-icon-default)]">
                    Prescrição Atualizada
                  </div>
                  <p className="text-[var(--eds-text-icon-default)] mt-1">
                    {conf.prescricaoServidor.descricao}
                  </p>
                  <div className="text-[var(--eds-text-icon-label)] mt-1">
                    {conf.prescricaoServidor.atualizadoPor} · {conf.prescricaoServidor.atualizadoEm}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <EdsButton
                  variant="neutral"
                  size="sm"
                  onClick={() => onResolverConflito(conf.id, 'manter_servidor_anexar_registo')}
                >
                  Manter prescrição atual
                </EdsButton>
                <EdsButton
                  variant="primary"
                  size="sm"
                  onClick={() => onResolverConflito(conf.id, 'validar_administracao_terreno')}
                >
                  Validar administração de terreno
                </EdsButton>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Daily Capacity Manager */}
      <section
        aria-label="Gestor de capacidade diária e equipas"
        className="eds-card p-5 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="eds-h4 font-bold text-[var(--eds-text-icon-default)]">
              Capacidade e Equipas do Turno
            </h2>
            <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
              <span className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                {episodiosAtivos.length}/{capacidadeMaximaCamas}
              </span>{' '}
              camas ocupadas · {equipasAtivas.length} de {equipas.length} equipas ativas
            </p>
          </div>
          <EdsButton variant="primary" size="sm" onClick={onReotimizarEquipasAtivas}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Reotimizar Rotas ({equipasAtivas.length} Equipas)
          </EdsButton>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {equipas.map((eq) => {
            const count = episodiosAtivos.filter((e) => e.equipaId === eq.id).length;
            const faltam = porVisitar(episodios, eq.id).length;
            return (
              <div
                key={eq.id}
                className={`p-4 border rounded-[var(--eds-shape-medium)] transition-colors ${
                  eq.ativa
                    ? 'bg-[var(--eds-background-fill-01)] border-[var(--eds-border-container-default)]'
                    : 'bg-[var(--eds-background-fill-03)] border-[var(--eds-border-subtle-divider)] opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--eds-text-icon-default)] truncate">
                      {eq.nome}
                    </div>
                    <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                      {eq.viatura} ·{' '}
                      <span className="font-mono-tabular">
                        {eq.horaSaida}–{eq.horaFimTurno}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      eq.ativa && faltam > 0 ? setEquipaADesativar(eq.id) : onToggleEquipaAtiva(eq.id)
                    }
                    aria-pressed={eq.ativa}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-[var(--eds-shape-small)] border whitespace-nowrap transition-colors cursor-pointer ${
                      eq.ativa
                        ? 'bg-[var(--eds-status-success-surface)] border-[var(--eds-status-success-border)] text-[var(--eds-text-icon-green)]'
                        : 'bg-[var(--eds-background-fill-01)] border-[var(--eds-border-default)] text-[var(--eds-text-icon-label)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                    }`}
                  >
                    {eq.ativa ? 'Ativa' : 'Indisponível'}
                  </button>
                </div>

                {equipaADesativar === eq.id && eq.ativa && (
                  <div role="alertdialog" aria-label={`Equipa indisponível — ${eq.nome}`} className="mt-3 space-y-2 text-xs">
                    <p className="font-semibold text-[var(--eds-text-icon-orange)]">
                      {faltam} doente(s) por visitar ficam sem equipa até serem transferidos ou as rotas reotimizadas.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <EdsButton
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          setEquipaADesativar(null);
                          onToggleEquipaAtiva(eq.id, true);
                        }}
                      >
                        Pôr indisponível
                      </EdsButton>
                      <EdsButton variant="neutral" size="sm" onClick={() => setEquipaADesativar(null)}>
                        Cancelar
                      </EdsButton>
                    </div>
                  </div>
                )}
                {!eq.ativa && faltam > 0 && (
                  <p role="alert" className="mt-3 text-xs font-semibold text-[var(--eds-text-icon-red)]">
                    {faltam} doente(s) sem equipa hoje. Reotimize as rotas ou transfira-os no Mapa.
                  </p>
                )}

                <div className="mt-3 text-xs text-[var(--eds-text-icon-label)] space-y-1">
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{eq.profissionais.join(' · ')}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span>
                      Competências:{' '}
                      {eq.competencias
                        .map((c) =>
                          c === 'medico'
                            ? 'Médico'
                            : c === 'enfermeiro_especialista'
                              ? 'Enf. Esp.'
                              : 'Assist. Social'
                        )
                        .join(', ')}
                    </span>
                    <span className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                      {count} visita(s)
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Virtual Beds EDS Data Grid */}
      <section
        aria-label="Quadro de doentes internados ordenado por prioridade de risco"
        className="eds-card overflow-hidden"
      >
        <div className="p-5 border-b border-[var(--eds-border-subtle-divider)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="eds-h4 font-bold text-[var(--eds-text-icon-default)]">
              Internados UHD
            </h2>
            <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
              Ordenados por prioridade clínica e previsão de alta.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-subtle-divider)] rounded-[var(--eds-shape-small)] self-start">
            {(
              [
                { id: 'todos', label: `Todos (${episodiosAtivos.length})` },
                { id: 'alertas', label: 'Alertas / Desvios' },
                { id: 'alta', label: 'Alta Próxima' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFiltroRisco(tab.id)}
                className={`px-3 py-1.5 text-xs rounded-[var(--eds-shape-small)] transition-colors whitespace-nowrap cursor-pointer ${
                  filtroRisco === tab.id
                    ? 'bg-[var(--eds-background-fill-01)] text-[var(--eds-navigation-active)] font-semibold shadow-[var(--eds-level-01)]'
                    : 'text-[var(--eds-text-icon-label)] font-medium hover:text-[var(--eds-text-icon-default)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="eds-contentor-tabela overflow-x-auto">
          <table className="eds-table eds-table-empilhavel">
            <thead>
              <tr>
                <th>Doente / Diagnóstico</th>
                <th>Estado Clínico</th>
                <th>Sinais Vitais</th>
                <th>Equipa / Janela</th>
                <th className="!text-right">Internamento</th>
                <th className="!text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((ep) => {
                const regsEp = monitorizacoesPorEpisodio.get(ep.id) ?? [];
                const avalsEp = avaliacoesPorEpisodio.get(ep.id) ?? [];
                const transporteLabel =
                  ep.tipoTransporteAdmissao === 'outro'
                    ? ep.outroTipoTransporte || 'Outro transporte'
                    : ep.tipoTransporteAdmissao
                      ? LABELS_TIPO_TRANSPORTE_UHD[ep.tipoTransporteAdmissao]
                      : null;

                const reavaliacao = reavaliacaoPendente(ep, agora);
                const statusMeta: {
                  icon: typeof CheckCircle2;
                  severity: EdsSeverity;
                  label: string;
                } =
                  ep.estado === 'alerta_clinico' || ep.estado === 'alerta_su'
                    ? {
                        icon: AlertTriangle,
                        severity: 'high',
                        label: ep.estado === 'alerta_su' ? 'A caminho do hospital' : 'Alerta Clínico',
                      }
                    : ep.estado === 'reavaliacao_60m'
                      ? {
                          icon: Clock,
                          severity: reavaliacao?.atrasada ? 'high' : 'mid',
                          label: !reavaliacao?.prazo
                            ? 'Reavaliar (medição sem hora)'
                            : `${reavaliacao.atrasada ? 'Reavaliação em atraso: era' : 'Reavaliar até'} ${quandoLisboa(reavaliacao.prazo, agora)}`,
                        }
                      : ep.altaHoje
                        ? { icon: CheckCircle2, severity: 'info', label: 'Alta Prevista Hoje' }
                        : { icon: CheckCircle2, severity: 'success', label: 'Estável' };
                const StatusIcon = statusMeta.icon;

                return (
                  <tr key={ep.id}>
                    <td className="align-top">
                      <div className="font-bold text-[var(--eds-text-icon-default)] text-sm">
                        {ep.nome}
                      </div>
                      <div className="text-xs text-[var(--eds-text-icon-default)] mt-0.5">
                        {ep.diagnostico}
                      </div>
                      <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                        {ep.moradaInternamento.freguesia} ·{' '}
                        {ep.procedimentos.map((p) => LABELS_PROCEDIMENTO[p]).join(', ')}
                      </div>
                      {(transporteLabel || ep.dataTransferenciaPrevista) && (
                        <div className="text-[11px] text-[var(--eds-text-icon-label)] mt-1">
                          {transporteLabel && <span>Transporte: {transporteLabel}</span>}
                          {transporteLabel && ep.dataTransferenciaPrevista && <span> · </span>}
                          {ep.dataTransferenciaPrevista && (
                            <span className="font-mono-tabular">
                              Transf. {ep.dataTransferenciaPrevista}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="align-top">
                      <EdsBadge severity={statusMeta.severity}>
                        <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{statusMeta.label}</span>
                      </EdsBadge>
                      {ep.visitaNaoProgramadaPendente && (
                        <div className="text-xs text-[var(--eds-text-icon-orange)] font-semibold mt-1">
                          Visita Não Programada ({ep.ultimoNivelPrevencao ?? 'P2/P4'})
                        </div>
                      )}
                      {ep.atrasoAcumuladoMin > 0 && (
                        <div className="text-xs text-[var(--eds-text-icon-orange)] font-medium mt-1 font-mono-tabular">
                          Atraso cascata: +{ep.atrasoAcumuladoMin} min
                        </div>
                      )}
                      {ep.visitaConcluidaHoje && (
                        <div className="text-xs text-[var(--eds-text-icon-green)] font-semibold mt-1">
                          Visita concluída ({ep.checkOutAt})
                        </div>
                      )}
                    </td>
                    <td className="align-top font-mono-tabular text-xs">
                      <div className="font-semibold text-[var(--eds-text-icon-default)]">
                        PA {ep.sinaisVitaisAtuais.pas}/{ep.sinaisVitaisAtuais.pad} · FC{' '}
                        {ep.sinaisVitaisAtuais.fc}
                      </div>
                      <div className="text-[var(--eds-text-icon-label)] mt-0.5">
                        SpO2 {ep.sinaisVitaisAtuais.spo2}% · {ep.sinaisVitaisAtuais.temp.toFixed(1)}{' '}
                        °C
                      </div>
                    </td>
                    <td className="align-top text-xs">
                      <div className="font-semibold text-[var(--eds-text-icon-default)]">
                        {getEquipaNome(ep.equipaId)} (#{ep.ordemNaRota})
                      </div>
                      <div className="font-mono-tabular text-[var(--eds-text-icon-label)] mt-0.5">
                        {ep.prescricao.janelaInicio}–{ep.prescricao.janelaFim}
                      </div>
                    </td>
                    <td className="align-top text-right font-mono-tabular text-xs">
                      <div className="font-semibold text-[var(--eds-text-icon-default)]">
                        Dia {ep.diaInternamento}
                      </div>
                      <div className="text-[var(--eds-text-icon-label)] mt-0.5">
                        {textoPrevisaoAlta(ep)}
                      </div>
                    </td>
                    <td className="eds-celula-acoes align-top text-right">
                      <div className="eds-acoes" role="group" aria-label={`Ações — ${ep.nome}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setEpisodioModalId(ep.id);
                            setAbaModal('novo');
                          }}
                          className="eds-acao text-xs font-semibold text-[var(--eds-button-text-icon)]"
                        >
                          <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                          Monitorizar ({regsEp.length})
                        </button>
                        {avalsEp.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setEpisodioModalId(ep.id);
                              setAbaModal('avaliacao');
                            }}
                            className="eds-acao text-xs font-semibold text-[var(--eds-button-text-icon)]"
                          >
                            Avaliação UHD ({avalsEp.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onAbrirModoTerreno(ep.id)}
                          className="eds-acao text-xs font-medium text-[var(--eds-text-icon-default)]"
                        >
                          Abrir no Terreno
                        </button>
                        <button
                          type="button"
                          onClick={() => setAltaPedida({ episodioId: ep.id })}
                          aria-label={`Teve alta — ${ep.nome}`}
                          className="eds-acao text-xs font-semibold text-[var(--eds-button-text-icon)]"
                        >
                          Teve alta
                        </button>
                        {onAlterarPrescricaoServidor && (
                          <button
                            type="button"
                            onClick={() => onAlterarPrescricaoServidor(ep.id)}
                            className="eds-acao text-[11px] font-medium text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)]"
                          >
                            Ajustar prescrição (demonstração)
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {altasRecentes.length > 0 && (
        <section aria-labelledby="titulo-altas-recentes" className="eds-card p-5 space-y-3">
          <div>
            <h2 id="titulo-altas-recentes" className="eds-h4 font-bold text-[var(--eds-text-icon-default)]">
              Altas recentes
            </h2>
            <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
              Registadas hoje ou ontem. Anule apenas se o registo foi um engano.
            </p>
          </div>
          <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
            {altasRecentes.map((ep) => {
              const alta = ep.alta!;
              const emAnulacao = anulacao?.episodioId === ep.id ? anulacao : null;
              return (
                <li key={ep.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0 break-words">
                    <div className="text-sm font-bold text-[var(--eds-text-icon-default)]">{ep.nome}</div>
                    <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                      {LABELS_TIPO_FECHO[alta.tipoFecho]} ·{' '}
                      <span className="font-mono-tabular">{formatarDataAlta(alta.data)}</span> · Registada por{' '}
                      {alta.registadaPor}
                    </div>
                    {emAnulacao?.erro && (
                      <div role="alert" className="text-xs font-semibold text-[var(--eds-text-icon-red)] mt-1">
                        {emAnulacao.erro}
                      </div>
                    )}
                  </div>
                  {emAnulacao && !emAnulacao.erro ? (
                    <div role="group" aria-label={`Confirmar a anulação da alta de ${ep.nome}`} className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-[var(--eds-text-icon-default)]">
                        O doente volta aos internados.
                      </span>
                      <EdsButton
                        variant="neutral"
                        size="sm"
                        className="max-sm:!min-h-[44px]"
                        disabled={emAnulacao.aEnviar}
                        onClick={() => setAnulacao(null)}
                      >
                        Manter alta
                      </EdsButton>
                      <EdsButton
                        variant="danger"
                        size="sm"
                        className="max-sm:!min-h-[44px]"
                        disabled={emAnulacao.aEnviar}
                        onClick={() => void confirmarAnulacao(ep.id)}
                      >
                        {emAnulacao.aEnviar ? 'A anular…' : 'Confirmar anulação'}
                      </EdsButton>
                    </div>
                  ) : (
                    <EdsButton
                      variant="neutral"
                      size="sm"
                      className="self-start sm:self-auto shrink-0 max-sm:!min-h-[44px]"
                      disabled={anulacao?.aEnviar}
                      aria-label={`Anular alta — ${ep.nome}`}
                      onClick={() => setAnulacao({ episodioId: ep.id, aEnviar: false })}
                    >
                      Anular alta
                    </EdsButton>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {episodioAlta && altaPedida && (
        <RegistarAltaDialogo
          key={episodioAlta.id}
          episodio={episodioAlta}
          tipoInicial={altaPedida.tipo}
          onFechar={() => setAltaPedida(null)}
          onRegistar={registarAlta}
        />
      )}

      {/* EDS Modal Dialog: Monitorização de Visita & Avaliação UHD */}
      {episodioModal && (
        <div
          className="fixed inset-0 z-50 bg-[var(--eds-overlay-screen)] flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`Monitorização de visita — ${episodioModal.nome}`}
        >
          <div className="bg-[var(--eds-background-modal-window)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-large)] w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-[var(--eds-level-04)]">
            <div className="px-4 py-3.5 border-b border-[var(--eds-border-subtle-divider)] flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <EdsPatientBanner
                  compact
                  nome={episodioModal.nome}
                  processo={episodioModal.processo}
                  sexo={episodioModal.sexo}
                  idade={episodioModal.idade}
                  diagnostico={`${episodioModal.diagnostico} · ${episodioModal.moradaInternamento.freguesia}`}
                  metadata={[
                    {
                      label: 'Internamento',
                      value: `Dia ${episodioModal.diaInternamento}`,
                      mono: true,
                    },
                  ]}
                />
              </div>
              <button
                type="button"
                onClick={() => setEpisodioModalId(null)}
                aria-label="Fechar monitorização de visita"
                className="w-9 h-9 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 bg-[var(--eds-background-fill-02)] border-b border-[var(--eds-border-subtle-divider)] flex flex-wrap items-center justify-between gap-2">
              <EdsTabs
                ariaLabel="Secções do episódio UHD"
                activeId={abaModal}
                onChange={setAbaModal}
                className="border-b-0 min-w-0 max-w-full"
                tabs={[
                  { id: 'novo', label: 'Novo Registo' },
                  {
                    id: 'historico',
                    label: 'Monitorizações',
                    count: (monitorizacoesPorEpisodio.get(episodioModal.id) ?? []).length,
                  },
                  {
                    id: 'avaliacao',
                    label: 'Avaliação UHD',
                    count: (avaliacoesPorEpisodio.get(episodioModal.id) ?? []).length,
                  },
                  { id: 'sinais', label: 'Sinais vitais' },
                  { id: 'notas', label: 'Notas', count: episodioModal.notasEvolucao.length },
                ]}
              />

              <EdsButton
                variant="ghost"
                size="sm"
                disabled={modalTeveAlta}
                onClick={() => {
                  const targetId = episodioModal.id;
                  setEpisodioModalId(null);
                  onAbrirModoTerreno(targetId);
                }}
              >
                Abrir no Modo Terreno
              </EdsButton>
            </div>

            <div className="p-5 overflow-y-auto flex-1 bg-[var(--eds-background-fill-01)]">
              {modalTeveAlta && (
                <EdsSystemNotification severity="warning" className="mb-4">
                  <span className="text-xs">
                    Este doente já teve alta. O que escreveu não pode ser gravado aqui; copie o texto antes de
                    fechar.
                  </span>
                </EdsSystemNotification>
              )}
              {abaModal === 'novo' ? (
                <MonitorizacaoVisitaForm
                  key={episodioModal.id}
                  bloqueado={modalTeveAlta}
                  contexto="camas_virtuais"
                  episodio={episodioModal}
                  perfilAtivo={perfilAtivo}
                  equipaTurno={equipas.find((eq) => eq.id === episodioModal.equipaId)}
                  fatorTransito={fatorTransito}
                  onSubmeter={async (registo) => {
                    // Só passa ao histórico quando o servidor gravou; senão o rascunho fica no formulário.
                    const resultado = await onRegistarMonitorizacaoVisita(registo);
                    if (resultado !== 'falhou') setAbaModal('historico');
                    return resultado;
                  }}
                  onCancelar={() => setEpisodioModalId(null)}
                />
              ) : abaModal === 'historico' ? (
                <HistoricoMonitorizacaoList
                  registos={monitorizacoesPorEpisodio.get(episodioModal.id) ?? []}
                  onCriarNovo={() => setAbaModal('novo')}
                />
              ) : abaModal === 'avaliacao' ? (
                <HistoricoAvaliacoesList
                  registos={avaliacoesPorEpisodio.get(episodioModal.id) ?? []}
                />
              ) : abaModal === 'sinais' ? (
                <HistoricoSinaisVitais
                  key={episodioModal.id}
                  episodioId={episodioModal.id}
                  versaoSinais={JSON.stringify(episodioModal.sinaisVitaisAtuais)}
                  onSessaoExpirada={onSessaoExpirada}
                  sessaoExpirada={sessaoExpirada}
                />
              ) : (
                <ListaNotas notas={episodioModal.notasEvolucao} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
