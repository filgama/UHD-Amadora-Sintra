import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  PhoneCall,
  RefreshCw,
  Users,
} from 'lucide-react';
import { quandoLisboa } from '../../shared/datas';
import { ordemClinica, reavaliacaoPendente, segurancaEquipaPorConfirmar } from '../engine/situacaoClinica';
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
import { FichaDoenteView, type AbaFicha } from './FichaDoenteView';
import type { EnviarFicha } from './ficha/FormFicha';
import { AvisoAlergias } from './ficha/SeccoesFicha';
import type { PedidoTransporte, Tarefa } from '../../shared/ficha';
import { dataPt, semPlanoSePiorar, textoPrevisaoAlta } from '../dominio/fichaUi';
import { naRota, semVisitaHoje } from '../engine/rota';
import { RegistarAltaDialogo } from './RegistarAltaDialogo';
import {
  EdsBadge,
  EdsButton,
  EdsSystemNotification,
  type EdsSeverity,
} from './eds/EdsPrimitives';
import { contar } from '../../shared/texto';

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
  tarefas: Tarefa[];
  transportes: PedidoTransporte[];
  telefoneCoordenacao: string;
  onEnviarFicha: EnviarFicha;
  onEscreverNota: (ep: EpisodioUHD, texto: string) => Promise<string | null>;
}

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
  tarefas,
  transportes,
  telefoneCoordenacao,
  onEnviarFicha,
  onEscreverNota,
}: CamasCapacidadeViewProps) {
  const [filtroRisco, setFiltroRisco] = useState<'todos' | 'alertas' | 'alta' | 'sem_plano'>('todos');
  const [episodioModalId, setEpisodioModalId] = useState<string | null>(null);
  const [abaModal, setAbaModal] = useState<AbaFicha>('ficha');
  const [altaPedida, setAltaPedida] = useState<{ episodioId: string; tipo?: TipoFecho } | null>(null);
  const [anulacao, setAnulacao] = useState<{ episodioId: string; aEnviar: boolean; erro?: string } | null>(null);

  const [equipaADesativar, setEquipaADesativar] = useState<string | null>(null);

  const agora = useAgora();

  const episodiosAtivos = useMemo(
    () =>
      episodios
        .filter((e) => e.estado !== 'alta_concluida')
        .sort(ordemClinica),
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
    if (filtroRisco === 'sem_plano') return episodiosAtivos.filter(semPlanoSePiorar);
    return episodiosAtivos;
  }, [episodiosAtivos, filtroRisco, agora]);

  const conflitosAbertos = conflitos.filter((c) => !c.resolvido);
  const loneWorkerAlertas = episodiosAtivos.filter((e) => segurancaEquipaPorConfirmar(e, agora));
  const reavaliacoesAtrasadas = episodiosAtivos.filter((e) => reavaliacaoPendente(e, agora)?.atrasada);
  const alertasSU = episodiosAtivos.filter((e) => e.estado === 'alerta_su');
  const pedidosPendentes = pedidosNaoProgramados.filter((p) => p.estado === 'pendente');
  const equipasAtivas = equipas.filter((e) => e.ativa);
  const semEquipa = equipas.filter((e) => !e.ativa).reduce((n, e) => n + porVisitar(episodios, e.id).length, 0);

  // Procura em todos os episódios: se um colega registar a alta, a janela fica aberta e o rascunho não se perde.
  const episodioModal = useMemo(
    () => (episodioModalId ? episodios.find((e) => e.id === episodioModalId) ?? null : null),
    [episodioModalId, episodios]
  );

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

  const abrirFicha = (id: string) => {
    setAbaModal('ficha');
    setEpisodioModalId(id);
  };

  const [procurar, setProcurar] = useState('');
  const comAlta = useMemo(() => {
    const q = procurar.trim().toLowerCase();
    if (q.length < 2) return [];
    return episodios
      .filter((e) => e.estado === 'alta_concluida' && (e.nome.toLowerCase().includes(q) || e.processo.toLowerCase().includes(q)))
      .slice(0, 20);
  }, [episodios, procurar]);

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
                title={`Alerta ${ped.nivelPrevencao} · Sugestão de visita não programada (${
                  isMedico ? 'avaliação médica' : 'avaliação de enfermagem'
                })`}
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <EdsButton
                      variant="neutral"
                      size="sm"
                      onClick={() => onResolverPedidoNaoProgramado(ped.id)}
                    >
                      Marcar resolvido
                    </EdsButton>
                    <EdsButton
                      variant={isMedico ? 'danger' : 'primary'}
                      size="sm"
                      onClick={() => onAgendarVisitaNaoProgramada(ped.id)}
                    >
                      Juntar visita à rota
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
                <div className="flex flex-wrap gap-2">
                  <EdsButton variant="neutral" size="sm" className="" onClick={() => void onEnviarFicha('registarVoltaCasa', { episodioId: ep.id })}>
                    Voltou a casa
                  </EdsButton>
                  <EdsButton
                    variant="danger"
                    size="sm"
                    className=""
                    onClick={() => setAltaPedida({ episodioId: ep.id, tipo: 'transferencia_hospitalar' })}
                  >
                    Transferido para o hospital
                  </EdsButton>
                </div>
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
                <EdsButton variant="neutral" size="sm" className="" onClick={() => onAbrirModoTerreno(ep.id)}>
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
                title="Confirmar que a equipa está bem"
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`tel:${eq?.telefoneDireto?.replace(/\s+/g, '') ?? ''}`}
                      className="eds-btn eds-btn-neutral eds-btn-sm"
                    >
                      <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                      Ligar à equipa
                    </a>
                    <EdsButton
                      variant="primary"
                      size="sm"
                      onClick={() => onResolverLoneWorker(ep.id)}
                    >
                      A equipa está bem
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
                title={`Divergência de prescrição · ${conf.nomeDoente}`}
              >
                <span className="text-xs">
                  A prescrição foi alterada enquanto a equipa estava no domicílio. Valide qual a
                  conduta a manter:
                </span>
              </EdsSystemNotification>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="eds-card-filled p-3">
                  <div className="font-semibold text-[var(--eds-text-icon-default)]">
                    Registo da equipa no terreno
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
                    Prescrição atualizada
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
              <span className="font-semibold text-[var(--eds-text-icon-default)]">
                {episodiosAtivos.length} de {capacidadeMaximaCamas} camas ocupadas
              </span>{' '}
              · os mais urgentes primeiro
            </p>
            {semEquipa > 0 && (
              <a href="#equipas-do-turno" className="text-xs font-semibold underline text-[var(--eds-text-icon-red)]">
                {contar(semEquipa, 'doente', 'doentes')} sem equipa hoje: ver equipas
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-subtle-divider)] rounded-[var(--eds-shape-small)] self-start">
            {(
              [
                { id: 'todos', label: `Todos (${episodiosAtivos.length})` },
                { id: 'alertas', label: 'Com alerta' },
                { id: 'alta', label: 'Alta próxima' },
                { id: 'sem_plano', label: `Sem plano se piorar (${episodiosAtivos.filter(semPlanoSePiorar).length})` },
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
                <th>Doente</th>
                <th>Estado</th>
                <th>Sinais vitais</th>
                <th>Equipa e hora</th>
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
                        label: ep.estado === 'alerta_su' ? 'A caminho do hospital' : 'Alerta clínico',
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
                        ? { icon: CheckCircle2, severity: 'info', label: 'Alta prevista hoje' }
                        : { icon: CheckCircle2, severity: 'success', label: 'Estável' };
                const StatusIcon = statusMeta.icon;

                return (
                  <tr key={ep.id}>
                    <td className="align-top">
                      <button
                        type="button"
                        onClick={() => abrirFicha(ep.id)}
                        className="max-sm:min-h-[44px] font-bold text-[var(--eds-text-icon-default)] text-sm text-left underline decoration-[var(--eds-border-default)] underline-offset-4 cursor-pointer"
                      >
                        {ep.nome}
                      </button>
                      <div className="text-xs text-[var(--eds-text-icon-default)] mt-0.5">
                        {ep.diagnostico}
                      </div>
                      <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                        {ep.moradaInternamento.freguesia} ·{' '}
                        {ep.procedimentos.map((p) => LABELS_PROCEDIMENTO[p]).join(', ')}
                      </div>
                      <div className="mt-1">
                        <AvisoAlergias episodio={ep} />
                      </div>
                      {semVisitaHoje(ep) && (
                        <div className="text-xs font-semibold text-[var(--eds-text-icon-orange)] mt-1">
                          Sem visita hoje: {ep.decisaoHoje!.motivo} ({ep.decisaoHoje!.autorNome})
                        </div>
                      )}
                      {(transporteLabel || ep.dataTransferenciaPrevista) && (
                        <div className="text-xs text-[var(--eds-text-icon-label)] mt-1">
                          {transporteLabel && <span>Transporte: {transporteLabel}</span>}
                          {transporteLabel && ep.dataTransferenciaPrevista && <span> · </span>}
                          {ep.dataTransferenciaPrevista && (
                            <span className="font-mono-tabular">
                              Transferência a {dataPt(ep.dataTransferenciaPrevista)}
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
                          Visita não programada ({ep.ultimoNivelPrevencao ?? 'P2/P4'})
                        </div>
                      )}
                      {ep.atrasoAcumuladoMin > 0 && (
                        <div className="text-xs text-[var(--eds-text-icon-orange)] font-medium mt-1 font-mono-tabular">
                          Atraso: +{ep.atrasoAcumuladoMin} min
                        </div>
                      )}
                      {ep.visitaConcluidaHoje && (
                        <div className="text-xs text-[var(--eds-text-icon-green)] font-semibold mt-1">
                          Visita concluída ({ep.checkOutAt})
                        </div>
                      )}
                    </td>
                    <td className="align-top font-mono-tabular text-xs">
                      <div className="font-semibold text-[var(--eds-text-icon-default)] whitespace-nowrap">
                        PA {ep.sinaisVitaisAtuais.pas}/{ep.sinaisVitaisAtuais.pad} · FC{' '}
                        {ep.sinaisVitaisAtuais.fc}
                      </div>
                      <div className="text-[var(--eds-text-icon-label)] mt-0.5 whitespace-nowrap">
                        SpO2 {ep.sinaisVitaisAtuais.spo2}% · {ep.sinaisVitaisAtuais.temp.toFixed(1).replace('.', ',')} °C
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
                          onClick={() => abrirFicha(ep.id)}
                          aria-label={`Ver ficha — ${ep.nome}`}
                          className="eds-acao text-xs font-semibold text-[var(--eds-button-text-icon)]"
                        >
                          Ver ficha
                        </button>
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
                        <details className="eds-mais-acoes">
                          <summary
                            className="eds-acao text-xs font-medium text-[var(--eds-text-icon-default)]"
                            aria-label={`Mais ações — ${ep.nome}`}
                          >
                            Mais ações
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </summary>
                          <div>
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
                            className="eds-acao text-xs font-medium text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)]"
                          >
                            Ajustar prescrição (demonstração)
                          </button>
                        )}
                          </div>
                        </details>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Daily Capacity Manager */}
      <section
        id="equipas-do-turno"
        aria-label="Gestor de capacidade diária e equipas"
        className="eds-card p-5 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="eds-h4 font-bold text-[var(--eds-text-icon-default)]">
              Equipas do turno
            </h2>
            <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
              {equipasAtivas.length} de {equipas.length} equipas ativas
            </p>
          </div>
          <EdsButton variant="neutral" size="sm" onClick={onReotimizarEquipasAtivas}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Recalcular rotas
          </EdsButton>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {equipas.map((eq) => {
            const count = episodiosAtivos.filter((e) => e.equipaId === eq.id && naRota(e)).length;
            const faltam = porVisitar(episodios, eq.id).length;
            return (
              <div
                key={eq.id}
                className={`p-4 border rounded-[var(--eds-shape-medium)] transition-colors ${
                  eq.ativa
                    ? 'bg-[var(--eds-background-fill-01)] border-[var(--eds-border-container-default)]'
                    : 'bg-[var(--eds-background-fill-03)] border-[var(--eds-border-subtle-divider)]'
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
                      Sem equipa: {contar(faltam, 'doente', 'doentes')} por visitar, até recalcular as rotas ou mudar a equipa no Mapa.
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
                    {contar(faltam, 'doente', 'doentes')} sem equipa hoje. Recalcule as rotas ou mude a equipa no Mapa.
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
                      {contar(count, 'visita', 'visitas')}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="titulo-com-alta" className="eds-card p-5 space-y-3">
        <h2 id="titulo-com-alta" className="eds-h4 font-bold text-[var(--eds-text-icon-default)]">
          Doentes que já tiveram alta
        </h2>
        <label className="block text-xs font-semibold space-y-1 max-w-md">
          Nome ou número do processo
          <input
            type="search"
            className="eds-input w-full min-h-[44px] px-3 text-sm font-normal"
            value={procurar}
            onChange={(e) => setProcurar(e.target.value)}
          />
        </label>
        {procurar.trim().length >= 2 && comAlta.length === 0 && <p className="text-sm">Nenhum doente encontrado.</p>}
        <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
          {comAlta.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => abrirFicha(e.id)} className="w-full min-h-[44px] py-2 text-left text-sm cursor-pointer">
                <span className="font-semibold underline underline-offset-4">{e.nome}</span>
                <span className="block text-xs text-[var(--eds-text-icon-label)]">
                  {e.processo} · {e.diagnostico}
                  {e.alta && ` · alta a ${dataPt(e.alta.data)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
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
                        className=""
                        disabled={emAnulacao.aEnviar}
                        onClick={() => setAnulacao(null)}
                      >
                        Manter alta
                      </EdsButton>
                      <EdsButton
                        variant="danger"
                        size="sm"
                        className=""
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
                      className="self-start sm:self-auto shrink-0"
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

      {episodioModal && (
        <FichaDoenteView
          key={episodioModal.id}
          episodio={episodioModal}
          perfil={perfilAtivo}
          equipa={equipas.find((eq) => eq.id === episodioModal.equipaId)}
          fatorTransito={fatorTransito}
          monitorizacoes={monitorizacoesPorEpisodio.get(episodioModal.id) ?? []}
          avaliacoes={avaliacoesPorEpisodio.get(episodioModal.id) ?? []}
          tarefas={tarefas}
          transportes={transportes}
          telefone={telefoneCoordenacao}
          abaInicial={abaModal}
          sessaoExpirada={sessaoExpirada}
          onSessaoExpirada={onSessaoExpirada}
          enviar={onEnviarFicha}
          onEscreverNota={(texto) => onEscreverNota(episodioModal, texto)}
          onRegistarMonitorizacao={onRegistarMonitorizacaoVisita}
          onAbrirTerreno={() => {
            setEpisodioModalId(null);
            onAbrirModoTerreno(episodioModal.id);
          }}
          onDarAlta={() => {
            setEpisodioModalId(null);
            setAltaPedida({ episodioId: episodioModal.id });
          }}
          onFechar={() => setEpisodioModalId(null)}
        />
      )}
    </div>
  );
}
