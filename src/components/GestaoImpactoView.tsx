import { useMemo } from 'react';
import type {
  CandidatoSU,
  EpisodioUHD,
  MotivoRecusa,
  NivelPrevencaoHFF,
  PedidoVisitaNaoProgramada,
  PoliticaElegibilidade,
  RegistoMonitorizacaoVisita,
  RegistoRecusa,
} from '../types/uhd';
import { calcularMetricasGestao } from '../engine/clinicalOps';
import {
  LABELS_CURTOS_MOTIVO_HFF,
  LABELS_MOTIVO_INCUMPRIMENTO_HFF,
  normalizarMotivoRecusaLegado,
  ORDEM_MOTIVOS_INCUMPRIMENTO_HFF,
} from '../engine/uhdAssessment';
import {
  calcularMetricasMonitorizacao,
  LABELS_ESCALAO_DESLOCACAO,
  LABELS_NIVEL_PREVENCAO,
  ORDEM_ESCALOES_DESLOCACAO,
} from '../engine/visitMonitoring';
import { EdsBadge } from './eds/EdsPrimitives';
import { contar, numeroPt } from '../../shared/texto';

interface GestaoImpactoViewProps {
  episodios: EpisodioUHD[];
  candidatos: CandidatoSU[];
  recusas: RegistoRecusa[];
  monitorizacoes: RegistoMonitorizacaoVisita[];
  pedidosNaoProgramados: PedidoVisitaNaoProgramada[];
  kmPoupadosHoje: number;
  politicaAtiva: PoliticaElegibilidade;
}

export function GestaoImpactoView({
  episodios,
  candidatos,
  recusas,
  monitorizacoes,
  pedidosNaoProgramados,
  kmPoupadosHoje,
}: GestaoImpactoViewProps) {
  const kpis = useMemo(
    () => calcularMetricasGestao(episodios, candidatos, recusas, kmPoupadosHoje),
    [episodios, candidatos, recusas, kmPoupadosHoje]
  );

  const kpisMon = useMemo(
    () => calcularMetricasMonitorizacao(monitorizacoes, pedidosNaoProgramados),
    [monitorizacoes, pedidosNaoProgramados]
  );

  const motivosOrdenados = useMemo(() => {
    const entries = ORDEM_MOTIVOS_INCUMPRIMENTO_HFF.map(
      (motivo): [MotivoRecusa, number] => [motivo, kpis.motivosContagem[motivo] ?? 0]
    ).sort((a, b) => b[1] - a[1]);
    const maxVal = Math.max(1, ...entries.map(([, v]) => v));
    return entries.map(([motivo, total]) => ({
      motivo,
      labelCurto: LABELS_CURTOS_MOTIVO_HFF[motivo],
      labelCompleto: LABELS_MOTIVO_INCUMPRIMENTO_HFF[motivo],
      total,
      pctLargura: Math.round((total / maxVal) * 100),
    }));
  }, [kpis.motivosContagem]);

  const maxPrevencao = Math.max(
    1,
    kpisMon.contagemPrevencao.P1,
    kpisMon.contagemPrevencao.P2,
    kpisMon.contagemPrevencao.P3,
    kpisMon.contagemPrevencao.P4
  );

  const maxDeslocacao = Math.max(
    1,
    ...ORDEM_ESCALOES_DESLOCACAO.map((e) => kpisMon.distribuicaoDeslocacao[e])
  );

  return (
    <div className="space-y-5">
      <div className="eds-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">
            Resultados da UHD
          </h2>
          <p className="text-xs text-[var(--eds-text-icon-label)] mt-1">
            Só o que está registado na aplicação. Os totais por mês estão em Métricas · ULS Amadora/Sintra
          </p>
        </div>
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-2 max-sm:gap-3 lg:grid-cols-3 gap-4">
        <div className="eds-card p-5">
          <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
            Dias em casa dos doentes atuais
          </div>
          <div className="text-3xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-2">
            {kpis.diasEmCasa}
          </div>
          <div className="text-xs text-[var(--eds-text-icon-green)] font-semibold mt-1.5">
            {kpis.camasVirtuaisOcupadas} camas ativas hoje
          </div>
        </div>

        <div className="eds-card p-5">
          <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
            Doentes da urgência admitidos
          </div>
          <div className="text-3xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-2">
            {kpis.taxaConversaoPct === null ? 'Sem dados' : `${kpis.taxaConversaoPct}%`}
          </div>
          <div className="text-xs text-[var(--eds-text-icon-label)] mt-1.5">
            {recusas.length} não admissões registadas
          </div>
        </div>

        <div className="eds-card p-5">
          <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
            Quilómetros poupados hoje
          </div>
          <div className="text-3xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-2">
            {numeroPt(kpis.kmPoupadosHoje)} km
          </div>
          <div className="text-xs text-[var(--eds-text-icon-label)] mt-1.5">
            Estimativa das rotas otimizadas hoje
          </div>
        </div>

      </div>

      {/* Monitorização de Visitas & Níveis de Prevenção */}
      <section
        aria-label="Indicadores de monitorização de visitas e prevenção P1 a P4"
        className="space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <h3 className="eds-h4 font-bold text-[var(--eds-text-icon-default)]">
            Visitas e níveis de prevenção (P1–P4)
          </h3>
          <div className="text-xs text-[var(--eds-text-icon-label)] font-mono-tabular">
            {contar(kpisMon.totalRegistos, 'registo', 'registos')} ·{' '}
            {contar(kpisMon.pedidosNaoProgramadosPendentes, 'alerta P2/P4 pendente', 'alertas P2/P4 pendentes')}
          </div>
        </div>

        <div className="grid grid-cols-2 max-sm:gap-3 lg:grid-cols-4 gap-4">
          <div className="eds-card p-4">
            <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
              Visitas presenciais
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-1.5">
              {kpisMon.totalPresenciais}
            </div>
            <div className="text-xs text-[var(--eds-text-icon-label)] mt-1 font-mono-tabular">
              {contar(kpisMon.presenciaisProgramadas, 'programada', 'programadas')} ·{' '}
              {contar(kpisMon.presenciaisNaoProgramadas, 'não programada', 'não programadas')}
            </div>
          </div>

          <div className="eds-card p-4">
            <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
              Avaliações por telefone
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-1.5">
              {kpisMon.totalTelefonicas}
            </div>
            <div className="text-xs text-[var(--eds-text-icon-label)] mt-1 font-mono-tabular">
              {kpisMon.telefonicasUtente} utente/família ·{' '}
              {kpisMon.telefonicasEquipa + kpisMon.telefonicasEntreEquipa} equipa UHD
            </div>
          </div>

          <div className="eds-card p-4">
            <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
              Resolvido por telefone, sem visita
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-[var(--eds-text-icon-green)] mt-1.5">
              {kpisMon.taxaResolucaoTelefonicaPct}%
            </div>
            <div className="text-xs text-[var(--eds-text-icon-label)] mt-1 font-mono-tabular">
              {kpisMon.resolvidasSemVisita} (P1+P3) vs. {kpisMon.comNecessidadeVisita} com visita
              (P2+P4)
            </div>
          </div>

          <div className="eds-card p-4">
            <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
              Registos por equipa
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-1.5">
              {kpisMon.avaliacoesConjuntas} / {kpisMon.avaliacoesSingulares}
            </div>
            <div className="text-xs text-[var(--eds-text-icon-label)] mt-1">
              Várias profissões / uma só
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 eds-card p-5 space-y-4">
            <div>
              <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Níveis de prevenção por telefone (P1–P4)
              </h4>
              <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                Classificação das chamadas iniciadas por utentes, família ou cuidadores.
              </p>
            </div>

            <div className="space-y-3">
              {(['P1', 'P2', 'P3', 'P4'] as NivelPrevencaoHFF[]).map((nivel) => {
                const count = kpisMon.contagemPrevencao[nivel];
                const pct = Math.round((count / maxPrevencao) * 100);
                const barCor =
                  nivel === 'P4'
                    ? 'bg-[var(--eds-data-viz-red)]'
                    : nivel === 'P2'
                      ? 'bg-[var(--eds-data-viz-orange)]'
                      : 'bg-[var(--eds-data-viz-green)]';
                return (
                  <div key={nivel} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--eds-text-icon-default)]">
                        {LABELS_NIVEL_PREVENCAO[nivel]}
                      </span>
                      <span className="font-mono-tabular font-bold text-[var(--eds-text-icon-default)] shrink-0">
                        {count}
                      </span>
                    </div>
                    <div className="h-2 bg-[var(--eds-background-fill-04)] rounded-[var(--eds-shape-small)] overflow-hidden">
                      <div
                        className={`h-full ${barCor} rounded-[var(--eds-shape-small)] transition-all duration-300`}
                        style={{ width: `${count === 0 ? 0 : Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-6 eds-card p-5 space-y-4">
            <div>
              <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Tempo de viagem do hospital a casa
              </h4>
              <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                Escolhido pelas equipas nas visitas presenciais.
              </p>
            </div>

            <div className="space-y-3">
              {ORDEM_ESCALOES_DESLOCACAO.map((esc) => {
                const count = kpisMon.distribuicaoDeslocacao[esc];
                const pct = Math.round((count / maxDeslocacao) * 100);
                const barCor =
                  esc === '30_60'
                    ? 'bg-[var(--eds-data-viz-orange)]'
                    : 'bg-[var(--eds-data-viz-blue)]';
                return (
                  <div key={esc} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--eds-text-icon-default)]">
                        {LABELS_ESCALAO_DESLOCACAO[esc]}
                      </span>
                      <span className="font-mono-tabular font-bold text-[var(--eds-text-icon-default)] shrink-0">
                        {contar(count, 'visita', 'visitas')}
                      </span>
                    </div>
                    <div className="h-2 bg-[var(--eds-background-fill-04)] rounded-[var(--eds-shape-small)] overflow-hidden">
                      <div
                        className={`h-full ${barCor} rounded-[var(--eds-shape-small)] transition-all duration-300`}
                        style={{ width: `${count === 0 ? 0 : Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Refusal Breakdown & Recent Refusals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 eds-card p-5 space-y-4">
          <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
            Motivos de não admissão
          </h3>

          <div className="space-y-2.5">
            {motivosOrdenados.map((item) => (
              <div
                key={item.motivo}
                title={item.labelCompleto}
                className="space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[var(--eds-text-icon-default)]">
                    {item.labelCurto}
                  </span>
                  <span className="font-mono-tabular font-bold text-[var(--eds-text-icon-default)] shrink-0">
                    {contar(item.total, 'caso', 'casos')}
                  </span>
                </div>
                <div className="h-2 bg-[var(--eds-background-fill-04)] rounded-[var(--eds-shape-small)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--eds-data-viz-blue)] rounded-[var(--eds-shape-small)] transition-all duration-300"
                    style={{ width: `${item.total === 0 ? 0 : Math.max(8, item.pctLargura)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-6 eds-card p-5 space-y-4">
          <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
            Não admissões recentes
          </h3>

          <div className="divide-y divide-[var(--eds-border-subtle-divider)]">
            {recusas.slice(0, 8).map((r) => {
              const listaMotivos = (
                r.motivos && r.motivos.length > 0 ? r.motivos : [r.motivo]
              ).map((m) => normalizarMotivoRecusaLegado(m));

              return (
                <div
                  key={r.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--eds-text-icon-default)]">
                      {r.candidatoNome} · {r.diagnostico}
                    </div>
                    <div className="text-[var(--eds-text-icon-label)] mt-0.5">
                      {r.freguesia} · {r.data}
                    </div>
                  </div>
                  <div className="sm:text-right shrink-0 max-w-xs flex flex-wrap sm:justify-end gap-1">
                    {listaMotivos.map((m) => (
                      <EdsBadge key={m} severity="neutral">
                        {m === 'outros' && r.outroMotivoTexto
                          ? `Outros (${r.outroMotivoTexto})`
                          : LABELS_CURTOS_MOTIVO_HFF[m]}
                      </EdsBadge>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
