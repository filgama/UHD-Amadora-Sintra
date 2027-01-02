import { useEffect, useMemo, useState } from 'react';
import { PhoneCall, RefreshCw, Users } from 'lucide-react';
import type {
  ConflitoSync,
  EpisodioUHD,
  EquipaTurno,
  EventoClinicoLog,
  PedidoVisitaNaoProgramada,
  PerfilUtilizador,
  RegistoAvaliacaoUHD,
  RegistoMonitorizacaoVisita,
  ResultadoEnvio,
} from '../types/uhd';
import { LABELS_TIPO_FECHO, type TipoFecho } from '../../shared/alta';
import { altasAnulaveis, formatarDataAlta } from '../dominio/altaUi';
import type { EntradaRegistarAlta } from '../dominio/comandos/alta';
import type { EntradaPrescricao } from '../dominio/comandos/gestao';
import { equipaPorContactar, ordenarInternados, precisaAtencao, textoPrevisaoAlta } from '../dominio/internados';
import { quandoMedido } from '../dominio/vitaisUi';
import { LABELS_PROCEDIMENTO } from '../engine/clinicalOps';
import { EstadoClinico, FichaDoente } from './FichaDoente';
import { RegistarAltaDialogo } from './RegistarAltaDialogo';
import { EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

interface CamasCapacidadeViewProps {
  perfilAtivo: PerfilUtilizador;
  fatorTransito: number;
  episodios: EpisodioUHD[];
  equipas: EquipaTurno[];
  conflitos: ConflitoSync[];
  monitorizacoes: RegistoMonitorizacaoVisita[];
  eventosLog: EventoClinicoLog[];
  avaliacoesUHD: RegistoAvaliacaoUHD[];
  pedidosNaoProgramados: PedidoVisitaNaoProgramada[];
  capacidadeMaximaCamas: number;
  onToggleEquipaAtiva: (equipaId: string, ativa: boolean) => void;
  /** Registos à espera do servidor. */
  emCurso: ReadonlySet<string>;
  onReotimizarEquipasAtivas: () => void;
  onResolverLoneWorker: (episodioId: string) => void;
  /** `null` se o servidor aceitou; senão o motivo da recusa. */
  onRegistarAlta: (entrada: EntradaRegistarAlta, idComando: string) => Promise<string | null>;
  onAnularAlta: (episodioId: string) => Promise<string | null>;
  onSessaoExpirada: () => void;
  sessaoExpirada: boolean;
  onAdicionarNota: (entrada: { episodioId: string; texto: string }, idComando: string) => Promise<string | null>;
  onAlterarPrevisaoAlta: (entrada: { episodioId: string; data: string }, idComando: string) => Promise<string | null>;
  onAlterarPrescricao: (entrada: EntradaPrescricao, idComando: string) => Promise<string | null>;
  onResolverConflito: (
    conflitoId: string,
    decisao: 'manter_servidor_anexar_registo' | 'validar_administracao_terreno'
  ) => void;
  onRegistarMonitorizacaoVisita: (registo: RegistoMonitorizacaoVisita) => Promise<ResultadoEnvio>;
  onAgendarVisitaNaoProgramada: (pedidoId: string) => void;
  onResolverPedidoNaoProgramado: (pedidoId: string) => void;
  onAbrirModoTerreno: (episodioId: string) => void;
}

export function CamasCapacidadeView({
  perfilAtivo,
  fatorTransito,
  episodios,
  equipas,
  conflitos,
  monitorizacoes,
  eventosLog,
  avaliacoesUHD,
  pedidosNaoProgramados,
  capacidadeMaximaCamas,
  onToggleEquipaAtiva,
  emCurso,
  onReotimizarEquipasAtivas,
  onResolverLoneWorker,
  onRegistarAlta,
  onAnularAlta,
  onSessaoExpirada,
  sessaoExpirada,
  onAdicionarNota,
  onAlterarPrevisaoAlta,
  onAlterarPrescricao,
  onResolverConflito,
  onRegistarMonitorizacaoVisita,
  onAgendarVisitaNaoProgramada,
  onResolverPedidoNaoProgramado,
  onAbrirModoTerreno,
}: CamasCapacidadeViewProps) {
  const [filtroRisco, setFiltroRisco] = useState<'todos' | 'alertas' | 'alta'>('todos');
  const [fichaId, setFichaId] = useState<string | null>(null);
  /** Equipa com visitas à espera de confirmação para ficar indisponível. */
  const [equipaAConfirmar, setEquipaAConfirmar] = useState<string | null>(null);
  const [altaPedida, setAltaPedida] = useState<{ episodioId: string; tipo?: TipoFecho } | null>(null);
  const [anulacao, setAnulacao] = useState<{ episodioId: string; aEnviar: boolean; erro?: string } | null>(null);

  // A ordem e os atrasos dependem da hora: contam-se de novo a cada atualização do ecrã.
  const agora = new Date();
  const episodiosAtivos = ordenarInternados(episodios, agora);
  const comAtencao = episodiosAtivos.filter((e) => precisaAtencao(e, agora));
  const altaProxima = episodiosAtivos.filter((e) => e.previsaoAltaDias <= 1);
  const filtrados = filtroRisco === 'alertas' ? comAtencao : filtroRisco === 'alta' ? altaProxima : episodiosAtivos;

  const conflitosAbertos = conflitos.filter((c) => !c.resolvido);
  const loneWorkerAlertas = episodiosAtivos.filter((e) => equipaPorContactar(e, agora));
  const alertasSU = episodiosAtivos.filter((e) => e.estado === 'alerta_su');
  const pedidosPendentes = pedidosNaoProgramados.filter((p) => p.estado === 'pendente');
  const equipasAtivas = equipas.filter((e) => e.ativa);

  // Procura em todos os episódios: se um colega registar a alta, a ficha fica aberta e o rascunho não se perde.
  const episodioFicha = fichaId ? episodios.find((e) => e.id === fichaId) ?? null : null;

  // A janela de alta usa todos os episódios: se outro profissional der a alta, o texto escrito não se perde.
  const episodioAlta = altaPedida ? episodios.find((e) => e.id === altaPedida.episodioId) ?? null : null;
  const altasRecentes = altasAnulaveis(episodios, agora);

  /** A alta registada pelo próprio utilizador fecha a ficha do doente. */
  const registarAlta = async (entrada: EntradaRegistarAlta, idComando: string) => {
    const recusa = await onRegistarAlta(entrada, idComando);
    if (recusa === null) setFichaId((id) => (id === entrada.episodioId ? null : id));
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
        conflitosAbertos.length > 0) && (
        <div className="space-y-3">
          {pedidosPendentes.map((ped) => {
            const isMedico = ped.nivelPrevencao === 'P4';
            return (
              <EdsSystemNotification
                key={ped.id}
                severity={isMedico ? 'error' : 'warning'}
                title={`${ped.nivelPrevencao} · Visita não programada sugerida (${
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
                      Adicionar à rota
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
                      className="eds-btn eds-btn-neutral !min-h-8 !px-3 !py-1 !text-xs"
                    >
                      <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
                      Ligar à equipa
                    </a>
                    <EdsButton
                      variant="primary"
                      size="sm"
                      onClick={() => onResolverLoneWorker(ep.id)}
                    >
                      Equipa contactada, está bem
                    </EdsButton>
                  </div>
                }
              >
                <span className="text-xs">
                  {eq?.nome ?? ep.equipaId} em domicílio de <strong>{ep.nome}</strong> há mais do
                  dobro do tempo previsto ({ep.tempoPrevistoMin} min) · Tel:{' '}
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
                title={`Prescrição alterada durante a visita · ${conf.nomeDoente}`}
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
                  Validar o que foi administrado
                </EdsButton>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lista de doentes */}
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
              <span className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                {episodiosAtivos.length} de {capacidadeMaximaCamas}
              </span>{' '}
              camas ocupadas · primeiro os doentes que precisam de atenção
            </p>
          </div>

          <div role="group" aria-label="Filtrar doentes" className="flex flex-wrap items-center gap-1 p-1 bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-subtle-divider)] rounded-[var(--eds-shape-small)] self-start">
            {(
              [
                { id: 'todos', label: `Todos (${episodiosAtivos.length})` },
                { id: 'alertas', label: `A precisar de atenção (${comAtencao.length})` },
                { id: 'alta', label: `Alta até amanhã (${altaProxima.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFiltroRisco(tab.id)}
                aria-pressed={filtroRisco === tab.id}
                className={`min-h-8 max-sm:min-h-[44px] px-3 py-1.5 text-xs rounded-[var(--eds-shape-small)] transition-colors whitespace-nowrap cursor-pointer ${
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
                <th>Estado clínico</th>
                <th>Sinais vitais</th>
                <th>Equipa / Janela</th>
                <th className="!text-right">Internamento</th>
                <th className="!text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.length === 0 && (
                <tr>
                  <td colSpan={6} className="!py-8 text-center text-sm text-[var(--eds-text-icon-label)]">
                    {filtroRisco === 'todos' ? 'Não há doentes internados.' : 'Nenhum doente neste filtro.'}
                  </td>
                </tr>
              )}
              {filtrados.map((ep) => {
                return (
                  <tr key={ep.id}>
                    <td className="align-top">
                      <button
                        type="button"
                        onClick={() => setFichaId(ep.id)}
                        className="min-h-6 max-sm:min-h-[44px] text-left font-bold text-sm text-[var(--eds-button-text-icon)] hover:underline cursor-pointer"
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
                    </td>
                    <td className="align-top">
                      <EstadoClinico episodio={ep} agora={agora} />
                      {ep.visitaNaoProgramadaPendente && (
                        <div className="text-xs text-[var(--eds-text-icon-orange)] font-semibold mt-1">
                          Visita não programada ({ep.ultimoNivelPrevencao ?? 'P2/P4'})
                        </div>
                      )}
                      {ep.atrasoAcumuladoMin > 0 && (
                        <div className="text-xs text-[var(--eds-text-icon-orange)] font-medium mt-1 font-mono-tabular">
                          Atraso de {ep.atrasoAcumuladoMin} min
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
                      <div className="text-[var(--eds-text-icon-label)] mt-0.5">{quandoMedido(ep.sinaisVitaisAtuais, agora)}</div>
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
                      <div
                        className={`mt-0.5 ${
                          ep.previsaoAltaDias < 0
                            ? 'font-semibold text-[var(--eds-text-icon-orange)]'
                            : 'text-[var(--eds-text-icon-label)]'
                        }`}
                      >
                        {textoPrevisaoAlta(ep.previsaoAltaDias)}
                      </div>
                    </td>
                    <td className="eds-celula-acoes align-top text-right">
                      <div className="eds-acoes" role="group" aria-label={`Ações — ${ep.nome}`}>
                        <button
                          type="button"
                          onClick={() => setFichaId(ep.id)}
                          aria-label={`Abrir ficha — ${ep.nome}`}
                          className="eds-acao min-h-7 text-xs font-semibold text-[var(--eds-button-text-icon)]"
                        >
                          Abrir ficha
                        </button>
                        <button
                          type="button"
                          onClick={() => setAltaPedida({ episodioId: ep.id })}
                          aria-label={`Teve alta — ${ep.nome}`}
                          className="eds-acao min-h-7 text-xs font-semibold text-[var(--eds-button-text-icon)]"
                        >
                          Teve alta
                        </button>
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

      {/* Equipas do turno */}
      <section
        aria-label="Gestor de capacidade diária e equipas"
        className="eds-card p-5 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="eds-h4 font-bold text-[var(--eds-text-icon-default)]">
              Equipas do turno
            </h2>
            <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
              {equipasAtivas.length} de {equipas.length} equipas disponíveis
            </p>
          </div>
          <EdsButton variant="neutral" size="sm" className="max-sm:!min-h-[44px]" disabled={emCurso.has('rotas')} onClick={onReotimizarEquipasAtivas}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Reorganizar rotas
          </EdsButton>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {equipas.map((eq) => {
            const daEquipa = episodiosAtivos.filter((e) => e.equipaId === eq.id);
            const porVisitar = daEquipa.filter((e) => !e.visitaConcluidaHoje).length;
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
                    disabled={emCurso.has(eq.id)}
                    onClick={() => (eq.ativa && porVisitar > 0 ? setEquipaAConfirmar(eq.id) : onToggleEquipaAtiva(eq.id, !eq.ativa))}
                    aria-pressed={eq.ativa}
                    aria-label={`${eq.nome} disponível`}
                    className={`min-h-8 max-sm:min-h-[44px] px-2.5 py-1 text-xs font-semibold rounded-[var(--eds-shape-small)] border whitespace-nowrap transition-colors cursor-pointer ${
                      eq.ativa
                        ? 'bg-[var(--eds-status-success-surface)] border-[var(--eds-status-success-border)] text-[var(--eds-text-icon-green)]'
                        : 'bg-[var(--eds-background-fill-01)] border-[var(--eds-border-default)] text-[var(--eds-text-icon-label)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                    }`}
                  >
                    {eq.ativa ? 'Disponível' : 'Indisponível'}
                  </button>
                </div>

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
                      {porVisitar} por visitar de {daEquipa.length}
                    </span>
                  </div>
                </div>

                {equipaAConfirmar === eq.id && eq.ativa && (
                  <div role="alert" className="mt-3 pt-3 border-t border-[var(--eds-border-subtle-divider)] space-y-2">
                    <p className="text-xs text-[var(--eds-text-icon-default)]">
                      Esta equipa ainda tem {porVisitar} {porVisitar === 1 ? 'doente' : 'doentes'} por visitar. Depois
                      de a retirar, passe-os para outra equipa em Mapa &amp; Rotas.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <EdsButton variant="neutral" size="sm" className="max-sm:!min-h-[44px]" onClick={() => setEquipaAConfirmar(null)}>
                        Manter disponível
                      </EdsButton>
                      <EdsButton
                        variant="danger"
                        size="sm"
                        className="max-sm:!min-h-[44px]"
                        onClick={() => {
                          setEquipaAConfirmar(null);
                          onToggleEquipaAtiva(eq.id, false);
                        }}
                      >
                        Pôr indisponível
                      </EdsButton>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {episodioFicha && (
        <FichaDoente
          key={`ficha-${episodioFicha.id}`}
          episodio={episodioFicha}
          equipa={equipas.find((eq) => eq.id === episodioFicha.equipaId)}
          perfilAtivo={perfilAtivo}
          fatorTransito={fatorTransito}
          monitorizacoes={monitorizacoesPorEpisodio.get(episodioFicha.id) ?? []}
          avaliacoes={avaliacoesPorEpisodio.get(episodioFicha.id) ?? []}
          eventosLog={eventosLog}
          onFechar={() => setFichaId(null)}
          onTeveAlta={() => setAltaPedida({ episodioId: episodioFicha.id })}
          onAbrirModoTerreno={() => onAbrirModoTerreno(episodioFicha.id)}
          onAdicionarNota={onAdicionarNota}
          onAlterarPrevisaoAlta={onAlterarPrevisaoAlta}
          onAlterarPrescricao={onAlterarPrescricao}
          onRegistarMonitorizacaoVisita={onRegistarMonitorizacaoVisita}
          onSessaoExpirada={onSessaoExpirada}
          sessaoExpirada={sessaoExpirada}
        />
      )}

      {episodioAlta && altaPedida && (
        <RegistarAltaDialogo
          key={`alta-${episodioAlta.id}`}
          episodio={episodioAlta}
          tipoInicial={altaPedida.tipo}
          onFechar={() => setAltaPedida(null)}
          onRegistar={registarAlta}
        />
      )}
    </div>
  );
}
