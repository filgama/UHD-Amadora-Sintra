import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  XCircle,
} from 'lucide-react';
import type {
  CandidatoSU,
  CriterioElegibilidade,
  MotivoIncumprimentoHFF,
  ParentescoCuidador,
  PerfilUtilizador,
  RascunhoAvaliacaoUHD,
  RegistoAvaliacaoUHD,
  RespostaSimNao,
  ResultadoDecisaoDGS,
  TipoAvaliacaoUHD,
  TipoTransporteUHD,
  SinaisVitais,
} from '../types/uhd';
import {
  comporTextoMorada,
  lerLocalidade,
  gerarRascunhoAvaliacaoUHD,
  inferirMotivosSugeridosDGS,
  LABELS_MOTIVO_INCUMPRIMENTO_HFF,
  LABELS_PARENTESCO_CUIDADOR,
  LABELS_TIPO_AVALIACAO_UHD,
  LABELS_TIPO_TRANSPORTE_UHD,
  listarMotivosExcecaoAdmissao,
  MAX_JUSTIFICACAO_CHARS,
  MAX_OBSERVACOES_AVALIACAO_CHARS,
  ORDEM_MOTIVOS_INCUMPRIMENTO_HFF,
  ORDEM_PARENTESCOS_CUIDADOR,
  ORDEM_TIPOS_TRANSPORTE_UHD,
  podeAutorizarExcecaoAdmissao,
  validarRascunhoAvaliacaoUHD,
} from '../engine/uhdAssessment';
import { dataLisboa } from '../../shared/datas';
import { rotuloMedicao } from '../dominio/vitaisUi';
import { LABELS_PROCEDIMENTO } from '../engine/clinicalOps';
import { EdsBadge, EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';
import { contar } from '../../shared/texto';

interface AvaliacaoUHDFormProps {
  candidato: CandidatoSU;
  decisaoDGS: ResultadoDecisaoDGS;
  /** Últimos sinais medidos no episódio; ausente se o doente ainda não está internado na UHD. */
  sinaisEpisodio?: SinaisVitais;
  perfilAtivo: PerfilUtilizador;
  avaliacaoAnterior?: RegistoAvaliacaoUHD;
  criteriosPersonalizados: CriterioElegibilidade[];
  vagasDisponiveis: number;
  equipaWhatIfNome?: string;
  onSincronizarCandidato: (atualizado: CandidatoSU) => void;
  onAbrirMapaAjustePin: (candidatoId: string) => void;
  /** Pode devolver uma promessa: o botão de submissão fica desativado até ela terminar. */
  onSubmeter: (rascunho: RascunhoAvaliacaoUHD) => void | Promise<unknown>;
  onCancelar?: () => void;
}

/** Pausa na escrita após a qual os dados de validação do candidato são enviados ao servidor (um só comando). */
const ATRASO_SYNC_CANDIDATO_MS = 800;

interface SyncCandidatoPendente {
  /** Candidato mais recente visto quando a alteração foi feita (usado se o formulário já mudou de candidato). */
  candidato: CandidatoSU;
  validacao: Partial<CandidatoSU['validacao']>;
  morada?: Partial<Pick<CandidatoSU['moradaInternamento'], 'texto' | 'freguesia' | 'concelho' | 'codigoPostal'>>;
}

const resumoSinais = (sv: SinaisVitais) =>
  `PA ${sv.pas}/${sv.pad} · FC ${sv.fc} · SpO2 ${sv.spo2}% (${rotuloMedicao(sv)}).`;

interface SimNaoRowProps {
  id: string;
  label: string;
  obrigatorio: boolean;
  valor: RespostaSimNao | '';
  onChange: (v: RespostaSimNao) => void;
  erro?: string;
  justificacao?: string;
  justificacaoPlaceholder?: string;
  onJustificacaoChange?: (v: string) => void;
  justificacaoErro?: string;
  notaExtra?: string;
}

function SimNaoRow({
  id,
  label,
  obrigatorio,
  valor,
  onChange,
  erro,
  justificacao,
  justificacaoPlaceholder,
  onJustificacaoChange,
  justificacaoErro,
  notaExtra,
}: SimNaoRowProps) {
  return (
    <div id={`campo-${id}`} className="py-3 space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--eds-text-icon-default)] leading-snug">
            {label}
            {obrigatorio && (
              <span className="text-[var(--eds-text-icon-red)] font-bold ml-1" aria-label="obrigatório">
                *
              </span>
            )}
          </div>
          {notaExtra && (
            <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">{notaExtra}</div>
          )}
        </div>

        <div
          role="radiogroup"
          aria-label={label}
          className="inline-flex items-center p-0.5 bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-subtle-divider)] rounded-[var(--eds-shape-small)] shrink-0 self-start sm:self-center"
        >
          {(['sim', 'nao'] as const).map((opt) => {
            const active = valor === opt;
            const activeClass =
              opt === 'sim'
                ? 'bg-[var(--eds-status-success-border)] text-[var(--eds-status-text-icon-light)]'
                : 'bg-[var(--eds-status-high-fill)] text-[var(--eds-status-text-icon-light)]';
            return (
              <button
                key={opt}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange(opt)}
                className={`min-h-[34px] max-lg:min-h-[44px] min-w-[62px] px-3 text-xs font-semibold rounded-[var(--eds-shape-small)] transition-colors cursor-pointer ${
                  active
                    ? activeClass
                    : 'text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)]'
                }`}
              >
                {opt === 'sim' ? 'Sim' : 'Não'}
              </button>
            );
          })}
        </div>
      </div>

      {erro && (
        <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
          {erro}
        </p>
      )}

      {valor === 'nao' && onJustificacaoChange && (
        <div className="pt-1 space-y-1">
          <label
            htmlFor={`${id}-just`}
            className="block text-xs font-semibold text-[var(--eds-text-icon-label)]"
          >
            Justificação / detalhe (quando Não)
          </label>
          <textarea
            id={`${id}-just`}
            rows={2}
            maxLength={MAX_JUSTIFICACAO_CHARS}
            value={justificacao ?? ''}
            onChange={(e) => onJustificacaoChange(e.target.value)}
            placeholder={justificacaoPlaceholder ?? 'Descreva brevemente o motivo ou limitação...'}
            className={`eds-input w-full px-3 py-2 text-xs ${
              justificacaoErro ? 'eds-input-error' : ''
            }`}
          />
          {justificacaoErro && (
            <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
              {justificacaoErro}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const confirmacoesDe = (c: CandidatoSU) => ({
  contacto: c.validacao.contactoValidado,
  cuidador: c.validacao.cuidador24h,
  personalizadas: c.validacao.validacoesPersonalizadas ?? {},
});

export function AvaliacaoUHDForm({
  candidato,
  decisaoDGS,
  sinaisEpisodio,
  perfilAtivo,
  avaliacaoAnterior,
  criteriosPersonalizados,
  vagasDisponiveis,
  equipaWhatIfNome,
  onSincronizarCandidato,
  onAbrirMapaAjustePin,
  onSubmeter,
  onCancelar,
}: AvaliacaoUHDFormProps) {
  const [rascunho, setRascunho] = useState<RascunhoAvaliacaoUHD>(() =>
    gerarRascunhoAvaliacaoUHD({
      candidato,
      decisaoDGS,
      perfilAtivo,
      avaliacaoAnterior,
      vagasDisponiveis,
    })
  );
  const [erros, setErros] = useState<Record<string, string>>({});
  const [aSubmeter, setASubmeter] = useState(false);
  /** Confirmações de quem avalia: ter um número ou um nome escrito não as substitui. */
  const [confirmacoes, setConfirmacoes] = useState(() => confirmacoesDe(candidato));
  /** A avaliação que existia quando o rascunho começou: uma mais nova é avisada, nunca aplicada por cima. */
  const [avaliacaoBaseId, setAvaliacaoBaseId] = useState(avaliacaoAnterior?.id);
  const formRef = useRef<HTMLFormElement>(null);

  // Sincronização do candidato: as alterações acumulam-se localmente e seguem num único comando
  // depois de uma pausa na escrita (ou ao mudar de candidato / fechar o formulário).
  const candidatoRef = useRef(candidato);
  candidatoRef.current = candidato;
  const onSincronizarRef = useRef(onSincronizarCandidato);
  onSincronizarRef.current = onSincronizarCandidato;
  const syncPendenteRef = useRef<SyncCandidatoPendente | null>(null);
  const syncTimerRef = useRef<number | null>(null);

  const enviarSyncPendente = () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const pendente = syncPendenteRef.current;
    if (!pendente) return;
    syncPendenteRef.current = null;
    const atual = candidatoRef.current;
    const base = atual.id === pendente.candidato.id ? atual : pendente.candidato;
    onSincronizarRef.current({
      ...base,
      moradaInternamento: { ...base.moradaInternamento, ...pendente.morada },
      validacao: { ...base.validacao, ...pendente.validacao },
    });
  };

  // Ao trocar de candidato ou desmontar, envia o que ficou por enviar.
  useEffect(
    () => () => enviarSyncPendente(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [candidato.id]
  );

  const recomecar = () => {
    setAvaliacaoBaseId(avaliacaoAnterior?.id);
    setConfirmacoes(confirmacoesDe(candidato));
    setRascunho(
      gerarRascunhoAvaliacaoUHD({
        candidato,
        decisaoDGS,
        perfilAtivo,
        avaliacaoAnterior,
        vagasDisponiveis,
      })
    );
    setErros({});
  };

  const motivosExcecao = listarMotivosExcecaoAdmissao(rascunho, decisaoDGS);
  const podeAutorizarExcecao = podeAutorizarExcecaoAdmissao(perfilAtivo);
  const semExcecao = motivosExcecao.length === 0;
  useEffect(() => {
    if (semExcecao) limparErro('justificacaoExcecaoAdmissao');
  }, [semExcecao]);

  const criteriosAdmissaoObrigatorios = rascunho.admissaoUHD !== 'nao';

  const limparErro = (campo: string) => {
    setErros((prev) => {
      if (!prev[campo]) return prev;
      const next = { ...prev };
      delete next[campo];
      return next;
    });
  };

  const syncValidacaoCandidato = (
    parcialValidacao: Partial<CandidatoSU['validacao']>,
    novaMorada?: SyncCandidatoPendente['morada']
  ) => {
    const anterior = syncPendenteRef.current;
    syncPendenteRef.current = {
      candidato,
      validacao: { ...anterior?.validacao, ...parcialValidacao },
      morada: { ...anterior?.morada, ...novaMorada },
    };
    if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(enviarSyncPendente, ATRASO_SYNC_CANDIDATO_MS);
  };

  const handleToggleMotivo = (motivo: MotivoIncumprimentoHFF) => {
    limparErro('motivosIncumprimento');
    if (motivo === 'outros') limparErro('outrosMotivosTexto');
    setRascunho((prev) => {
      const existe = prev.motivosIncumprimento.includes(motivo);
      const proximos = existe
        ? prev.motivosIncumprimento.filter((m) => m !== motivo)
        : [...prev.motivosIncumprimento, motivo];
      return {
        ...prev,
        motivosIncumprimento: proximos,
      };
    });
  };

  const handleChangeAdmissao = (decisao: RespostaSimNao) => {
    setErros({});
    setRascunho((prev) => {
      if (decisao === 'nao') {
        const sugeridos =
          prev.motivosIncumprimento.length > 0
            ? prev.motivosIncumprimento
            : inferirMotivosSugeridosDGS(decisaoDGS, vagasDisponiveis);
        return {
          ...prev,
          admissaoUHD: 'nao',
          motivosIncumprimento: sugeridos,
        };
      }
      return {
        ...prev,
        admissaoUHD: 'sim',
      };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validarRascunhoAvaliacaoUHD(rascunho, vagasDisponiveis, {
      decisaoDGS,
      perfilAtivo,
      hoje: dataLisboa(new Date()),
    });
    if (!res.valido) {
      setErros(res.errosPorCampo);
      const primeiroCampo = Object.keys(res.errosPorCampo)[0];
      if (primeiroCampo && formRef.current) {
        const el =
          formRef.current.querySelector<HTMLElement>(`#campo-${primeiroCampo}`) ??
          formRef.current.querySelector<HTMLElement>(`[name="${primeiroCampo}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    setErros({});
    if (aSubmeter) return;
    enviarSyncPendente();
    const envio = onSubmeter(rascunho);
    if (envio instanceof Promise) {
      setASubmeter(true);
      void envio.finally(() => setASubmeter(false));
    }
  };

  const precisaAjustePin =
    candidato.moradaInternamento.confiancaGeocoder === 'baixa' &&
    !candidato.moradaInternamento.pinConfirmadoManualmente;

  const totalErros = Object.keys(erros).length;

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      aria-label="Formulário oficial de Avaliação UHD"
      className="space-y-6 pt-2"
    >
      {avaliacaoAnterior && avaliacaoAnterior.id !== avaliacaoBaseId && (
        <EdsSystemNotification
          severity="warning"
          title="Um colega acabou de avaliar este doente"
          action={
            <EdsButton variant="neutral" size="sm" onClick={recomecar}>
              Recomeçar com os dados dele
            </EdsButton>
          }
        >
          <span className="text-xs">
            Avaliação de {avaliacaoAnterior.registadoPorNome} ({avaliacaoAnterior.registadoEm}). O que escreveu mantém-se
            aqui; confirme se ainda faz sentido submeter.
          </span>
        </EdsSystemNotification>
      )}

      {/* Form Header: 1ª Avaliação / Reavaliação */}
      <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardCheck
                className="w-4 h-4 text-[var(--eds-navigation-active)]"
                aria-hidden="true"
              />
              <h4 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Avaliação da Unidade de Hospitalização Domiciliária
              </h4>
            </div>
            <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
              Dados pré-preenchidos a partir da urgência e editáveis.
            </p>
          </div>

          <div
            id="campo-tipoAvaliacao"
            role="radiogroup"
            aria-label="Tipo de Avaliação UHD"
            className="inline-flex items-center p-1 bg-[var(--eds-background-fill-03)] border border-[var(--eds-border-subtle-divider)] rounded-[var(--eds-shape-small)] shrink-0 self-start sm:self-center"
          >
            {(['primeira_avaliacao', 'reavaliacao'] as TipoAvaliacaoUHD[]).map((tipo) => {
              const active = rascunho.tipoAvaliacao === tipo;
              return (
                <button
                  key={tipo}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    limparErro('tipoAvaliacao');
                    setRascunho((prev) => ({ ...prev, tipoAvaliacao: tipo }));
                  }}
                  className={`min-h-[34px] max-lg:min-h-[44px] px-3 text-xs font-semibold rounded-[var(--eds-shape-small)] transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--eds-button-primary)] text-[var(--eds-text-icon-inverse)]'
                      : 'text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)]'
                  }`}
                >
                  {LABELS_TIPO_AVALIACAO_UHD[tipo]}
                </button>
              );
            })}
          </div>
        </div>

        {erros.tipoAvaliacao && (
          <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
            {erros.tipoAvaliacao}
          </p>
        )}

        <div className="text-xs text-[var(--eds-text-icon-label)] flex flex-wrap items-center justify-between gap-2 eds-card-filled px-3.5 py-2.5">
          <span>
            <span className="font-semibold text-[var(--eds-text-icon-default)]">
              Procedimentos previstos:
            </span>{' '}
            {candidato.procedimentosPrevistos.map((p) => LABELS_PROCEDIMENTO[p]).join(', ')}
          </span>
          {rascunho.origemAutopreenchimento.baseadoEmReavaliacao && (
            <EdsBadge severity="info">Dados pré-carregados da avaliação anterior</EdsBadge>
          )}
        </div>
      </div>

      {/* Block 1: Voluntariedade & Contacto */}
      <fieldset className="space-y-3 pt-1">
        <legend className="text-xs font-bold uppercase tracking-wider text-[var(--eds-text-icon-label)]">
          1. Voluntariedade do Doente / Cuidador &amp; Contacto
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label
              htmlFor="aval-data-consentimento"
              className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
            >
              Data de Consentimento informado assinado
              {criteriosAdmissaoObrigatorios && (
                <span className="text-[var(--eds-text-icon-red)]"> *</span>
              )}
            </label>
            <input
              id="aval-data-consentimento"
              name="dataConsentimentoInformado"
              type="date"
              max={dataLisboa(new Date())}
              // O ecrã pode ficar aberto depois da meia-noite: atualiza o limite ao voltar ao campo.
              onFocus={(e) => {
                e.currentTarget.max = dataLisboa(new Date());
              }}
              value={rascunho.dataConsentimentoInformado}
              onChange={(e) => {
                const v = e.target.value;
                limparErro('dataConsentimentoInformado');
                setRascunho((prev) => ({ ...prev, dataConsentimentoInformado: v }));
                // Uma data futura não é um consentimento: não marca o doente como tendo consentido.
                syncValidacaoCandidato({
                  consentimentoInformado: Boolean(v) && v <= dataLisboa(new Date()),
                });
              }}
              className={`eds-input w-full min-h-[44px] px-3 py-1.5 text-xs font-mono-tabular ${
                erros.dataConsentimentoInformado ? 'eds-input-error' : ''
              }`}
            />
            {erros.dataConsentimentoInformado && (
              <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                {erros.dataConsentimentoInformado}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label
              htmlFor="aval-contacto-doente"
              className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
            >
              Contacto telefónico do doente
            </label>
            <input
              id="aval-contacto-doente"
              name="contactoDoente"
              type="tel"
              inputMode="tel"
              value={rascunho.contactoDoente}
              onChange={(e) => {
                const v = e.target.value;
                setRascunho((prev) => ({ ...prev, contactoDoente: v }));
                syncValidacaoCandidato({
                  telefoneContacto: v,
                  // Outro número volta a precisar de confirmação.
                  contactoValidado: false,
                });
                setConfirmacoes((prev) => ({ ...prev, contacto: false }));
              }}
              placeholder="Ex: 916 204 511"
              className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs font-mono-tabular"
            />
            <label className="flex items-center gap-2 min-h-[44px] text-xs text-[var(--eds-text-icon-default)] cursor-pointer">
              <input
                type="checkbox"
                checked={confirmacoes.contacto}
                disabled={!rascunho.contactoDoente.trim()}
                onChange={(e) => {
                  const contacto = e.target.checked;
                  setConfirmacoes((prev) => ({ ...prev, contacto }));
                  syncValidacaoCandidato({ contactoValidado: contacto });
                }}
                className="w-4 h-4 accent-[var(--eds-button-primary)]"
              />
              Contacto confirmado por chamada
            </label>
          </div>
        </div>
      </fieldset>

      {/* Block 2: Critérios Sociais & Cuidador */}
      <div className="pt-5 border-t border-[var(--eds-border-subtle-divider)]">
        <fieldset className="space-y-3">
          <legend className="text-xs font-bold uppercase tracking-wider text-[var(--eds-text-icon-label)] mb-3">
            2. Critérios Sociais &amp; Familiar / Cuidador
          </legend>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
              Identificação do familiar / cuidador
            </span>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--eds-text-icon-default)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rascunho.cuidadorNaoAplicavelAutonomo}
                onChange={(e) => {
                  const autonomo = e.target.checked;
                  setRascunho((prev) => ({
                    ...prev,
                    cuidadorNaoAplicavelAutonomo: autonomo,
                  }));
                  setConfirmacoes((prev) => ({ ...prev, cuidador: false }));
                  syncValidacaoCandidato({ cuidador24h: autonomo });
                }}
                className="w-4 h-4 accent-[var(--eds-button-primary)]"
              />
              Não aplicável (Se doente autónomo)
            </label>
          </div>

          {rascunho.cuidadorNaoAplicavelAutonomo ? (
            <EdsSystemNotification severity="info">
              <span className="text-xs">
                Doente assinalado como autónomo — os dados de familiar/cuidador ficam dispensados e
                esta indicação passa para Internados e para o Modo Terreno.
              </span>
            </EdsSystemNotification>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label
                  htmlFor="aval-cuidador-nome"
                  className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Nome do familiar / cuidador
                </label>
                <input
                  id="aval-cuidador-nome"
                  type="text"
                  value={rascunho.cuidadorNome}
                  onChange={(e) => {
                    const v = e.target.value;
                    setRascunho((prev) => ({ ...prev, cuidadorNome: v }));
                  }}
                  placeholder="Nome completo do cuidador"
                  className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="aval-cuidador-parentesco"
                  className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Parentesco
                </label>
                <select
                  id="aval-cuidador-parentesco"
                  value={rascunho.cuidadorParentesco}
                  onChange={(e) =>
                    setRascunho((prev) => ({
                      ...prev,
                      cuidadorParentesco: e.target.value as ParentescoCuidador | '',
                    }))
                  }
                  className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs"
                >
                  <option value="">Selecionar parentesco...</option>
                  {ORDEM_PARENTESCOS_CUIDADOR.map((p) => (
                    <option key={p} value={p}>
                      {LABELS_PARENTESCO_CUIDADOR[p]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="aval-cuidador-tel"
                  className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Telefone do cuidador
                </label>
                <input
                  id="aval-cuidador-tel"
                  type="tel"
                  inputMode="tel"
                  value={rascunho.cuidadorTelefone}
                  onChange={(e) => {
                    const v = e.target.value;
                    setRascunho((prev) => ({ ...prev, cuidadorTelefone: v }));
                  }}
                  placeholder="Telefone fixo (opcional)"
                  className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs font-mono-tabular"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="aval-cuidador-telemovel"
                  className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Telemóvel do cuidador
                </label>
                <input
                  id="aval-cuidador-telemovel"
                  type="tel"
                  inputMode="tel"
                  value={rascunho.cuidadorTelemovel}
                  onChange={(e) => {
                    const v = e.target.value;
                    setRascunho((prev) => ({ ...prev, cuidadorTelemovel: v }));
                  }}
                  placeholder="Ex: 918 440 212"
                  className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs font-mono-tabular"
                />
              </div>
            </div>
          )}

          {!rascunho.cuidadorNaoAplicavelAutonomo && (
            <label className="flex items-center gap-2 min-h-[44px] text-xs text-[var(--eds-text-icon-default)] cursor-pointer">
              <input
                type="checkbox"
                checked={confirmacoes.cuidador}
                onChange={(e) => {
                  const cuidador = e.target.checked;
                  setConfirmacoes((prev) => ({ ...prev, cuidador }));
                  syncValidacaoCandidato({ cuidador24h: cuidador });
                }}
                className="w-4 h-4 accent-[var(--eds-button-primary)]"
              />
              Cuidador disponível 24 horas, confirmado com a pessoa
            </label>
          )}

          <div className="divide-y divide-[var(--eds-border-subtle-divider)] border-t border-[var(--eds-border-subtle-divider)] mt-2">
            <SimNaoRow
              id="condicoesHabitabilidade"
              label="As condições higiénico-sanitárias básicas e de habitabilidade são adequadas para a situação clínica do doente, no domicílio (luz, água e rede de esgoto)?"
              obrigatorio={criteriosAdmissaoObrigatorios}
              valor={rascunho.condicoesHabitabilidade}
              erro={erros.condicoesHabitabilidade}
              onChange={(v) => {
                limparErro('condicoesHabitabilidade');
                setRascunho((prev) => ({ ...prev, condicoesHabitabilidade: v }));
                syncValidacaoCandidato({ condicoesHabitacao: v === 'sim' });
              }}
              justificacao={rascunho.condicoesHabitabilidadeJustificacao}
              justificacaoErro={erros.condicoesHabitabilidadeJustificacao}
              justificacaoPlaceholder="Indique que condição higiénico-sanitária ou habitacional compromete a UHD..."
              onJustificacaoChange={(v) => {
                limparErro('condicoesHabitabilidadeJustificacao');
                setRascunho((prev) => ({ ...prev, condicoesHabitabilidadeJustificacao: v }));
              }}
            />
          </div>

          {/* Preserve hospital custom checklist criteria from Direção Clínica */}
          {criteriosPersonalizados.length > 0 && (
            <div className="space-y-2 pt-2">
              <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
                Critérios adicionais da política hospitalar
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {criteriosPersonalizados.map((crit) => {
                  const checked = Boolean(confirmacoes.personalizadas[crit.id]);
                  return (
                    <label
                      key={crit.id}
                      className="flex items-center gap-2.5 px-3 py-2.5 border border-[var(--eds-border-container-selected)] bg-[var(--eds-background-selected)] rounded-[var(--eds-shape-small)] cursor-pointer hover:opacity-90"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          // Parte do que está no ecrã: dois cliques seguidos contam os dois.
                          const personalizadas = { ...confirmacoes.personalizadas, [crit.id]: !checked };
                          setConfirmacoes((prev) => ({ ...prev, personalizadas }));
                          syncValidacaoCandidato({ validacoesPersonalizadas: personalizadas });
                        }}
                        className="w-4 h-4 accent-[var(--eds-button-primary)]"
                      />
                      <span className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
                        {crit.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </fieldset>
      </div>

      {/* Block 3: Critérios Geográficos / Localização do Internamento Domiciliário */}
      <div className="pt-5 border-t border-[var(--eds-border-subtle-divider)]">
        <fieldset className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-[var(--eds-text-icon-label)]">
              3. Localização do Internamento Domiciliário (Critérios Geográficos)
            </legend>
            <div className="flex flex-wrap items-center gap-2.5 text-xs shrink-0">
              <span className="font-mono-tabular text-[var(--eds-text-icon-label)] whitespace-nowrap">
                ~{decisaoDGS.tempoConducaoMin} min ({decisaoDGS.distanciaKm.toFixed(1)} km)
              </span>
              {precisaAjustePin ? (
                <>
                  <EdsBadge severity="mid">Localização por confirmar</EdsBadge>
                  <EdsButton
                    variant="secondary"
                    size="sm"
                    onClick={() => onAbrirMapaAjustePin(candidato.id)}
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    Confirmar no mapa
                  </EdsButton>
                </>
              ) : (
                <EdsBadge severity="success">Localização validada</EdsBadge>
              )}
            </div>
          </div>

          <div className="px-3.5 py-2 eds-card-filled text-xs text-[var(--eds-text-icon-label)]">
            <span className="font-semibold text-[var(--eds-text-icon-default)]">
              Morada de registo:
            </span>{' '}
            {candidato.moradaFiscalHL7}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div id="campo-ruaAvTravessa" className="sm:col-span-8 space-y-1">
              <label
                htmlFor="aval-rua"
                className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
              >
                Rua, Av., travessa
                {criteriosAdmissaoObrigatorios && (
                  <span className="text-[var(--eds-text-icon-red)] font-bold ml-1">*</span>
                )}
              </label>
              <input
                id="aval-rua"
                name="ruaAvTravessa"
                type="text"
                value={rascunho.ruaAvTravessa}
                onChange={(e) => {
                  const v = e.target.value;
                  limparErro('ruaAvTravessa');
                  setRascunho((prev) => ({ ...prev, ruaAvTravessa: v }));
                  syncValidacaoCandidato({}, { texto: comporTextoMorada(v, rascunho.numeroAndar) });
                }}
                className={`eds-input w-full min-h-[44px] px-3 py-1.5 text-xs ${
                  erros.ruaAvTravessa ? 'eds-input-error' : ''
                }`}
              />
              {erros.ruaAvTravessa && (
                <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                  {erros.ruaAvTravessa}
                </p>
              )}
            </div>

            <div id="campo-numeroAndar" className="sm:col-span-4 space-y-1">
              <label
                htmlFor="aval-num-andar"
                className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
              >
                Nº e andar
                {criteriosAdmissaoObrigatorios && (
                  <span className="text-[var(--eds-text-icon-red)] font-bold ml-1">*</span>
                )}
              </label>
              <input
                id="aval-num-andar"
                name="numeroAndar"
                type="text"
                value={rascunho.numeroAndar}
                onChange={(e) => {
                  const v = e.target.value;
                  limparErro('numeroAndar');
                  setRascunho((prev) => ({ ...prev, numeroAndar: v }));
                  syncValidacaoCandidato({}, { texto: comporTextoMorada(rascunho.ruaAvTravessa, v) });
                }}
                placeholder="Ex: 54 4º Esq"
                className={`eds-input w-full min-h-[44px] px-3 py-1.5 text-xs ${
                  erros.numeroAndar ? 'eds-input-error' : ''
                }`}
              />
              {erros.numeroAndar && (
                <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                  {erros.numeroAndar}
                </p>
              )}
            </div>

            <div id="campo-freguesiaLocalidadeCP" className="sm:col-span-6 space-y-1">
              <label
                htmlFor="aval-freguesia"
                className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
              >
                Freguesia (localidade e CP)
                {criteriosAdmissaoObrigatorios && (
                  <span className="text-[var(--eds-text-icon-red)] font-bold ml-1">*</span>
                )}
              </label>
              <input
                id="aval-freguesia"
                name="freguesiaLocalidadeCP"
                type="text"
                value={rascunho.freguesiaLocalidadeCP}
                onChange={(e) => {
                  limparErro('freguesiaLocalidadeCP');
                  setRascunho((prev) => ({ ...prev, freguesiaLocalidadeCP: e.target.value }));
                }}
                // Só ao sair do campo: a meio da escrita ainda não se sabe o concelho.
                onBlur={(e) => {
                  const lida = lerLocalidade(e.target.value, candidato.moradaInternamento);
                  if (!lida.concelho) {
                    setErros((prev) => ({
                      ...prev,
                      freguesiaLocalidadeCP: 'Escreva também o concelho, separado por uma vírgula.',
                    }));
                    return;
                  }
                  syncValidacaoCandidato({}, lida);
                }}
                placeholder="Freguesia, Concelho, 0000-000"
                className={`eds-input w-full min-h-[44px] px-3 py-1.5 text-xs ${
                  erros.freguesiaLocalidadeCP ? 'eds-input-error' : ''
                }`}
              />
              {erros.freguesiaLocalidadeCP && (
                <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                  {erros.freguesiaLocalidadeCP}
                </p>
              )}
            </div>

            <div className="sm:col-span-6 space-y-1">
              <label
                htmlFor="aval-ponto-ref"
                className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
              >
                Ponto de referência{' '}
                <span className="text-[var(--eds-text-icon-label)] font-normal">
                  (enviado ao Terreno)
                </span>
              </label>
              <input
                id="aval-ponto-ref"
                name="pontoReferencia"
                type="text"
                value={rascunho.pontoReferencia}
                onChange={(e) =>
                  setRascunho((prev) => ({ ...prev, pontoReferencia: e.target.value }))
                }
                placeholder="Ex: Junto à farmácia / entrada lateral verde"
                className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs"
              />
            </div>
          </div>
        </fieldset>
      </div>

      {/* Block 4: Exequibilidade do Tratamento & Critérios Clínicos */}
      <div className="pt-5 border-t border-[var(--eds-border-subtle-divider)]">
        <fieldset className="space-y-2">
          <legend className="text-xs font-bold uppercase tracking-wider text-[var(--eds-text-icon-label)] mb-1">
            4. Exequibilidade do Tratamento &amp; Critérios Clínicos
          </legend>

          <div className="divide-y divide-[var(--eds-border-subtle-divider)]">
            <SimNaoRow
              id="terapeuticaDisponivel"
              label="Terapêutica disponível"
              obrigatorio={criteriosAdmissaoObrigatorios}
              valor={rascunho.terapeuticaDisponivel}
              erro={erros.terapeuticaDisponivel}
              onChange={(v) => {
                limparErro('terapeuticaDisponivel');
                setRascunho((prev) => ({ ...prev, terapeuticaDisponivel: v }));
              }}
              justificacao={rascunho.terapeuticaJustificacao}
              justificacaoErro={erros.terapeuticaJustificacao}
              justificacaoPlaceholder="Indique que fármaco ou formulação não está disponível para administração domiciliária..."
              onJustificacaoChange={(v) => {
                limparErro('terapeuticaJustificacao');
                setRascunho((prev) => ({ ...prev, terapeuticaJustificacao: v }));
              }}
            />

            <SimNaoRow
              id="mcdtsProgramados"
              label="MCDT's Programados"
              obrigatorio={criteriosAdmissaoObrigatorios}
              valor={rascunho.mcdtsProgramados}
              erro={erros.mcdtsProgramados}
              onChange={(v) => {
                limparErro('mcdtsProgramados');
                setRascunho((prev) => ({ ...prev, mcdtsProgramados: v }));
              }}
              justificacao={rascunho.mcdtsJustificacao}
              justificacaoErro={erros.mcdtsJustificacao}
              justificacaoPlaceholder="Indique que exames ou colheitas condicionam a hospitalização domiciliária..."
              onJustificacaoChange={(v) => {
                limparErro('mcdtsJustificacao');
                setRascunho((prev) => ({ ...prev, mcdtsJustificacao: v }));
              }}
            />

            <SimNaoRow
              id="articulacaoOutrasEspecialidades"
              label="Articulação programada com outras especialidades"
              obrigatorio={criteriosAdmissaoObrigatorios}
              valor={rascunho.articulacaoOutrasEspecialidades}
              erro={erros.articulacaoOutrasEspecialidades}
              onChange={(v) => {
                limparErro('articulacaoOutrasEspecialidades');
                setRascunho((prev) => ({ ...prev, articulacaoOutrasEspecialidades: v }));
              }}
              justificacao={rascunho.articulacaoJustificacao}
              justificacaoErro={erros.articulacaoJustificacao}
              justificacaoPlaceholder="Indique que especialidade ou interconsulta impede a transferência..."
              onJustificacaoChange={(v) => {
                limparErro('articulacaoJustificacao');
                setRascunho((prev) => ({ ...prev, articulacaoJustificacao: v }));
              }}
            />

            <SimNaoRow
              id="dispositivosMedicosDisponiveis"
              label="Dispositivos médicos disponíveis"
              obrigatorio={criteriosAdmissaoObrigatorios}
              valor={rascunho.dispositivosMedicosDisponiveis}
              erro={erros.dispositivosMedicosDisponiveis}
              onChange={(v) => {
                limparErro('dispositivosMedicosDisponiveis');
                setRascunho((prev) => ({ ...prev, dispositivosMedicosDisponiveis: v }));
              }}
              justificacao={rascunho.dispositivosJustificacao}
              justificacaoErro={erros.dispositivosJustificacao}
              justificacaoPlaceholder="Indique o dispositivo médico em falta (ex: bomba infusora, oxímetro, O2)..."
              onJustificacaoChange={(v) => {
                limparErro('dispositivosJustificacao');
                setRascunho((prev) => ({ ...prev, dispositivosJustificacao: v }));
              }}
            />

            <SimNaoRow
              id="estabilidadeClinica"
              label="Diagnóstico clínico que requerendo internamento apresenta estabilidade clínica"
              notaExtra={
                decisaoDGS.failedRules.some(
                  (r) => r.categoria === 'estabilidade' || r.categoria === 'diagnostico'
                )
                  ? 'Sinalizado com critérios de instabilidade ou exclusão clínica.'
                  : decisaoDGS.pendingRules.some((r) => r.categoria === 'estabilidade' && r.semDados)
                    ? sinaisEpisodio
                      ? `Últimos sinais em casa: ${resumoSinais(sinaisEpisodio)} Há análises por repetir: confirme-as antes de responder.`
                      : 'Faltam sinais vitais ou análises do SU. Confirme-os antes de responder.'
                    : sinaisEpisodio
                      ? `Últimos sinais em casa: ${resumoSinais(sinaisEpisodio)}`
                      : `Sinais vitais do SU: ${resumoSinais(candidato.sinaisVitais)}`
              }
              obrigatorio={criteriosAdmissaoObrigatorios}
              valor={rascunho.estabilidadeClinica}
              erro={erros.estabilidadeClinica}
              onChange={(v) => {
                limparErro('estabilidadeClinica');
                setRascunho((prev) => ({ ...prev, estabilidadeClinica: v }));
              }}
            />
          </div>
        </fieldset>
      </div>

      {/* Block 5: Admissão — Unidade de Hospitalização Domiciliária */}
      <div className="pt-5 border-t border-[var(--eds-border-subtle-divider)]">
        <fieldset className="space-y-4">
          <legend className="text-xs font-bold uppercase tracking-wider text-[var(--eds-text-icon-label)] mb-3">
            5. Admissão — Unidade de Hospitalização Domiciliária
          </legend>

          <div
            id="campo-admissaoUHD"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 eds-card-filled"
          >
            <div>
              <div className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Admissão UHD <span className="text-[var(--eds-text-icon-red)]">*</span>
              </div>
              <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                {rascunho.admissaoUHD === 'nao'
                  ? 'Os 9 critérios de admissão acima passaram a opcionais. Selecione os motivos oficiais abaixo.'
                  : 'Ao selecionar Sim, todos os critérios marcados com * são validados antes da admissão.'}
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label="Admissão UHD"
              className="inline-flex items-center p-1 bg-[var(--eds-background-fill-01)] border border-[var(--eds-border-default)] rounded-[var(--eds-shape-small)] shrink-0 self-start sm:self-center"
            >
              <button
                type="button"
                role="radio"
                aria-checked={rascunho.admissaoUHD === 'sim'}
                onClick={() => handleChangeAdmissao('sim')}
                className={`min-h-[44px] px-4 text-xs font-semibold rounded-[var(--eds-shape-small)] transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                  rascunho.admissaoUHD === 'sim'
                    ? 'bg-[var(--eds-status-success-border)] text-[var(--eds-status-text-icon-light)]'
                    : 'text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                Sim (Admitir)
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={rascunho.admissaoUHD === 'nao'}
                onClick={() => handleChangeAdmissao('nao')}
                className={`min-h-[44px] px-4 text-xs font-semibold rounded-[var(--eds-shape-small)] transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                  rascunho.admissaoUHD === 'nao'
                    ? 'bg-[var(--eds-status-high-fill)] text-[var(--eds-status-text-icon-light)]'
                    : 'text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                }`}
              >
                <XCircle className="w-4 h-4" aria-hidden="true" />
                Não (Não Admitir)
              </button>
            </div>
          </div>

          {erros.admissaoUHD && (
            <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
              {erros.admissaoUHD}
            </p>
          )}

          {sinaisEpisodio && rascunho.admissaoUHD === 'nao' && (
            <EdsSystemNotification severity="warning">
              <span className="text-xs">
                Este doente já está internado na UHD, por isso não pode ficar como «Não Admitido». Se o internamento
                deve terminar, registe a alta em Internados UHD. Se deve continuar apesar dos critérios, um médico
                escolhe «Sim» e justifica.
              </span>
            </EdsSystemNotification>
          )}

          {/* Branch A: Admissão = Sim -> Data de Transferência & Tipo de Transporte */}
          {rascunho.admissaoUHD === 'sim' && (
            <div className="space-y-3.5 pl-0 sm:pl-1">
              {vagasDisponiveis === 0 && (
                <EdsSystemNotification severity="error">
                  <span className="text-xs">
                    Sem vaga disponível hoje em Internados UHD. Escolha &ldquo;Não&rdquo; e assinale
                    &ldquo;Vaga em UHD não disponível&rdquo;.
                  </span>
                </EdsSystemNotification>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label
                    htmlFor="aval-data-transferencia"
                    className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Data de transferência (prevista)
                  </label>
                  <input
                    id="aval-data-transferencia"
                    type="date"
                    value={rascunho.dataTransferenciaPrevista}
                    onChange={(e) =>
                      setRascunho((prev) => ({
                        ...prev,
                        dataTransferenciaPrevista: e.target.value,
                      }))
                    }
                    className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="aval-tipo-transporte"
                    className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Tipo de transporte
                  </label>
                  <select
                    id="aval-tipo-transporte"
                    value={rascunho.tipoTransporte}
                    onChange={(e) => {
                      limparErro('outroTipoTransporte');
                      setRascunho((prev) => ({
                        ...prev,
                        tipoTransporte: e.target.value as TipoTransporteUHD | '',
                      }));
                    }}
                    className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs"
                  >
                    <option value="">Selecionar tipo de transporte...</option>
                    {ORDEM_TIPOS_TRANSPORTE_UHD.map((t) => (
                      <option key={t} value={t}>
                        {LABELS_TIPO_TRANSPORTE_UHD[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {rascunho.tipoTransporte === 'outro' && (
                <div id="campo-outroTipoTransporte" className="space-y-1">
                  <label
                    htmlFor="aval-outro-transporte"
                    className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Outro Tipo de transporte{' '}
                    <span className="text-[var(--eds-text-icon-red)]">*</span>
                  </label>
                  <input
                    id="aval-outro-transporte"
                    type="text"
                    value={rascunho.outroTipoTransporte}
                    onChange={(e) => {
                      limparErro('outroTipoTransporte');
                      setRascunho((prev) => ({ ...prev, outroTipoTransporte: e.target.value }));
                    }}
                    placeholder="Especifique o meio de transporte acordado..."
                    className={`eds-input w-full min-h-[44px] px-3 py-1.5 text-xs ${
                      erros.outroTipoTransporte ? 'eds-input-error' : ''
                    }`}
                  />
                  {erros.outroTipoTransporte && (
                    <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                      {erros.outroTipoTransporte}
                    </p>
                  )}
                </div>
              )}

              {!semExcecao && (
                <div id="campo-justificacaoExcecaoAdmissao" className="space-y-2">
                  <EdsSystemNotification
                    severity={podeAutorizarExcecao ? 'warning' : 'error'}
                    title={
                      podeAutorizarExcecao
                        ? 'Admissão por exceção: critérios não cumpridos'
                        : 'Só um médico pode admitir este doente'
                    }
                  >
                    <ul className="list-disc pl-4 space-y-0.5 text-xs">
                      {motivosExcecao.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </EdsSystemNotification>
                  {podeAutorizarExcecao && (
                    <>
                      <label
                        htmlFor="aval-justificacao-excecao"
                        className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
                      >
                        Justificação clínica da exceção{' '}
                        <span className="text-[var(--eds-text-icon-red)]">*</span>
                      </label>
                      <textarea
                        id="aval-justificacao-excecao"
                        rows={3}
                        maxLength={MAX_JUSTIFICACAO_CHARS}
                        value={rascunho.justificacaoExcecaoAdmissao}
                        onChange={(e) => {
                          limparErro('justificacaoExcecaoAdmissao');
                          setRascunho((prev) => ({
                            ...prev,
                            justificacaoExcecaoAdmissao: e.target.value,
                          }));
                        }}
                        placeholder="Fica registada com o seu nome e nº mecanográfico."
                        className={`eds-input w-full px-3 py-2 text-xs ${
                          erros.justificacaoExcecaoAdmissao ? 'eds-input-error' : ''
                        }`}
                      />
                    </>
                  )}
                  {erros.justificacaoExcecaoAdmissao && (
                    <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                      {erros.justificacaoExcecaoAdmissao}
                    </p>
                  )}
                </div>
              )}

              {equipaWhatIfNome && (
                <div className="text-xs text-[var(--eds-navigation-active)] font-semibold">
                  Equipa pré-selecionada pelo Simulador de Rota: {equipaWhatIfNome}
                </div>
              )}
            </div>
          )}

          {/* Branch B: Admissão = Não -> 11 Official HFF Non-Compliance Reasons (Multi-Select) */}
          {rascunho.admissaoUHD === 'nao' && (
            <div id="campo-motivosIncumprimento" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
                  Critérios de inclusão que não cumpre:{' '}
                  <span className="text-[var(--eds-text-icon-red)]">*</span>
                </span>
                <span className="text-xs font-mono-tabular text-[var(--eds-text-icon-label)]">
                  {contar(rascunho.motivosIncumprimento.length, 'selecionado', 'selecionados')}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {ORDEM_MOTIVOS_INCUMPRIMENTO_HFF.map((codigo) => {
                  const checked = rascunho.motivosIncumprimento.includes(codigo);
                  return (
                    <label
                      key={codigo}
                      className={`flex items-start gap-2.5 px-3 py-2.5 border rounded-[var(--eds-shape-small)] cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[var(--eds-status-high-surface)] border-[var(--eds-status-high-border)] text-[var(--eds-text-icon-default)]'
                          : 'bg-[var(--eds-background-fill-01)] border-[var(--eds-border-container-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] text-[var(--eds-text-icon-default)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleMotivo(codigo)}
                        className="mt-0.5 w-4 h-4 accent-[var(--eds-status-high-fill)]"
                      />
                      <span className="text-xs leading-snug">
                        {LABELS_MOTIVO_INCUMPRIMENTO_HFF[codigo]}
                      </span>
                    </label>
                  );
                })}
              </div>

              {erros.motivosIncumprimento && (
                <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                  {erros.motivosIncumprimento}
                </p>
              )}

              {rascunho.motivosIncumprimento.includes('outros') && (
                <div id="campo-outrosMotivosTexto" className="space-y-1">
                  <label
                    htmlFor="aval-outros-motivos"
                    className="block text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Especificar &ldquo;Outros&rdquo;{' '}
                    <span className="text-[var(--eds-text-icon-red)]">*</span>
                  </label>
                  <input
                    id="aval-outros-motivos"
                    type="text"
                    value={rascunho.outrosMotivosTexto}
                    onChange={(e) => {
                      limparErro('outrosMotivosTexto');
                      setRascunho((prev) => ({ ...prev, outrosMotivosTexto: e.target.value }));
                    }}
                    placeholder="Descreva o outro motivo de não admissão..."
                    className={`eds-input w-full min-h-[44px] px-3 py-1.5 text-xs ${
                      erros.outrosMotivosTexto ? 'eds-input-error' : ''
                    }`}
                  />
                  {erros.outrosMotivosTexto && (
                    <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                      {erros.outrosMotivosTexto}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </fieldset>
      </div>

      {/* Block 6: Observações & Avaliado por */}
      <div className="pt-5 border-t border-[var(--eds-border-subtle-divider)]">
        <fieldset className="space-y-4">
          <legend className="text-xs font-bold uppercase tracking-wider text-[var(--eds-text-icon-label)] mb-3">
            6. Observações &amp; Avaliado por
          </legend>

          <div id="campo-observacoes" className="space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="aval-observacoes"
                className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
              >
                Observações clínicas e sociais
              </label>
              <span className="text-xs font-mono-tabular text-[var(--eds-text-icon-label)]">
                {rascunho.observacoes.length} / {MAX_OBSERVACOES_AVALIACAO_CHARS}
              </span>
            </div>
            <textarea
              id="aval-observacoes"
              rows={3}
              maxLength={MAX_OBSERVACOES_AVALIACAO_CHARS}
              value={rascunho.observacoes}
              onChange={(e) => {
                limparErro('observacoes');
                setRascunho((prev) => ({ ...prev, observacoes: e.target.value }));
              }}
              placeholder="Notas relevantes para a equipa domiciliária, articulação com o SU ou motivos de reavaliação..."
              className={`eds-input w-full px-3 py-2 text-xs ${
                erros.observacoes ? 'eds-input-error' : ''
              }`}
            />
            {erros.observacoes && (
              <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                {erros.observacoes}
              </p>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
              Avaliado por
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-8 space-y-1">
                <label
                  htmlFor="aval-medico-nome"
                  className="block text-xs font-medium text-[var(--eds-text-icon-label)]"
                >
                  Médico (Nome)
                </label>
                <input
                  id="aval-medico-nome"
                  type="text"
                  value={rascunho.avaliadorMedico.nome}
                  onChange={(e) =>
                    setRascunho((prev) => ({
                      ...prev,
                      avaliadorMedico: { ...prev.avaliadorMedico, nome: e.target.value },
                    }))
                  }
                  placeholder="Ex: Dr. Tiago Mendes"
                  className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <label
                  htmlFor="aval-medico-mec"
                  className="block text-xs font-medium text-[var(--eds-text-icon-label)]"
                >
                  Nº Mec (Médico)
                </label>
                <input
                  id="aval-medico-mec"
                  type="text"
                  value={rascunho.avaliadorMedico.numeroMecanografico}
                  onChange={(e) =>
                    setRascunho((prev) => ({
                      ...prev,
                      avaliadorMedico: {
                        ...prev.avaliadorMedico,
                        numeroMecanografico: e.target.value,
                      },
                    }))
                  }
                  placeholder="Nº mecanográfico"
                  className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs font-mono-tabular"
                />
              </div>

              <div className="sm:col-span-8 space-y-1">
                <label
                  htmlFor="aval-enf-nome"
                  className="block text-xs font-medium text-[var(--eds-text-icon-label)]"
                >
                  Enfermeiro (Nome)
                </label>
                <input
                  id="aval-enf-nome"
                  type="text"
                  value={rascunho.avaliadorEnfermeiro.nome}
                  onChange={(e) =>
                    setRascunho((prev) => ({
                      ...prev,
                      avaliadorEnfermeiro: { ...prev.avaliadorEnfermeiro, nome: e.target.value },
                    }))
                  }
                  placeholder="Ex: Enf.ª Sofia Antunes"
                  className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <label
                  htmlFor="aval-enf-mec"
                  className="block text-xs font-medium text-[var(--eds-text-icon-label)]"
                >
                  Nº Mec (Enfermeiro)
                </label>
                <input
                  id="aval-enf-mec"
                  type="text"
                  value={rascunho.avaliadorEnfermeiro.numeroMecanografico}
                  onChange={(e) =>
                    setRascunho((prev) => ({
                      ...prev,
                      avaliadorEnfermeiro: {
                        ...prev.avaliadorEnfermeiro,
                        numeroMecanografico: e.target.value,
                      },
                    }))
                  }
                  placeholder="Nº mecanográfico"
                  className="eds-input w-full min-h-[44px] px-3 py-1.5 text-xs font-mono-tabular"
                />
              </div>
            </div>
          </div>
        </fieldset>
      </div>

      {/* Validation summary banner if submit attempted with missing fields */}
      {totalErros > 0 && (
        <EdsSystemNotification severity="error" title={`Falta corrigir ${contar(totalErros, 'campo', 'campos')}`}>
          <ul className="list-disc pl-4 text-xs space-y-0.5">
            {[...new Set(Object.values(erros))].map((erro) => (
              <li key={erro}>{erro}</li>
            ))}
          </ul>
        </EdsSystemNotification>
      )}

      {/* Primary Decision Action Footer */}
      <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-[var(--eds-text-icon-label)]">
          {onCancelar ? (
            <EdsButton variant="neutral" size="sm" onClick={onCancelar}>
              Cancelar reavaliação
            </EdsButton>
          ) : (
            <span>
              Avaliação UHD ·{' '}
              {LABELS_TIPO_AVALIACAO_UHD[
                (rascunho.tipoAvaliacao || 'primeira_avaliacao') as TipoAvaliacaoUHD
              ]}
            </span>
          )}
        </div>

        <EdsButton
          type="submit"
          size="touch"
          variant={rascunho.admissaoUHD === 'nao' ? 'danger' : 'primary'}
          disabled={aSubmeter}
        >
          {rascunho.admissaoUHD === 'sim'
            ? rascunho.tipoAvaliacao === 'reavaliacao'
              ? 'Confirmar e admitir na UHD'
              : 'Confirmar e admitir na UHD'
            : rascunho.admissaoUHD === 'nao'
              ? rascunho.tipoAvaliacao === 'reavaliacao'
                ? 'Registar não admissão'
                : 'Registar não admissão'
              : 'Gravar avaliação'}
        </EdsButton>
      </div>
    </form>
  );
}
