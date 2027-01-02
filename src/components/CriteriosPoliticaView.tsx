import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  History,
  LogOut,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  CriterioElegibilidade,
  EntradaAuditoriaPolitica,
  OperadorCriterio,
  PerfilUtilizador,
  PoliticaElegibilidade,
  SeveridadeCriterio,
  TipoParametroCriterio,
} from '../types/uhd';
import {
  podeEditarPoliticaElegibilidade,
  erroCriteriosPublicar,
  validarNovoCriterio,
} from '../engine/policyPermissions';
import { POLITICA_DGS_BASE } from '../engine/dgsRules';
import { EdsBadge, EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

interface CriteriosPoliticaViewProps {
  politicaAtiva: PoliticaElegibilidade;
  auditoria: EntradaAuditoriaPolitica[];
  perfilAtivo: PerfilUtilizador;
  onTerminarSessao: () => void;
  /** `policyIdBase`: política ativa sobre a qual o rascunho foi construído (o servidor recusa se entretanto mudou). */
  onPublicarPolitica: (rascunho: PoliticaElegibilidade, resumoAlteracao: string, policyIdBase: string) => Promise<boolean>;
}

const PARAMETROS_ADICIONAVEIS: {
  parametro: TipoParametroCriterio;
  label: string;
  categoria: CriterioElegibilidade['categoria'];
  operadorPadrao: OperadorCriterio;
  unidade: string;
  sugestaoValor?: number;
}[] = [
  {
    parametro: 'pcr',
    label: 'PCR sérica (mg/dL)',
    categoria: 'estabilidade',
    operadorPadrao: '<=',
    unidade: 'mg/dL',
    sugestaoValor: 15,
  },
  {
    parametro: 'idade',
    label: 'Idade do doente (anos)',
    categoria: 'idade',
    operadorPadrao: '<=',
    unidade: 'anos',
    sugestaoValor: 85,
  },
  {
    parametro: 'pas',
    label: 'Pressão arterial sistólica — PAS (mmHg)',
    categoria: 'estabilidade',
    operadorPadrao: '>=',
    unidade: 'mmHg',
    sugestaoValor: 95,
  },
  {
    parametro: 'spo2',
    label: 'Saturação O2 — SpO2 (%)',
    categoria: 'estabilidade',
    operadorPadrao: '>=',
    unidade: '%',
    sugestaoValor: 93,
  },
  {
    parametro: 'temp',
    label: 'Temperatura corporal (°C)',
    categoria: 'estabilidade',
    operadorPadrao: '<=',
    unidade: '°C',
    sugestaoValor: 38.5,
  },
  {
    parametro: 'lactato',
    label: 'Lactato sérico (mmol/L)',
    categoria: 'estabilidade',
    operadorPadrao: '<=',
    unidade: 'mmol/L',
    sugestaoValor: 2.0,
  },
  {
    parametro: 'tempo_conducao',
    label: 'Tempo de condução a partir do HFF (min)',
    categoria: 'geografia',
    operadorPadrao: '<=',
    unidade: 'min',
    sugestaoValor: 35,
  },
  {
    parametro: 'checklist_personalizado',
    label: 'Critério personalizado de checklist clínica/social',
    categoria: 'social',
    operadorPadrao: 'obrigatorio',
    unidade: '',
  },
];

export function CriteriosPoliticaView({
  politicaAtiva,
  auditoria,
  perfilAtivo,
  onTerminarSessao,
  onPublicarPolitica,
}: CriteriosPoliticaViewProps) {
  const podeEditar = podeEditarPoliticaElegibilidade(perfilAtivo);

  const [rascunho, setRascunho] = useState<PoliticaElegibilidade>(politicaAtiva);
  const [policyIdBase, setPolicyIdBase] = useState(politicaAtiva.policyId);
  const [temAlteracoes, setTemAlteracoes] = useState(false);
  const [resumoAlteracao, setResumoAlteracao] = useState('');
  const [erroFormulario, setErroFormulario] = useState<string | null>(null);

  const [novoParametro, setNovoParametro] = useState<TipoParametroCriterio>('pcr');
  const [novoLabel, setNovoLabel] = useState('');
  const [novaDescricao, setNovaDescricao] = useState('');
  const [novoOperador, setNovoOperador] = useState<OperadorCriterio>('<=');
  const [novoValorMin, setNovoValorMin] = useState('15');
  const [novoValorMax, setNovoValorMax] = useState('');
  const [novaSeveridade, setNovaSeveridade] = useState<SeveridadeCriterio>('exclusao');

  const [novoCodigoICD, setNovoCodigoICD] = useState('');
  const [novoNomeICD, setNovoNomeICD] = useState('');

  const [aPublicar, setAPublicar] = useState(false);
  const [erroPublicar, setErroPublicar] = useState<string | null>(null);
  const [erroDiagnostico, setErroDiagnostico] = useState<string | null>(null);

  // O polling entrega um objeto novo a cada 20 s: só uma política realmente diferente (nova publicação)
  // substitui o rascunho, e nunca enquanto há alterações por publicar.
  const chavePolitica = `${politicaAtiva.policyId}|${politicaAtiva.versao ?? ''}|${politicaAtiva.atualizadoEm}`;
  const chaveAplicadaRef = useRef(chavePolitica);
  useEffect(() => {
    if (temAlteracoes || chaveAplicadaRef.current === chavePolitica) return;
    chaveAplicadaRef.current = chavePolitica;
    setRascunho(politicaAtiva);
    setPolicyIdBase(politicaAtiva.policyId);
  }, [chavePolitica, temAlteracoes, politicaAtiva]);

  const atualizarRascunho = (updater: (prev: PoliticaElegibilidade) => PoliticaElegibilidade) => {
    if (!podeEditar) return;
    setRascunho((prev) => updater(prev));
    setErroPublicar(null);
    setTemAlteracoes(true);
  };

  const handleToggleCriterioAtivo = (id: string) => {
    atualizarRascunho((prev) => ({
      ...prev,
      criterios: prev.criterios.map((c) => (c.id === id ? { ...c, ativo: !c.ativo } : c)),
    }));
  };

  const handleRemoverCriterio = (id: string) => {
    atualizarRascunho((prev) => ({
      ...prev,
      criterios: prev.criterios.filter((c) => c.id !== id),
    }));
  };

  const handleAtualizarCampoCriterio = (
    id: string,
    patch: Partial<CriterioElegibilidade>
  ) => {
    atualizarRascunho((prev) => ({
      ...prev,
      criterios: prev.criterios.map((c) =>
        c.id === id ? { ...c, ...patch, origem: 'hospital' } : c
      ),
    }));
  };

  const handleSelecionarParametroNovo = (param: TipoParametroCriterio) => {
    setNovoParametro(param);
    const meta = PARAMETROS_ADICIONAVEIS.find((p) => p.parametro === param);
    if (meta) {
      setNovoOperador(meta.operadorPadrao);
      setNovoValorMin(meta.sugestaoValor !== undefined ? String(meta.sugestaoValor) : '');
      setNovoValorMax('');
    }
    setErroFormulario(null);
  };

  const handleAdicionarCriterio = (e: React.FormEvent) => {
    e.preventDefault();
    if (!podeEditar) return;

    const meta = PARAMETROS_ADICIONAVEIS.find((p) => p.parametro === novoParametro);
    const candidatoNovo: CriterioElegibilidade = {
      id: `hosp-${novoParametro}-${Date.now()}`,
      categoria: meta?.categoria ?? 'estabilidade',
      label: novoLabel.trim(),
      descricao:
        novaDescricao.trim() ||
        (novoParametro === 'checklist_personalizado'
          ? 'Critério interno da ULS Amadora/Sintra a validar pela equipa.'
          : 'Critério configurado pela Direção Clínica UHD.'),
      parametro: novoParametro,
      operador: novoParametro === 'checklist_personalizado' ? 'obrigatorio' : novoOperador,
      valorMin:
        novoParametro === 'checklist_personalizado' || novoValorMin === ''
          ? undefined
          : Number(novoValorMin),
      valorMax:
        novoOperador === 'entre' && novoValorMax !== '' ? Number(novoValorMax) : undefined,
      unidade: meta?.unidade ?? '',
      severidadeFalha: novaSeveridade,
      ativo: true,
      origem: 'hospital',
    };

    const erro = validarNovoCriterio(candidatoNovo);
    if (erro) {
      setErroFormulario(erro);
      return;
    }

    setErroFormulario(null);
    atualizarRascunho((prev) => ({
      ...prev,
      criterios: [...prev.criterios, candidatoNovo],
    }));
    setNovoLabel('');
    setNovaDescricao('');
  };

  const handleAdicionarDiagnostico = (e: React.FormEvent) => {
    e.preventDefault();
    if (!podeEditar) return;
    const codigo = novoCodigoICD.trim().toUpperCase();
    const nome = novoNomeICD.trim();
    const erro =
      !codigo || !nome
        ? 'Preencha o código e o nome do diagnóstico.'
        : rascunho.diagnosticosElegiveis.some((d) => d.codigo === codigo)
          ? `O código ${codigo} já está na lista.`
          : null;
    setErroDiagnostico(erro);
    if (erro) return;

    atualizarRascunho((prev) => ({
      ...prev,
      diagnosticosElegiveis: [...prev.diagnosticosElegiveis, { codigo, nome }],
    }));
    setNovoCodigoICD('');
    setNovoNomeICD('');
  };

  const handleRemoverDiagnostico = (codigo: string) => {
    atualizarRascunho((prev) => ({
      ...prev,
      diagnosticosElegiveis: prev.diagnosticosElegiveis.filter((d) => d.codigo !== codigo),
    }));
  };

  const handleReporBaseDGS = () => {
    if (!podeEditar) return;
    if (temAlteracoes && !window.confirm('As alterações por publicar perdem-se e voltam os critérios da norma DGS. Continuar?')) {
      return;
    }
    setErroPublicar(null);
    setRascunho(POLITICA_DGS_BASE);
    setTemAlteracoes(true);
    setResumoAlteracao('Reposição integral da norma base DGS-HD-2025.1.');
  };

  const handlePublicar = async () => {
    if (!podeEditar || aPublicar) return;
    const erro = erroCriteriosPublicar(rascunho.criterios);
    setErroPublicar(erro);
    if (erro) return;
    setAPublicar(true);
    let publicada = false;
    try {
      publicada = await onPublicarPolitica(
        rascunho,
        resumoAlteracao.trim() || 'Personalização hospitalar de critérios de elegibilidade UHD.',
        policyIdBase
      );
    } finally {
      setAPublicar(false);
    }
    if (!publicada) return;
    setResumoAlteracao('');
    setTemAlteracoes(false);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="eds-card p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">
            Critérios de Elegibilidade UHD
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--eds-text-icon-label)]">
            <span>
              <strong className="font-mono-tabular text-[var(--eds-text-icon-default)]">
                {rascunho.criterios.filter((c) => c.ativo).length}
              </strong>{' '}
              de {rascunho.criterios.length} critérios ativos
            </span>
            <span>Atualizado por: {politicaAtiva.atualizadoPor}</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
          <div className="text-xs sm:text-right">
            <div className="font-semibold text-[var(--eds-text-icon-default)]">
              {perfilAtivo.nome}
            </div>
            <div className="text-xs text-[var(--eds-text-icon-label)]">
              {perfilAtivo.cargo}
            </div>
          </div>
          {!podeEditar && (
            <EdsButton variant="neutral" size="sm" onClick={onTerminarSessao}>
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Trocar Conta
            </EdsButton>
          )}
        </div>
      </div>

      {/* Role Guard Banner */}
      {!podeEditar ? (
        <EdsSystemNotification severity="warning" title="Modo de Consulta">
          <span className="text-xs">
            Apenas a Direção Clínica UHD pode alterar ou publicar critérios de elegibilidade.
          </span>
        </EdsSystemNotification>
      ) : (
        <EdsSystemNotification
          severity="success"
          title="Edição Ativa · Direção Clínica"
          action={
            <EdsButton variant="neutral" size="sm" onClick={handleReporBaseDGS}>
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Repor Norma Base DGS
            </EdsButton>
          }
        >
          <span className="text-xs">
            As alterações publicadas atualizam imediatamente a avaliação no Radar SU.
          </span>
        </EdsSystemNotification>
      )}

      {/* Unsaved Changes Publication Bar */}
      {podeEditar && temAlteracoes && (
        <div className="eds-card p-4 border-[var(--eds-border-container-selected)] bg-[var(--eds-background-selected)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex-1 space-y-1.5">
            <div className="text-xs font-bold text-[var(--eds-navigation-active)]">
              Alterações por publicar na política clínica
            </div>
            <input
              type="text"
              value={resumoAlteracao}
              onChange={(e) => setResumoAlteracao(e.target.value)}
              placeholder="Nota de auditoria (ex: Alargar o tempo de condução em Sintra para 42 min · Ata reunião UHD)"
              aria-label="Nota de auditoria da alteração de critérios"
              className="eds-input w-full px-3 py-2 text-xs"
            />
            {erroPublicar && (
              <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                {erroPublicar}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <EdsButton
              variant="neutral"
              size="sm"
              onClick={() => {
                setRascunho(politicaAtiva);
                setPolicyIdBase(politicaAtiva.policyId);
                chaveAplicadaRef.current = chavePolitica;
                setTemAlteracoes(false);
                setErroPublicar(null);
                setResumoAlteracao('');
              }}
            >
              Descartar
            </EdsButton>
            <EdsButton variant="primary" size="sm" onClick={handlePublicar} disabled={aPublicar}>
              Publicar Nova Versão
            </EdsButton>
          </div>
        </div>
      )}

      {/* Main Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section
          aria-label="Lista de critérios de elegibilidade configuráveis"
          className="xl:col-span-7 eds-card overflow-hidden"
        >
          <div className="p-5 border-b border-[var(--eds-border-subtle-divider)] bg-[var(--eds-background-fill-03)]">
            <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
              Critérios de Elegibilidade Configurados ({rascunho.criterios.length})
            </h3>
            <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
              Altere limites, mude o impacto (Exclusão vs. Validação) ou retire critérios obsoletos.
            </p>
          </div>

          <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
            {rascunho.criterios.map((criterio) => {
              const isNumeric =
                criterio.operador === '>=' ||
                criterio.operador === '<=' ||
                criterio.operador === 'entre';

              return (
                <li
                  key={criterio.id}
                  className={`p-4 space-y-3 transition-colors ${
                    criterio.ativo
                      ? 'bg-[var(--eds-background-fill-01)]'
                      : 'bg-[var(--eds-background-fill-02)] opacity-75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                        {criterio.label}
                      </div>
                      <div className="text-xs text-[var(--eds-text-icon-label)]">
                        {criterio.descricao}
                      </div>
                      <div className="text-xs text-[var(--eds-text-icon-hint)] pt-0.5">
                        Origem: {criterio.origem === 'dgs' ? 'Norma DGS' : 'Personalizado ULS'} ·
                        Categoria: {criterio.categoria}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!podeEditar}
                        onClick={() => handleToggleCriterioAtivo(criterio.id)}
                        aria-pressed={criterio.ativo}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-[var(--eds-shape-small)] border transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                          criterio.ativo
                            ? 'bg-[var(--eds-status-success-surface)] border-[var(--eds-status-success-border)] text-[var(--eds-text-icon-green)]'
                            : 'bg-[var(--eds-background-fill-03)] border-[var(--eds-border-default)] text-[var(--eds-text-icon-label)]'
                        }`}
                      >
                        {criterio.ativo ? 'Ativo' : 'Desativado'}
                      </button>

                      <button
                        type="button"
                        disabled={!podeEditar}
                        onClick={() => handleRemoverCriterio(criterio.id)}
                        aria-label={`Retirar critério ${criterio.label}`}
                        className="p-1.5 text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-red)] hover:bg-[var(--eds-status-high-surface)] disabled:opacity-35 disabled:cursor-not-allowed rounded-[var(--eds-shape-small)] border border-[var(--eds-border-default)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Editable Thresholds & Severity */}
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                    {isNumeric && (
                      <div className="flex items-center gap-2">
                        <span className="text-[var(--eds-text-icon-label)] font-semibold">
                          Limite:
                        </span>
                        <span className="font-mono-tabular text-[var(--eds-text-icon-label)]">
                          {criterio.operador}
                        </span>
                        <input
                          type="number"
                          step={
                            criterio.parametro === 'temp' ||
                            criterio.parametro === 'lactato' ||
                            criterio.parametro === 'pcr'
                              ? '0.1'
                              : '1'
                          }
                          disabled={!podeEditar}
                          aria-label={`Valor limite para ${criterio.label}`}
                          value={criterio.valorMin ?? ''}
                          onChange={(e) =>
                            handleAtualizarCampoCriterio(criterio.id, {
                              valorMin: e.target.value === '' ? undefined : Number(e.target.value),
                            })
                          }
                          className="eds-input w-20 px-2 py-1 font-mono-tabular font-semibold"
                        />
                        {criterio.operador === 'entre' && (
                          <>
                            <span className="text-[var(--eds-text-icon-label)]">até</span>
                            <input
                              type="number"
                              disabled={!podeEditar}
                              aria-label={`Valor máximo para ${criterio.label}`}
                              value={criterio.valorMax ?? ''}
                              onChange={(e) =>
                                handleAtualizarCampoCriterio(criterio.id, {
                                  valorMax: e.target.value === '' ? undefined : Number(e.target.value),
                                })
                              }
                              className="eds-input w-20 px-2 py-1 font-mono-tabular font-semibold"
                            />
                          </>
                        )}
                        {criterio.unidade && (
                          <span className="text-[var(--eds-text-icon-label)] font-mono-tabular">
                            {criterio.unidade}
                          </span>
                        )}
                      </div>
                    )}

                    {criterio.parametro === 'concelho' && (
                      <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                        <span className="text-[var(--eds-text-icon-label)] font-semibold">
                          Concelhos:
                        </span>
                        <input
                          type="text"
                          disabled={!podeEditar}
                          aria-label="Concelhos permitidos separados por vírgula"
                          value={(criterio.valoresPermitidos ?? []).join(', ')}
                          onChange={(e) =>
                            handleAtualizarCampoCriterio(criterio.id, {
                              valoresPermitidos: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="eds-input flex-1 px-2.5 py-1"
                        />
                      </div>
                    )}

                    <label className="flex items-center gap-1.5 ml-auto">
                      <span className="text-[var(--eds-text-icon-label)]">Se falhar:</span>
                      <select
                        disabled={!podeEditar}
                        aria-label={`Severidade de falha para ${criterio.label}`}
                        value={criterio.severidadeFalha}
                        onChange={(e) =>
                          handleAtualizarCampoCriterio(criterio.id, {
                            severidadeFalha: e.target.value as SeveridadeCriterio,
                          })
                        }
                        className="eds-input px-2 py-1 text-xs font-semibold"
                      >
                        <option value="exclusao">Exclusão (Vermelho)</option>
                        <option value="validacao">Validação (Amarelo)</option>
                      </select>
                    </label>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Right Column */}
        <div className="xl:col-span-5 space-y-5">
          {/* Add New Criterion Form */}
          <section
            aria-label="Adicionar novo critério de elegibilidade"
            className="eds-card p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Adicionar Novo Critério Hospitalar
              </h3>
              <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                Crie novos limites clínicos/geográficos ou perguntas obrigatórias de checklist.
              </p>
            </div>

            <form onSubmit={handleAdicionarCriterio} className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="novo-param-select"
                  className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Parâmetro a avaliar
                </label>
                <select
                  id="novo-param-select"
                  disabled={!podeEditar}
                  value={novoParametro}
                  onChange={(e) =>
                    handleSelecionarParametroNovo(e.target.value as TipoParametroCriterio)
                  }
                  className="eds-input w-full px-3 py-2 text-xs"
                >
                  {PARAMETROS_ADICIONAVEIS.map((p) => (
                    <option key={p.parametro} value={p.parametro}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="novo-criterio-nome"
                  className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Nome do critério
                </label>
                <input
                  id="novo-criterio-nome"
                  type="text"
                  disabled={!podeEditar}
                  value={novoLabel}
                  onChange={(e) => setNovoLabel(e.target.value)}
                  placeholder={
                    novoParametro === 'checklist_personalizado'
                      ? 'Ex: Frigorífico doméstico disponível para antibiótico'
                      : 'Ex: PCR máximo para admissão direta UHD'
                  }
                  className="eds-input w-full px-3 py-2 text-xs"
                />
              </div>

              {novoParametro !== 'checklist_personalizado' && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="novo-op-select"
                      className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                    >
                      Regra
                    </label>
                    <select
                      id="novo-op-select"
                      disabled={!podeEditar}
                      value={novoOperador}
                      onChange={(e) => setNovoOperador(e.target.value as OperadorCriterio)}
                      className="eds-input w-full px-2.5 py-2 text-xs"
                    >
                      <option value="<=">Máximo (&lt;=)</option>
                      <option value=">=">Mínimo (&gt;=)</option>
                      <option value="entre">Intervalo</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="novo-val-min"
                      className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                    >
                      {novoOperador === 'entre' ? 'Mínimo' : 'Valor limite'}
                    </label>
                    <input
                      id="novo-val-min"
                      type="number"
                      step="0.1"
                      disabled={!podeEditar}
                      value={novoValorMin}
                      onChange={(e) => setNovoValorMin(e.target.value)}
                      className="eds-input w-full px-2.5 py-2 text-xs font-mono-tabular"
                    />
                  </div>

                  {novoOperador === 'entre' ? (
                    <div className="space-y-1">
                      <label
                        htmlFor="novo-val-max"
                        className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                      >
                        Máximo
                      </label>
                      <input
                        id="novo-val-max"
                        type="number"
                        step="0.1"
                        disabled={!podeEditar}
                        value={novoValorMax}
                        onChange={(e) => setNovoValorMax(e.target.value)}
                        className="eds-input w-full px-2.5 py-2 text-xs font-mono-tabular"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <label
                        htmlFor="nova-sev-select"
                        className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                      >
                        Impacto
                      </label>
                      <select
                        id="nova-sev-select"
                        disabled={!podeEditar}
                        value={novaSeveridade}
                        onChange={(e) => setNovaSeveridade(e.target.value as SeveridadeCriterio)}
                        className="eds-input w-full px-2 py-2 text-xs"
                      >
                        <option value="exclusao">Exclusão</option>
                        <option value="validacao">Validação</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="nova-desc-input"
                  className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Descrição clínica (opcional)
                </label>
                <input
                  id="nova-desc-input"
                  type="text"
                  disabled={!podeEditar}
                  value={novaDescricao}
                  onChange={(e) => setNovaDescricao(e.target.value)}
                  placeholder="Explicação mostrada no Radar SU à equipa de triagem"
                  className="eds-input w-full px-3 py-2 text-xs"
                />
              </div>

              {erroFormulario && (
                <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                  {erroFormulario}
                </p>
              )}

              <EdsButton type="submit" variant="primary" disabled={!podeEditar} className="w-full">
                <Plus className="w-4 h-4" aria-hidden="true" />
                Adicionar Critério ao Rascunho
              </EdsButton>
            </form>
          </section>

          {/* Editable ICD-10 Diagnoses List */}
          <section
            aria-label="Diagnósticos-alvo elegíveis ICD-10"
            className="eds-card p-5 space-y-3"
          >
            <div>
              <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Diagnósticos-Alvo Elegíveis ({rascunho.diagnosticosElegiveis.length})
              </h3>
              <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                Códigos ICD-10 aprovados para elegibilidade automática no Radar SU.
              </p>
            </div>

            <ul className="divide-y divide-[var(--eds-border-subtle-divider)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-small)] overflow-hidden">
              {rascunho.diagnosticosElegiveis.map((diag) => (
                <li
                  key={diag.codigo}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-[var(--eds-background-fill-01)]"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-mono-tabular font-bold text-[var(--eds-navigation-active)] mr-2">
                      {diag.codigo}
                    </span>
                    <span className="text-[var(--eds-text-icon-default)]">{diag.nome}</span>
                  </div>
                  <button
                    type="button"
                    disabled={!podeEditar}
                    onClick={() => handleRemoverDiagnostico(diag.codigo)}
                    aria-label={`Retirar diagnóstico ${diag.codigo}`}
                    className="w-8 h-8 max-sm:w-11 max-sm:h-11 inline-flex items-center justify-center text-[var(--eds-text-icon-hint)] hover:text-[var(--eds-text-icon-red)] disabled:opacity-30 disabled:cursor-not-allowed shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>

            <form onSubmit={handleAdicionarDiagnostico} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                disabled={!podeEditar}
                value={novoCodigoICD}
                onChange={(e) => setNovoCodigoICD(e.target.value)}
                placeholder="ICD (ex: M86)"
                aria-label="Código ICD-10"
                className="eds-input w-24 px-2.5 py-2 text-xs font-mono-tabular uppercase"
              />
              <input
                type="text"
                disabled={!podeEditar}
                value={novoNomeICD}
                onChange={(e) => setNovoNomeICD(e.target.value)}
                placeholder="Nome do diagnóstico"
                aria-label="Nome do diagnóstico"
                className="eds-input flex-1 min-w-0 max-sm:basis-40 px-2.5 py-2 text-xs"
              />
              <EdsButton type="submit" variant="secondary" size="sm" disabled={!podeEditar}>
                Adicionar
              </EdsButton>
            </form>
            {erroDiagnostico && (
              <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                {erroDiagnostico}
              </p>
            )}
          </section>

          {/* Governance Audit Trail */}
          <section
            aria-label="Histórico de alterações e auditoria de critérios"
            className="eds-card p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--eds-navigation-active)]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Auditoria de Alterações à Política
              </h3>
            </div>

            {auditoria.length === 0 ? (
              <p className="text-xs text-[var(--eds-text-icon-label)]">
                A utilizar a norma base DGS ({politicaAtiva.policyId}) sem alterações locais
                publicadas.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
                {auditoria.map((item) => (
                  <li key={item.id} className="py-2.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <EdsBadge severity="success" className="font-mono-tabular">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {item.versao}
                      </EdsBadge>
                      <span className="font-mono-tabular text-[var(--eds-text-icon-label)]">
                        {item.timestamp}
                      </span>
                    </div>
                    <p className="text-[var(--eds-text-icon-default)]">{item.resumoAlteracao}</p>
                    <div className="text-xs text-[var(--eds-text-icon-label)]">
                      {item.autorNome} · {item.autorCargo}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
