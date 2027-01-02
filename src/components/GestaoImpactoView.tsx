import { useEffect, useMemo, useRef, useState } from 'react';
import type { ResultadoGestao } from '../../shared/gestao';
import { ErroApi } from '../api/cliente';
import { obterGestao } from '../api/gestao';
import type { MotivoRecusa, NivelPrevencaoHFF } from '../types/uhd';
import {
  LABELS_CURTOS_MOTIVO_HFF,
  LABELS_MOTIVO_INCUMPRIMENTO_HFF,
  normalizarMotivoRecusaLegado,
  ORDEM_MOTIVOS_INCUMPRIMENTO_HFF,
} from '../engine/uhdAssessment';
import {
  LABELS_ESCALAO_DESLOCACAO,
  LABELS_NIVEL_PREVENCAO,
  ORDEM_ESCALOES_DESLOCACAO,
} from '../engine/visitMonitoring';
import { EdsBadge, EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

interface GestaoImpactoViewProps {
  kmPoupadosHoje: number;
  capacidade: number;
  /** Um 401 segue o fluxo de sessão expirada da aplicação. */
  onSessaoExpirada: () => void;
  /** Muda para falso quando a sessão é reautenticada: recarrega os dados. */
  sessaoExpirada: boolean;
}

/** As contas são sobre todos os registos da base; o estado partilhado só traz os recentes. */
export function GestaoImpactoView({ onSessaoExpirada, sessaoExpirada, ...resto }: GestaoImpactoViewProps) {
  const [dados, setDados] = useState<ResultadoGestao | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const onSessaoExpiradaRef = useRef(onSessaoExpirada);
  onSessaoExpiradaRef.current = onSessaoExpirada;

  useEffect(() => {
    if (sessaoExpirada) return;
    let cancelado = false;
    setErro(false);
    obterGestao().then(
      (r) => {
        if (!cancelado) setDados(r);
      },
      (e: unknown) => {
        if (cancelado) return;
        if (e instanceof ErroApi && e.estado === 401) onSessaoExpiradaRef.current();
        else setErro(true);
      }
    );
    return () => {
      cancelado = true;
    };
  }, [tentativa, sessaoExpirada]);

  if (dados) return <Indicadores dados={dados} {...resto} />;
  if (!erro) {
    return (
      <div role="status" className="eds-card p-8 text-center text-sm text-[var(--eds-text-icon-label)]">
        A carregar os indicadores...
      </div>
    );
  }
  return (
    <EdsSystemNotification
      severity="error"
      action={
        <EdsButton variant="neutral" size="sm" onClick={() => setTentativa((n) => n + 1)}>
          Tentar de novo
        </EdsButton>
      }
    >
      Não foi possível carregar os indicadores.
    </EdsSystemNotification>
  );
}

function Indicadores({
  dados,
  kmPoupadosHoje,
  capacidade,
}: {
  dados: ResultadoGestao;
  kmPoupadosHoje: number;
  capacidade: number;
}) {
  const { kpis, monitorizacao: kpisMon, recusasRecentes } = dados;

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
            Impacto &amp; Gestão UHD
          </h2>
          <p className="text-xs text-[var(--eds-text-icon-label)] mt-1">
            Contas feitas sobre os registos da aplicação. As estatísticas por período estão em Métricas.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            titulo: 'Doentes internados',
            valor: `${kpis.internados}`,
            nota: `${capacidade} camas UHD`,
          },
          {
            titulo: 'Dias de internamento',
            valor: `${kpis.diasInternamentoAtuais}`,
            nota: 'Soma dos doentes internados agora',
          },
          {
            titulo: 'Avaliados que foram admitidos',
            valor: kpis.taxaConversaoPct === null ? '—' : `${kpis.taxaConversaoPct}%`,
            nota:
              kpis.avaliados === 0
                ? 'Ainda não há avaliações'
                : `${kpis.admitidos} de ${kpis.avaliados} doentes avaliados`,
          },
          {
            titulo: 'Quilómetros poupados hoje',
            valor: `${kmPoupadosHoje.toLocaleString('pt-PT')} km`,
            nota: 'Estimativa ao reotimizar as rotas',
          },
        ].map((k) => (
          <div key={k.titulo} className="eds-card p-5">
            <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">{k.titulo}</div>
            <div className="text-3xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-2">
              {k.valor}
            </div>
            <div className="text-xs text-[var(--eds-text-icon-label)] mt-1.5">{k.nota}</div>
          </div>
        ))}
      </div>

      {/* Monitorização de Visitas & Níveis de Prevenção */}
      <section
        aria-label="Indicadores de monitorização de visitas e prevenção P1 a P4"
        className="space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <h3 className="eds-h4 font-bold text-[var(--eds-text-icon-default)]">
            Monitorização de Visitas &amp; Níveis de Prevenção (P1–P4)
          </h3>
          <div className="text-xs text-[var(--eds-text-icon-label)] font-mono-tabular">
            {kpisMon.totalRegistos} registo(s) · {kpisMon.pedidosNaoProgramadosPendentes} alerta(s)
            P2/P4 pendente(s)
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="eds-card p-4">
            <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
              Visitas Presenciais
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-1.5">
              {kpisMon.totalPresenciais}
            </div>
            <div className="text-xs text-[var(--eds-text-icon-label)] mt-1 font-mono-tabular">
              {kpisMon.presenciaisProgramadas} programada(s) · {kpisMon.presenciaisNaoProgramadas}{' '}
              não prog.
            </div>
          </div>

          <div className="eds-card p-4">
            <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
              Avaliações Telefónicas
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
              Resolução Telefónica Sem Visita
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
              Tipologia de Equipa
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-1.5">
              {kpisMon.avaliacoesConjuntas} Conj. / {kpisMon.avaliacoesSingulares} Sing.
            </div>
            <div className="text-xs text-[var(--eds-text-icon-label)] mt-1">
              Multidisciplinar vs. categoria única
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 eds-card p-5 space-y-4">
            <div>
              <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Níveis de Prevenção Telefónica (P1–P4)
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
                Duração Real de Deslocação (Hospital - Casa)
              </h4>
              <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                Distribuição pelos 4 escalões oficiais reportados nas visitas presenciais.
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
                        {count} visita(s)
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
            Motivos de Não Admissão UHD (11 Motivos Oficiais)
          </h3>

          <div className="space-y-2.5">
            {motivosOrdenados.map((item) => (
              <div
                key={item.motivo}
                title={item.labelCompleto}
                className={`space-y-1 ${item.total === 0 ? 'opacity-60' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[var(--eds-text-icon-default)] truncate">
                    {item.labelCurto}
                  </span>
                  <span className="font-mono-tabular font-bold text-[var(--eds-text-icon-default)] shrink-0">
                    {item.total} caso(s)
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
            Registo Recente de Não Admissões
          </h3>

          <div className="divide-y divide-[var(--eds-border-subtle-divider)]">
            {recusasRecentes.length === 0 && (
              <p className="py-2.5 text-xs text-[var(--eds-text-icon-label)]">Ainda não há doentes não admitidos.</p>
            )}
            {recusasRecentes.map((r) => {
              const listaMotivos = (
                r.motivos && r.motivos.length > 0 ? r.motivos : [r.motivo]
              ).map((m) => normalizarMotivoRecusaLegado(m));

              return (
                <div
                  key={r.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--eds-text-icon-default)] truncate">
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
