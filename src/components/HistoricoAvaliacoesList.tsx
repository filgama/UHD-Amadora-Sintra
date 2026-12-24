import { CheckCircle2, ClipboardCheck, RotateCcw, XCircle } from 'lucide-react';
import type { RegistoAvaliacaoUHD } from '../types/uhd';
import {
  formatarResumoCuidador,
  LABELS_MOTIVO_INCUMPRIMENTO_HFF,
  LABELS_TIPO_AVALIACAO_UHD,
  LABELS_TIPO_TRANSPORTE_UHD,
} from '../engine/uhdAssessment';
import { EdsBadge, EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';
import { contar } from '../../shared/texto';

interface HistoricoAvaliacoesListProps {
  registos: RegistoAvaliacaoUHD[];
  onIniciarReavaliacao?: () => void;
  textoBotaoReavaliacao?: string;
}

export function HistoricoAvaliacoesList({
  registos,
  onIniciarReavaliacao,
  textoBotaoReavaliacao = 'Iniciar Reavaliação UHD',
}: HistoricoAvaliacoesListProps) {
  if (registos.length === 0) {
    return (
      <div className="py-8 px-4 text-center space-y-2.5 border border-dashed border-[var(--eds-border-default)] rounded-[var(--eds-shape-medium)] bg-[var(--eds-background-fill-02)]">
        <ClipboardCheck
          className="w-6 h-6 text-[var(--eds-text-icon-hint)] mx-auto"
          aria-hidden="true"
        />
        <p className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
          Ainda não existem avaliações estruturadas UHD registadas para este doente.
        </p>
        {onIniciarReavaliacao && (
          <div className="pt-1">
            <EdsButton variant="primary" size="sm" onClick={onIniciarReavaliacao}>
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              {textoBotaoReavaliacao}
            </EdsButton>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
            Histórico Cronológico de Avaliações UHD ({registos.length})
          </h4>
          <p className="text-xs text-[var(--eds-text-icon-label)]">
            Registos oficiais de 1ª Avaliação e Reavaliações associadas ao episódio.
          </p>
        </div>

        {onIniciarReavaliacao && (
          <EdsButton
            variant="primary"
            size="sm"
            onClick={onIniciarReavaliacao}
            className="self-start sm:self-center"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            {textoBotaoReavaliacao}
          </EdsButton>
        )}
      </div>

      <ol className="divide-y divide-[var(--eds-border-subtle-divider)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-medium)] bg-[var(--eds-background-fill-01)] overflow-hidden">
        {registos.map((reg) => {
          const admitido = reg.admissaoUHD === 'sim';
          const transporteTexto =
            reg.tipoTransporte === 'outro'
              ? reg.outroTipoTransporte || 'Outro transporte'
              : reg.tipoTransporte
                ? LABELS_TIPO_TRANSPORTE_UHD[reg.tipoTransporte]
                : 'Por definir';

          const avaliadores: string[] = [];
          if (reg.avaliadorMedico.nome.trim()) {
            avaliadores.push(
              `Médico: ${reg.avaliadorMedico.nome}${
                reg.avaliadorMedico.numeroMecanografico
                  ? ` (${reg.avaliadorMedico.numeroMecanografico})`
                  : ''
              }`
            );
          }
          if (reg.avaliadorEnfermeiro.nome.trim()) {
            avaliadores.push(
              `Enfermeiro: ${reg.avaliadorEnfermeiro.nome}${
                reg.avaliadorEnfermeiro.numeroMecanografico
                  ? ` (${reg.avaliadorEnfermeiro.numeroMecanografico})`
                  : ''
              }`
            );
          }

          const justificacoesNao: Array<{ label: string; texto: string }> = [
            {
              label: 'Habitabilidade',
              texto: reg.condicoesHabitabilidadeJustificacao,
            },
            { label: 'Terapêutica', texto: reg.terapeuticaJustificacao },
            { label: 'MCDTs', texto: reg.mcdtsJustificacao },
            { label: 'Articulação especialidades', texto: reg.articulacaoJustificacao },
            { label: 'Dispositivos médicos', texto: reg.dispositivosJustificacao },
          ].filter((item) => item.texto.trim().length > 0);

          return (
            <li key={reg.id} className="p-4 space-y-2.5 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[var(--eds-text-icon-default)]">
                    {LABELS_TIPO_AVALIACAO_UHD[reg.tipoAvaliacao]}
                  </span>
                  <EdsBadge severity={admitido ? 'success' : 'high'}>
                    {admitido ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {admitido ? 'Admissão UHD · Sim' : 'Não Admissão UHD'}
                  </EdsBadge>
                </div>
                <span className="font-mono-tabular text-[var(--eds-text-icon-label)]">
                  {reg.registadoEm}
                </span>
              </div>

              {admitido ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[var(--eds-text-icon-default)] eds-card-filled p-3">
                  <div>
                    <span className="text-[var(--eds-text-icon-label)]">Transferência prevista:</span>{' '}
                    <span className="font-mono-tabular font-semibold">
                      {reg.dataTransferenciaPrevista || 'por definir'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--eds-text-icon-label)]">Transporte:</span>{' '}
                    <span className="font-semibold">{transporteTexto}</span>
                  </div>
                  <div>
                    <span className="text-[var(--eds-text-icon-label)]">Cuidador / Autonomia:</span>{' '}
                    <span className="font-semibold">{formatarResumoCuidador(reg)}</span>
                  </div>
                  <div>
                    <span className="text-[var(--eds-text-icon-label)]">Ponto de referência:</span>{' '}
                    <span className="font-semibold">
                      {reg.pontoReferencia.trim() || 'Sem ponto adicional'}
                    </span>
                  </div>
                </div>
              ) : (
                <EdsSystemNotification
                  severity="error"
                  title={`Motivos da não admissão (${reg.motivosIncumprimento.length})`}
                >
                  <ul className="list-disc pl-4 space-y-0.5 text-xs">
                    {reg.motivosIncumprimento.map((m) => (
                      <li key={m}>
                        {LABELS_MOTIVO_INCUMPRIMENTO_HFF[m]}
                        {m === 'outros' && reg.outrosMotivosTexto
                          ? ` — ${reg.outrosMotivosTexto}`
                          : ''}
                      </li>
                    ))}
                  </ul>
                </EdsSystemNotification>
              )}

              {reg.excecaoAdmissao && (
                <EdsSystemNotification severity="warning" title="Admissão por exceção clínica">
                  <div className="space-y-1 text-xs">
                    <ul className="list-disc pl-4 space-y-0.5">
                      {reg.excecaoAdmissao.motivos.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                    <p>
                      <span className="font-semibold">Justificação:</span>{' '}
                      {reg.excecaoAdmissao.justificacao}
                    </p>
                    <p>
                      Autorizada por {reg.excecaoAdmissao.autorizadoPorNome} (
                      {reg.excecaoAdmissao.autorizadoPorMecanografico}) · política{' '}
                      {reg.excecaoAdmissao.policyVersion}
                    </p>
                  </div>
                </EdsSystemNotification>
              )}

              {justificacoesNao.length > 0 && (
                <div className="space-y-1 text-[var(--eds-text-icon-default)]">
                  {justificacoesNao.map((j) => (
                    <div key={j.label}>
                      <span className="font-semibold">{j.label} (Não):</span> {j.texto}
                    </div>
                  ))}
                </div>
              )}

              {reg.observacoes.trim() && (
                <p className="text-[var(--eds-text-icon-default)] leading-relaxed">
                  <span className="font-semibold">Observações:</span> {reg.observacoes}
                </p>
              )}

              <div className="text-xs text-[var(--eds-text-icon-label)] flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--eds-border-subtle-divider)]">
                <span>
                  {avaliadores.length > 0
                    ? avaliadores.join(' · ')
                    : `Registado por ${reg.registadoPorNome} (${reg.registadoPorMecanografico})`}
                </span>
                {reg.dataConsentimentoInformado && (
                  <span className="font-mono-tabular">
                    Consentimento: {reg.dataConsentimentoInformado}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
