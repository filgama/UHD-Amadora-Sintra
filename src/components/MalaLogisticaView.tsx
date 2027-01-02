import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BriefcaseMedical,
  CheckCircle2,
  Clock,
  FlaskConical,
  PackageCheck,
  Snowflake,
} from 'lucide-react';
import type {
  AmostraBiologica,
  EpisodioUHD,
  EquipaTurno,
  EquipamentoHospitalar,
  EstadoEquipamento,
} from '../types/uhd';
import {
  calcularEstabilidadeAmostra,
  gerarMalaEquipa,
} from '../engine/clinicalOps';
import { EdsBadge, EdsButton, type EdsSeverity } from './eds/EdsPrimitives';

interface MalaLogisticaViewProps {
  equipas: EquipaTurno[];
  episodios: EpisodioUHD[];
  amostras: AmostraBiologica[];
  equipamentos: EquipamentoHospitalar[];
  malaCheckedIds: Record<string, boolean>;
  onToggleItemMala: (itemKey: string, verificado: boolean) => void;
  onEntregarAmostraLab: (amostraId: string) => void;
  onAvancarEstadoEquipamento: (equipamentoId: string, estadoAtual: EstadoEquipamento) => void;
  /** Registos à espera do servidor: o botão de cada um fica desativado até haver resposta. */
  emCurso: ReadonlySet<string>;
}

const ESTADO_EQUIP_LABELS: Record<EquipamentoHospitalar['estado'], string> = {
  em_domicilio: 'Em Domicílio',
  recolhido: 'Recolhido na Viatura',
  higienizacao_qa: 'Em Higienização',
  pronto: 'Pronto a Emprestar',
};

const PROXIMA_ACAO_EQUIP: Record<EquipamentoHospitalar['estado'], string | null> = {
  em_domicilio: 'Confirmar Recolha',
  recolhido: 'Enviar p/ Higienização',
  higienizacao_qa: 'Marcar Pronto',
  pronto: null,
};

export function MalaLogisticaView({
  equipas,
  episodios,
  amostras,
  equipamentos,
  malaCheckedIds,
  onToggleItemMala,
  onEntregarAmostraLab,
  onAvancarEstadoEquipamento,
  emCurso,
}: MalaLogisticaViewProps) {
  const equipasAtivas = useMemo(() => equipas.filter((e) => e.ativa), [equipas]);
  const [equipaSelecionadaId, setEquipaSelecionadaId] = useState<string>(
    equipasAtivas[0]?.id ?? equipas[0]?.id ?? 'eq-a'
  );

  const equipaEfetivaId = equipasAtivas.some((e) => e.id === equipaSelecionadaId)
    ? equipaSelecionadaId
    : equipasAtivas[0]?.id ?? equipas[0]?.id ?? 'eq-a';

  const itensMala = useMemo(
    () => gerarMalaEquipa(equipaEfetivaId, episodios),
    [equipaEfetivaId, episodios]
  );

  const preparadosCount = itensMala.filter(
    (item) => malaCheckedIds[`${equipaEfetivaId}::${item.nome}`]
  ).length;

  const amostrasPendentes = amostras.filter((a) => a.estado !== 'entregue_laboratorio');
  const amostrasEntregues = amostras.filter((a) => a.estado === 'entregue_laboratorio');

  return (
    <div className="space-y-5">
      {/* Header & Team Selector */}
      <div className="eds-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">
            Mala de Visita &amp; Logística
          </h2>
          <p className="text-xs text-[var(--eds-text-icon-label)] mt-1">
            Material necessário para as visitas do turno, amostras biológicas e equipamentos.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-subtle-divider)] rounded-[var(--eds-shape-small)] self-start">
          {equipasAtivas.map((eq) => (
            <button
              key={eq.id}
              type="button"
              onClick={() => setEquipaSelecionadaId(eq.id)}
              className={`px-3 py-1.5 text-xs rounded-[var(--eds-shape-small)] transition-colors whitespace-nowrap cursor-pointer ${
                equipaEfetivaId === eq.id
                  ? 'bg-[var(--eds-background-fill-01)] text-[var(--eds-navigation-active)] font-semibold shadow-[var(--eds-level-01)]'
                  : 'text-[var(--eds-text-icon-label)] font-medium hover:text-[var(--eds-text-icon-default)]'
              }`}
            >
              {eq.nome.split('·')[0].trim()}
            </button>
          ))}
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Smart Bag Picking List */}
        <section
          aria-label="Preparar Mala da Rota"
          className="xl:col-span-6 eds-card overflow-hidden"
        >
          <div className="p-5 border-b border-[var(--eds-border-subtle-divider)] flex items-center justify-between gap-3 bg-[var(--eds-background-fill-03)]">
            <div className="flex items-center gap-2.5">
              <BriefcaseMedical
                className="w-5 h-5 text-[var(--eds-navigation-active)]"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                  Preparar Mala da Rota
                </h3>
                <p className="text-xs text-[var(--eds-text-icon-label)]">
                  Checklist de saída antes de abandonar o HFF
                </p>
              </div>
            </div>

            <div className="text-right font-mono-tabular">
              <div className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                {preparadosCount}/{itensMala.length}
              </div>
              <div className="text-xs text-[var(--eds-text-icon-label)]">itens prontos</div>
            </div>
          </div>

          {itensMala.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--eds-text-icon-label)]">
              Sem visitas atribuídas a esta viatura — mala vazia.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
              {itensMala.map((item) => {
                const key = `${equipaEfetivaId}::${item.nome}`;
                const checked = Boolean(malaCheckedIds[key]);
                return (
                  <li key={key}>
                    <label
                      className={`flex items-start gap-3.5 px-5 py-3.5 cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[var(--eds-background-fill-02)]'
                          : 'hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={emCurso.has(key)}
                        onChange={() => onToggleItemMala(key, !checked)}
                        className="mt-0.5 w-4 h-4 accent-[var(--eds-button-primary)]"
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm font-semibold ${
                            checked
                              ? 'line-through text-[var(--eds-text-icon-hint)]'
                              : 'text-[var(--eds-text-icon-default)]'
                          }`}
                        >
                          {item.nome}
                        </div>
                        <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                          Para: {item.doentesRef.join(', ')}
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono-tabular">
                        <span className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                          {item.quantidade}
                        </span>{' '}
                        <span className="text-xs text-[var(--eds-text-icon-label)]">
                          {item.unidade}
                        </span>
                      </div>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Reverse Logistics (Samples + Equipment State Machine) */}
        <div className="xl:col-span-6 space-y-5">
          {/* Biological Samples & Stability Countdown */}
          <section
            aria-label="Logística inversa de amostras biológicas"
            className="eds-card overflow-hidden"
          >
            <div className="p-5 border-b border-[var(--eds-border-subtle-divider)] flex items-center justify-between gap-3 bg-[var(--eds-background-fill-03)]">
              <div className="flex items-center gap-2.5">
                <FlaskConical
                  className="w-5 h-5 text-[var(--eds-navigation-active)]"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                    Amostras Biológicas
                  </h3>
                  <p className="text-xs text-[var(--eds-text-icon-label)]">
                    Confirmar entrega no laboratório do HFF
                  </p>
                </div>
              </div>
              <EdsBadge severity="neutral" className="font-mono-tabular">
                {amostrasPendentes.length} em trânsito
              </EdsBadge>
            </div>

            <div className="divide-y divide-[var(--eds-border-subtle-divider)]">
              {amostrasPendentes.length === 0 && (
                <div className="p-5 text-xs text-[var(--eds-text-icon-label)]">
                  Todas as amostras biológicas colhidas já foram entregues no laboratório.
                </div>
              )}

              {amostrasPendentes.map((amo) => {
                const est = calcularEstabilidadeAmostra(amo);
                const sevTempo: EdsSeverity =
                  est.estadoTempo === 'expirada'
                    ? 'high'
                    : est.estadoTempo === 'atencao'
                      ? 'mid'
                      : 'success';

                return (
                  <div
                    key={amo.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                        {amo.nomeDoente}
                      </div>
                      <div className="text-xs text-[var(--eds-text-icon-label)]">
                        {amo.tipoAnalise}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                        <EdsBadge severity={sevTempo} className="font-mono-tabular">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          {est.estadoTempo === 'expirada' ? 'Prazo ultrapassado' : `${est.minutosRestantes} min restantes`}
                        </EdsBadge>
                        {amo.refrigerada && (
                          <EdsBadge severity="info">
                            <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
                            Refrigerado 2–8 °C
                          </EdsBadge>
                        )}
                      </div>
                    </div>

                    <EdsButton
                      variant="primary"
                      size="sm"
                      disabled={emCurso.has(amo.id)}
                      onClick={() => onEntregarAmostraLab(amo.id)}
                    >
                      Confirmar Entrega Lab
                    </EdsButton>
                  </div>
                );
              })}

              {amostrasEntregues.map((amo) => (
                <div
                  key={amo.id}
                  className="px-4 py-3 bg-[var(--eds-background-fill-02)] flex items-center justify-between gap-3 text-xs text-[var(--eds-text-icon-label)]"
                >
                  <div className="truncate">
                    <span className="font-semibold text-[var(--eds-text-icon-default)]">
                      {amo.nomeDoente}
                    </span>{' '}
                    · {amo.tipoAnalise}
                  </div>
                  <EdsBadge severity="success">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Entregue ({amo.entregueEm})
                  </EdsBadge>
                </div>
              ))}
            </div>
          </section>

          {/* Loaned Hospital Equipment State Machine */}
          <section
            aria-label="Equipamentos hospitalares emprestados"
            className="eds-card overflow-hidden"
          >
            <div className="p-5 border-b border-[var(--eds-border-subtle-divider)] flex items-center gap-2.5 bg-[var(--eds-background-fill-03)]">
              <PackageCheck
                className="w-5 h-5 text-[var(--eds-navigation-active)]"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                  Equipamentos Hospitalares
                </h3>
                <p className="text-xs text-[var(--eds-text-icon-label)]">
                  Controlo de empréstimo, recolha e higienização
                </p>
              </div>
            </div>

            <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
              {equipamentos.map((eqp) => {
                const acao = PROXIMA_ACAO_EQUIP[eqp.estado];
                const stateSev: EdsSeverity =
                  eqp.estado === 'pronto'
                    ? 'success'
                    : eqp.estado === 'higienizacao_qa'
                      ? 'mid'
                      : 'info';

                return (
                  <li
                    key={eqp.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                        {eqp.nome}{' '}
                        <span className="font-mono-tabular text-xs font-normal text-[var(--eds-text-icon-label)]">
                          ({eqp.codigoPatrimonio})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--eds-text-icon-label)]">
                        <span>
                          {eqp.nomeDoente ? `Associado a: ${eqp.nomeDoente}` : 'Stock Central UHD'}
                        </span>
                        <EdsBadge severity={stateSev}>{ESTADO_EQUIP_LABELS[eqp.estado]}</EdsBadge>
                      </div>
                    </div>

                    {acao ? (
                      <EdsButton
                        variant="tertiary"
                        size="sm"
                        disabled={emCurso.has(eqp.id)}
                        onClick={() => onAvancarEstadoEquipamento(eqp.id, eqp.estado)}
                      >
                        <span>{acao}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </EdsButton>
                    ) : (
                      <EdsBadge severity="success">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Disponível
                      </EdsBadge>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
