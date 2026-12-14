import { Clock, Phone, Stethoscope } from 'lucide-react';
import type { RegistoMonitorizacaoVisita } from '../types/uhd';
import {
  LABELS_ESCALAO_DESLOCACAO,
  LABELS_NIVEL_PREVENCAO,
  LABELS_ORIGEM_TELEFONICA,
  LABELS_TIPO_VISITA_PRESENCIAL,
  listarProfissionaisPreenchidos,
} from '../engine/visitMonitoring';
import { EdsBadge, EdsButton, type EdsSeverity } from './eds/EdsPrimitives';

interface HistoricoMonitorizacaoListProps {
  registos: RegistoMonitorizacaoVisita[];
  onCriarNovo?: () => void;
}

export function HistoricoMonitorizacaoList({
  registos,
  onCriarNovo,
}: HistoricoMonitorizacaoListProps) {
  if (registos.length === 0) {
    return (
      <div className="py-10 px-4 text-center space-y-3 border border-dashed border-[var(--eds-border-default)] rounded-[var(--eds-shape-medium)] bg-[var(--eds-background-fill-02)]">
        <Clock className="w-6 h-6 text-[var(--eds-text-icon-hint)] mx-auto" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[var(--eds-text-icon-default)]">
            Ainda sem monitorizações registadas neste episódio
          </p>
          <p className="text-xs text-[var(--eds-text-icon-label)]">
            Todas as visitas presenciais e avaliações telefónicas deste doente aparecerão aqui por
            ordem cronológica.
          </p>
        </div>
        {onCriarNovo && (
          <EdsButton variant="primary" size="sm" onClick={onCriarNovo}>
            Registar Primeira Monitorização
          </EdsButton>
        )}
      </div>
    );
  }

  return (
    <ol className="divide-y divide-[var(--eds-border-subtle-divider)]">
      {registos.map((reg) => {
        const equipaPres = reg.presencial
          ? listarProfissionaisPreenchidos(reg.presencial.equipa)
          : [];
        const equipaTel = reg.telefonica
          ? listarProfissionaisPreenchidos(reg.telefonica.equipa)
          : [];
        const nivel = reg.telefonica?.nivelPrevencao;
        const nivelSeverity: EdsSeverity =
          nivel === 'P4' ? 'high' : nivel === 'P2' ? 'mid' : 'success';

        return (
          <li key={reg.id} className="py-4 first:pt-1 last:pb-1 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-semibold text-[var(--eds-text-icon-default)]">
                {reg.incluiPresencial && (
                  <EdsBadge severity="info">
                    <Stethoscope className="w-3.5 h-3.5" aria-hidden="true" />
                    Presencial (
                    {reg.presencial?.modalidade
                      ? LABELS_TIPO_VISITA_PRESENCIAL[reg.presencial.modalidade]
                      : '—'}
                    )
                  </EdsBadge>
                )}
                {reg.incluiTelefonica && (
                  <EdsBadge severity="neutral">
                    <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                    Telefónica
                  </EdsBadge>
                )}
              </div>

              <div className="text-[var(--eds-text-icon-label)] font-mono-tabular flex items-center gap-2">
                <span>{reg.registadoEm}</span>
                {!reg.sincronizado && <EdsBadge severity="mid">Pendente sync</EdsBadge>}
              </div>
            </div>

            {reg.incluiPresencial && reg.presencial && (
              <div className="text-xs text-[var(--eds-text-icon-default)] space-y-1 pl-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-tabular">
                  <span>
                    Chegada {reg.presencial.chegadaData} {reg.presencial.chegadaHora}
                  </span>
                  <span aria-hidden="true" className="text-[var(--eds-text-icon-hint)]">
                    →
                  </span>
                  <span>Saída {reg.presencial.saidaHora}</span>
                  {reg.presencial.duracaoDeslocacao && (
                    <>
                      <span aria-hidden="true" className="text-[var(--eds-text-icon-hint)]">
                        ·
                      </span>
                      <span>
                        Deslocação: {LABELS_ESCALAO_DESLOCACAO[reg.presencial.duracaoDeslocacao]}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-[var(--eds-text-icon-label)]">
                  <span className="font-semibold text-[var(--eds-text-icon-default)]">
                    {reg.presencial.tipoEquipa === 'conjunta'
                      ? 'Avaliação Conjunta'
                      : 'Avaliação Singular'}
                  </span>
                  {equipaPres.length > 0 && (
                    <>
                      {' · '}
                      {equipaPres
                        .map(
                          (m) =>
                            `${m.nome || m.label}${
                              m.numeroMecanografico ? ` (${m.numeroMecanografico})` : ''
                            }`
                        )
                        .join(', ')}
                    </>
                  )}
                </div>
              </div>
            )}

            {reg.incluiTelefonica && reg.telefonica && (
              <div className="text-xs text-[var(--eds-text-icon-default)] space-y-1.5 pl-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-semibold">
                    {reg.telefonica.origem
                      ? LABELS_ORIGEM_TELEFONICA[reg.telefonica.origem]
                      : '—'}
                  </span>
                  <span aria-hidden="true" className="text-[var(--eds-text-icon-hint)]">
                    ·
                  </span>
                  <span className="font-mono-tabular text-[var(--eds-text-icon-label)]">
                    {reg.telefonica.dataAvaliacao} {reg.telefonica.horaAvaliacao}
                  </span>
                </div>

                {nivel && (
                  <div>
                    <EdsBadge severity={nivelSeverity}>{LABELS_NIVEL_PREVENCAO[nivel]}</EdsBadge>
                  </div>
                )}

                <div className="text-[var(--eds-text-icon-label)]">
                  <span className="font-semibold text-[var(--eds-text-icon-default)]">
                    {reg.telefonica.tipoEquipa === 'conjunta'
                      ? 'Avaliação Conjunta'
                      : 'Avaliação Singular'}
                  </span>
                  {equipaTel.length > 0 && (
                    <>
                      {' · '}
                      {equipaTel
                        .map(
                          (m) =>
                            `${m.nome || m.label}${
                              m.numeroMecanografico ? ` (${m.numeroMecanografico})` : ''
                            }`
                        )
                        .join(', ')}
                    </>
                  )}
                </div>
              </div>
            )}

            {reg.observacoes && (
              <p className="text-xs text-[var(--eds-text-icon-default)] eds-card-filled px-3 py-2 leading-relaxed">
                {reg.observacoes}
              </p>
            )}

            <div className="text-[11px] text-[var(--eds-text-icon-label)]">
              Registado por {reg.autorNome} (
              <span className="font-mono-tabular">{reg.autorNumeroMecanografico}</span>) ·{' '}
              {reg.contextoOrigem === 'terreno' ? 'Modo Terreno' : 'Internados UHD'}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
