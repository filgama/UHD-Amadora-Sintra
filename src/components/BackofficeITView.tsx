import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Lock,
  LogOut,
  Plus,
  RotateCcw,
  Save,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wifi,
} from 'lucide-react';
import type {
  CandidatoSU,
  ConfiguracaoIntegracaoIT,
  ConflitoSync,
  EntradaAuditoriaPolitica,
  EventoClinicoLog,
  PerfilUtilizador,
  PoliticaElegibilidade,
} from '../types/uhd';
import {
  PERFIS_PILOTO,
  podeAcederBackofficeIT,
  validarConfiguracaoIT,
} from '../engine/policyPermissions';
import {
  EdsBadge,
  EdsButton,
  EdsSystemNotification,
  EdsTabs,
} from './eds/EdsPrimitives';

interface BackofficeITViewProps {
  perfilAtivo: PerfilUtilizador;
  candidatos: CandidatoSU[];
  politicaAtiva: PoliticaElegibilidade;
  auditoriaPolitica: EntradaAuditoriaPolitica[];
  eventosLog: EventoClinicoLog[];
  conflitos: ConflitoSync[];
  configuracaoIT: ConfiguracaoIntegracaoIT;
  onTerminarSessao: () => void;
  onVoltarRadar: () => void;
  onGerarHL7: () => void;
  onSimularRegressoSU: () => void;
  /** Resolve `true` quando o servidor gravou. */
  onGuardarConfiguracaoIT: (novaConfig: ConfiguracaoIntegracaoIT) => Promise<boolean>;
  /** Mostra as simulações de mensagens. */
  modoDemo: boolean;
  onReporDadosPiloto: () => void;
  onSimularAvisoTimeout: () => void;
  onBloquearSessaoAgora: () => void;
}

type BackofficeTab = 'hl7' | 'integracao' | 'rbac_sync';

export function BackofficeITView({
  perfilAtivo,
  candidatos,
  politicaAtiva,
  auditoriaPolitica,
  eventosLog,
  conflitos,
  configuracaoIT,
  onTerminarSessao,
  onVoltarRadar,
  onGerarHL7,
  onSimularRegressoSU,
  onGuardarConfiguracaoIT,
  modoDemo,
  onReporDadosPiloto,
  onSimularAvisoTimeout,
  onBloquearSessaoAgora,
}: BackofficeITViewProps) {
  const temAcessoIT = podeAcederBackofficeIT(perfilAtivo);

  const [subTab, setSubTab] = useState<BackofficeTab>('hl7');
  const [pesquisaHL7, setPesquisaHL7] = useState('');
  const [mensagemSelecionadaId, setMensagemSelecionadaId] = useState<string>(
    candidatos[0]?.id ?? ''
  );
  const [copiadoHL7, setCopiadoHL7] = useState(false);
  const [copiadoJson, setCopiadoJson] = useState(false);
  const [mostrarPreviewJson, setMostrarPreviewJson] = useState(false);
  const [confirmarReset, setConfirmarReset] = useState(false);

  const [draftConfig, setDraftConfig] = useState<ConfiguracaoIntegracaoIT>(configuracaoIT);
  const [erroConfig, setErroConfig] = useState<string | null>(null);

  const [temAlteracoesConfig, setTemAlteracoesConfig] = useState(false);
  const [aGuardarConfig, setAGuardarConfig] = useState(false);

  const editarDraftConfig = (
    alterar: (prev: ConfiguracaoIntegracaoIT) => ConfiguracaoIntegracaoIT
  ) => {
    setDraftConfig(alterar);
    setTemAlteracoesConfig(true);
  };

  // O polling entrega um objeto novo a cada 20 s: o rascunho só acompanha uma versão nova da configuração
  // quando não há alterações por guardar. Com alterações, mantém a versão de origem — se entretanto outro
  // utilizador gravou, guardar dá 409 em vez de sobrescrever.
  const versaoAplicadaRef = useRef(configuracaoIT.versao);
  useEffect(() => {
    if (temAlteracoesConfig || versaoAplicadaRef.current === configuracaoIT.versao) return;
    versaoAplicadaRef.current = configuracaoIT.versao;
    setDraftConfig(configuracaoIT);
  }, [configuracaoIT, temAlteracoesConfig]);

  const configDesatualizada =
    temAlteracoesConfig && draftConfig.versao !== configuracaoIT.versao;

  const handleDescartarConfig = () => {
    versaoAplicadaRef.current = configuracaoIT.versao;
    setDraftConfig(configuracaoIT);
    setTemAlteracoesConfig(false);
    setErroConfig(null);
  };

  const mensagensFiltradas = useMemo(() => {
    const q = pesquisaHL7.trim().toLowerCase();
    if (!q) return candidatos;
    return candidatos.filter(
      (c) =>
        c.hl7Tipo.toLowerCase().includes(q) ||
        c.processo.toLowerCase().includes(q) ||
        c.nome.toLowerCase().includes(q) ||
        c.hl7Raw.toLowerCase().includes(q)
    );
  }, [candidatos, pesquisaHL7]);

  const mensagemAtiva =
    candidatos.find((c) => c.id === mensagemSelecionadaId) ??
    mensagensFiltradas[0] ??
    candidatos[0];

  if (!temAcessoIT) {
    return (
      <div className="max-w-2xl mx-auto py-8">
        <EdsSystemNotification
          severity="warning"
          title="Acesso Restrito à Informática Hospitalar (Backoffice IT)"
        >
          <div className="space-y-4 text-sm">
            <p className="leading-relaxed">
              O perfil atual (<strong>{perfilAtivo.nome}</strong> · {perfilAtivo.cargo}) não tem
              permissão para aceder às mensagens HL7, configurações de integração ou gestão técnica.
              Esta área é exclusiva dos Serviços de Sistemas de Informação (IT).
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <EdsButton variant="primary" size="sm" onClick={onVoltarRadar}>
                Voltar ao Radar Clínico
              </EdsButton>
              <EdsButton variant="neutral" size="sm" onClick={onTerminarSessao}>
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Terminar Sessão e Entrar com Conta IT
              </EdsButton>
            </div>
          </div>
        </EdsSystemNotification>
      </div>
    );
  }

  const handleCopiarHL7 = async (raw: string) => {
    try {
      await navigator.clipboard.writeText(raw);
      setCopiadoHL7(true);
      setTimeout(() => setCopiadoHL7(false), 2000);
    } catch {
      setCopiadoHL7(false);
    }
  };

  const handleCopiarPolitica = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(politicaAtiva, null, 2));
      setCopiadoJson(true);
      setTimeout(() => setCopiadoJson(false), 2000);
    } catch {
      setCopiadoJson(false);
    }
  };

  const handleExportarPolitica = () => {
    const blob = new Blob([JSON.stringify(politicaAtiva, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${politicaAtiva.policyId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aGuardarConfig) return;
    const erro = validarConfiguracaoIT(draftConfig);
    if (erro) {
      setErroConfig(erro);
      return;
    }
    setErroConfig(null);
    const agora = new Date().toLocaleString('pt-PT', {
      timeZone: 'Europe/Lisbon',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    setAGuardarConfig(true);
    try {
      const gravado = await onGuardarConfiguracaoIT({
        ...draftConfig,
        atualizadoPor: `${perfilAtivo.nome} (IT)`,
        atualizadoEm: agora,
      });
      if (gravado) setTemAlteracoesConfig(false);
    } finally {
      setAGuardarConfig(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="eds-card p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Server className="w-5 h-5 text-[var(--eds-navigation-active)]" aria-hidden="true" />
            <h2 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">
              Backoffice IT · Integrações Hospitalares &amp; Mensagens HL7
            </h2>
          </div>
          <p className="text-xs text-[var(--eds-text-icon-label)]">
            Consola técnica exclusiva da Informática Hospitalar (ULS Amadora/Sintra). Os perfis
            clínicos não visualizam mensagens HL7 nem parâmetros de integração.
          </p>
        </div>

        {modoDemo && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <EdsButton variant="danger" size="sm" onClick={onSimularRegressoSU}>
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            Simular doente a caminho do SU
          </EdsButton>
          <EdsButton variant="primary" size="sm" onClick={onGerarHL7}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            Ingerir Mensagem HL7 (SU)
          </EdsButton>
        </div>
        )}
      </div>

      {/* Sub-navigation EDS Tabs */}
      <div className="eds-card px-2">
        <EdsTabs
          ariaLabel="Secções do Backoffice IT"
          activeId={subTab}
          onChange={setSubTab}
          className="border-b-0"
          tabs={[
            { id: 'hl7', label: 'Mensagens HL7' },
            { id: 'integracao', label: 'Integração, Rede & Motor JSON' },
            { id: 'rbac_sync', label: 'Permissões RBAC & Sync', count: eventosLog.length },
          ]}
        />
      </div>

      {/* TAB 1: HL7 Messages Monitor & Raw Inspector */}
      {subTab === 'hl7' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <section
            aria-label="Fila de mensagens HL7 ingeridas"
            className="xl:col-span-5 eds-card overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--eds-border-subtle-divider)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                  Canal Mirth Connect · Mensagens HL7 v2.5
                </h3>
                <span className="font-mono-tabular text-[11px] text-[var(--eds-text-icon-label)]">
                  {mensagensFiltradas.length} registo(s)
                </span>
              </div>

              <div className="relative">
                <Search
                  className="w-4 h-4 text-[var(--eds-text-icon-hint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={pesquisaHL7}
                  onChange={(e) => setPesquisaHL7(e.target.value)}
                  placeholder="Filtrar por ADT^A04, ORU^R01, processo ou segmento..."
                  aria-label="Pesquisar mensagens HL7"
                  className="eds-input w-full pl-9 pr-3 py-2 text-xs"
                />
              </div>
            </div>

            <ul className="divide-y divide-[var(--eds-border-subtle-divider)] max-h-[580px] overflow-y-auto">
              {mensagensFiltradas.length === 0 && (
                <li className="px-5 py-6 text-xs text-[var(--eds-text-icon-label)]">
                  {pesquisaHL7
                    ? 'Nenhuma mensagem corresponde à pesquisa.'
                    : 'As mensagens têm dados de doentes, por isso o conteúdo não é mostrado à Informática.'}
                </li>
              )}
              {mensagensFiltradas.map((msg) => {
                const selected = mensagemAtiva?.id === msg.id;
                const estadoLabel =
                  msg.estadoTriagem === 'admitido'
                    ? 'Admitido UHD'
                    : msg.estadoTriagem === 'recusado'
                      ? 'Recusado SU'
                      : 'No Radar SU';

                return (
                  <li key={msg.id}>
                    <button
                      type="button"
                      onClick={() => setMensagemSelecionadaId(msg.id)}
                      className={`w-full text-left pl-[17px] pr-5 py-4 transition-colors cursor-pointer border-l-[3px] ${
                        selected
                          ? 'bg-[var(--eds-background-selected)] border-l-[var(--eds-border-container-selected)]'
                          : 'border-l-transparent hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular text-xs font-bold text-[var(--eds-navigation-active)]">
                          {msg.hl7Tipo}
                        </span>
                        <span className="font-mono-tabular text-xs text-[var(--eds-text-icon-label)]">
                          {msg.hl7Timestamp}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-[var(--eds-text-icon-default)] mt-1 truncate">
                        {msg.processo} · {msg.nome}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1.5 text-xs text-[var(--eds-text-icon-label)]">
                        <span className="truncate">{msg.moradaInternamento.freguesia}</span>
                        <EdsBadge severity="neutral">{estadoLabel}</EdsBadge>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section
            aria-label="Inspetor técnico de mensagem HL7"
            className="xl:col-span-7 eds-card p-6 space-y-5"
          >
            {!mensagemAtiva ? (
              <div className="py-16 text-center text-sm text-[var(--eds-text-icon-label)]">
                Selecione uma mensagem HL7 na lista para inspecionar o payload bruto.
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[var(--eds-border-subtle-divider)]">
                  <div>
                    <div className="flex items-center gap-2 font-mono-tabular text-xs text-[var(--eds-navigation-active)] font-bold">
                      <Terminal className="w-4 h-4" aria-hidden="true" />
                      <span>{mensagemAtiva.hl7Tipo}</span>
                      <span aria-hidden="true">·</span>
                      <span>{mensagemAtiva.processo}</span>
                    </div>
                    <h3 className="text-base font-bold text-[var(--eds-text-icon-default)] mt-1">
                      {mensagemAtiva.nome} ({mensagemAtiva.codigoDiagnostico})
                    </h3>
                    <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                      Recebida às {mensagemAtiva.hl7Timestamp} via canal{' '}
                      <span className="font-mono-tabular">{configuracaoIT.endpointMirthMLLP}</span>
                    </p>
                  </div>

                  <EdsButton
                    variant="neutral"
                    size="sm"
                    onClick={() => handleCopiarHL7(mensagemAtiva.hl7Raw)}
                  >
                    {copiadoHL7 ? (
                      <Check
                        className="w-3.5 h-3.5 text-[var(--eds-text-icon-green)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    {copiadoHL7 ? 'HL7 Copiado' : 'Copiar Payload HL7'}
                  </EdsButton>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
                    Payload Bruto HL7 v2.5 (MSH / PID / DG1)
                  </div>
                  <pre className="p-4 bg-[var(--eds-color-gray-975)] text-[var(--eds-color-gray-100)] border border-[var(--eds-border-subtle-divider)] text-xs font-code rounded-[var(--eds-shape-medium)] whitespace-pre-wrap break-all leading-relaxed">
                    {mensagemAtiva.hl7Raw}
                  </pre>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="eds-card-filled p-3.5 space-y-1">
                    <div className="font-semibold text-[var(--eds-text-icon-label)]">
                      Segmento PID-11 (Morada Fiscal Bruta)
                    </div>
                    <div className="text-[var(--eds-text-icon-default)]">
                      {mensagemAtiva.moradaFiscalHL7}
                    </div>
                  </div>

                  <div className="eds-card-filled p-3.5 space-y-1">
                    <div className="font-semibold text-[var(--eds-text-icon-label)]">
                      Geocoding Photon (OSM Local)
                    </div>
                    <div className="font-mono-tabular text-[var(--eds-text-icon-default)]">
                      {mensagemAtiva.moradaInternamento.coords.lat.toFixed(5)},{' '}
                      {mensagemAtiva.moradaInternamento.coords.lon.toFixed(5)}
                    </div>
                    <div>
                      <EdsBadge
                        severity={
                          mensagemAtiva.moradaInternamento.confiancaGeocoder === 'alta' ||
                          mensagemAtiva.moradaInternamento.pinConfirmadoManualmente
                            ? 'success'
                            : 'mid'
                        }
                      >
                        Confiança: {mensagemAtiva.moradaInternamento.confiancaGeocoder}
                        {mensagemAtiva.moradaInternamento.pinConfirmadoManualmente
                          ? ' (Pin confirmado manualmente)'
                          : ''}
                      </EdsBadge>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Integration Endpoints, JSON Policy Export & Pilot Reset */}
      {subTab === 'integracao' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <section
            aria-label="Configuração de endpoints e parâmetros técnicos"
            className="xl:col-span-7 eds-card p-6 space-y-5"
          >
            <div>
              <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Endpoints On-Premise &amp; Parâmetros Técnicos
              </h3>
              <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                Configuração da infraestrutura interna da ULS (Mirth Connect, VROOM/OSRM, Photon e
                higiene de cache RGPD).
              </p>
            </div>

            <form onSubmit={handleSubmitConfig} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-3 border-b border-[var(--eds-border-subtle-divider)]">
                <div className="space-y-1">
                  <label
                    htmlFor="it-ad-dominio"
                    className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Domínio Active Directory (AD)
                  </label>
                  <input
                    id="it-ad-dominio"
                    type="text"
                    value={draftConfig.dominioAD}
                    onChange={(e) =>
                      editarDraftConfig((prev) => ({ ...prev, dominioAD: e.target.value }))
                    }
                    className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="it-ad-endpoint"
                    className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Endpoint LDAPS / OIDC (SSO Hospitalar)
                  </label>
                  <input
                    id="it-ad-endpoint"
                    type="text"
                    value={draftConfig.endpointAD}
                    onChange={(e) =>
                      editarDraftConfig((prev) => ({ ...prev, endpointAD: e.target.value }))
                    }
                    className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="it-ad-grupo-dir"
                    className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Grupo AD · Direção Clínica (Edita Critérios)
                  </label>
                  <input
                    id="it-ad-grupo-dir"
                    type="text"
                    value={draftConfig.grupoADDirecaoClinica}
                    onChange={(e) =>
                      editarDraftConfig((prev) => ({
                        ...prev,
                        grupoADDirecaoClinica: e.target.value,
                      }))
                    }
                    className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="it-ad-grupo-it"
                    className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Grupo AD · Informática Hospitalar (Backoffice IT)
                  </label>
                  <input
                    id="it-ad-grupo-it"
                    type="text"
                    value={draftConfig.grupoADInformaticaIT}
                    onChange={(e) =>
                      editarDraftConfig((prev) => ({
                        ...prev,
                        grupoADInformaticaIT: e.target.value,
                      }))
                    }
                    className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="it-mirth-endpoint"
                  className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Canal Mirth Connect (HL7 MLLP)
                </label>
                <input
                  id="it-mirth-endpoint"
                  type="text"
                  value={draftConfig.endpointMirthMLLP}
                  onChange={(e) =>
                    editarDraftConfig((prev) => ({ ...prev, endpointMirthMLLP: e.target.value }))
                  }
                  className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="it-vroom-endpoint"
                  className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Motor de Otimização de Rotas (VROOM / OSRM Local)
                </label>
                <input
                  id="it-vroom-endpoint"
                  type="text"
                  value={draftConfig.endpointMotorRotas}
                  onChange={(e) =>
                    editarDraftConfig((prev) => ({ ...prev, endpointMotorRotas: e.target.value }))
                  }
                  className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="it-photon-endpoint"
                  className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                >
                  Serviço de Geocoding Self-Hosted (Photon OSM)
                </label>
                <input
                  id="it-photon-endpoint"
                  type="text"
                  value={draftConfig.endpointGeocoderPhoton}
                  onChange={(e) =>
                    editarDraftConfig((prev) => ({
                      ...prev,
                      endpointGeocoderPhoton: e.target.value,
                    }))
                  }
                  className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label
                    htmlFor="it-geofence-raio"
                    className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Tolerância Geofence GPS (metros)
                  </label>
                  <input
                    id="it-geofence-raio"
                    type="number"
                    min={50}
                    max={500}
                    value={draftConfig.raioGeofenceMetros}
                    onChange={(e) =>
                      editarDraftConfig((prev) => ({
                        ...prev,
                        raioGeofenceMetros: Number(e.target.value),
                      }))
                    }
                    className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="it-retencao-cache"
                    className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Retenção Máx. Cache Offline RGPD (horas)
                  </label>
                  <input
                    id="it-retencao-cache"
                    type="number"
                    min={1}
                    max={72}
                    value={draftConfig.retencaoCacheHoras}
                    onChange={(e) =>
                      editarDraftConfig((prev) => ({
                        ...prev,
                        retencaoCacheHoras: Number(e.target.value),
                      }))
                    }
                    className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
              </div>

              {/* Session Timeout Policy Section */}
              <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)] space-y-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--eds-text-icon-default)]">
                    <Clock className="w-3.5 h-3.5 text-[var(--eds-navigation-active)]" aria-hidden="true" />
                    Política de Session Timeout por Inatividade (RGPD)
                  </div>
                  <p className="text-[11px] text-[var(--eds-text-icon-label)] mt-0.5">
                    Define o tempo máximo sem interação antes do bloqueio com preservação de
                    formulários em curso. Aplicado imediatamente após gravação.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="it-timeout-clinico"
                      className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                    >
                      Command Center · Perfis Clínicos (min)
                    </label>
                    <input
                      id="it-timeout-clinico"
                      type="number"
                      min={5}
                      max={120}
                      value={draftConfig.timeoutClinicoMinutos}
                      onChange={(e) =>
                        editarDraftConfig((prev) => ({
                          ...prev,
                          timeoutClinicoMinutos: Number(e.target.value),
                        }))
                      }
                      className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                    />
                    <span className="text-[11px] text-[var(--eds-text-icon-hint)]">
                      Limites seguros: 5–120 min
                    </span>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="it-timeout-it"
                      className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                    >
                      Backoffice IT · Perfil Privilegiado (min)
                    </label>
                    <input
                      id="it-timeout-it"
                      type="number"
                      min={5}
                      max={60}
                      value={draftConfig.timeoutBackofficeITMinutos}
                      onChange={(e) =>
                        editarDraftConfig((prev) => ({
                          ...prev,
                          timeoutBackofficeITMinutos: Number(e.target.value),
                        }))
                      }
                      className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                    />
                    <span className="text-[11px] text-[var(--eds-text-icon-hint)]">
                      Limites seguros: 5–60 min
                    </span>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="it-timeout-terreno"
                      className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                    >
                      Modo Terreno · Bloqueio PIN Local (min)
                    </label>
                    <input
                      id="it-timeout-terreno"
                      type="number"
                      min={5}
                      max={60}
                      value={draftConfig.timeoutTerrenoPinMinutos}
                      onChange={(e) =>
                        editarDraftConfig((prev) => ({
                          ...prev,
                          timeoutTerrenoPinMinutos: Number(e.target.value),
                        }))
                      }
                      className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                    />
                    <span className="text-[11px] text-[var(--eds-text-icon-hint)]">
                      Desbloqueio offline por PIN · 5–60 min
                    </span>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="it-timeout-aviso"
                      className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                    >
                      Aviso Prévio com Contagem (segundos)
                    </label>
                    <input
                      id="it-timeout-aviso"
                      type="number"
                      min={15}
                      max={180}
                      value={draftConfig.avisoPreTimeoutSegundos}
                      onChange={(e) =>
                        editarDraftConfig((prev) => ({
                          ...prev,
                          avisoPreTimeoutSegundos: Number(e.target.value),
                        }))
                      }
                      className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                    />
                    <span className="text-[11px] text-[var(--eds-text-icon-hint)]">
                      Limites seguros: 15–180 s
                    </span>
                  </div>
                </div>
              </div>

              {/* HFF Hospital Network Detection & Auto-Sync Section */}
              <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)] space-y-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--eds-text-icon-default)]">
                    <Wifi className="w-3.5 h-3.5 text-[var(--eds-navigation-active)]" aria-hidden="true" />
                    Deteção de Rede HFF &amp; Sincronização Automática
                  </div>
                  <p className="text-[11px] text-[var(--eds-text-icon-label)] mt-0.5">
                    Sincroniza automaticamente os registos do terreno ao detetar o endpoint interno
                    do hospital (Wi-Fi/VPN) e avisa por GPS ao entrar no perímetro do HFF.
                  </p>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="it-health-hff"
                    className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                  >
                    Endpoint Health-Check da Rede Interna ULS (HTTPS/HTTP)
                  </label>
                  <input
                    id="it-health-hff"
                    type="url"
                    value={draftConfig.endpointHealthRedeHFF}
                    onChange={(e) =>
                      editarDraftConfig((prev) => ({
                        ...prev,
                        endpointHealthRedeHFF: e.target.value,
                      }))
                    }
                    className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="it-raio-hff"
                      className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                    >
                      Raio Geofence do Hospital HFF (metros)
                    </label>
                    <input
                      id="it-raio-hff"
                      type="number"
                      min={100}
                      max={1000}
                      value={draftConfig.raioGeofenceHospitalMetros}
                      onChange={(e) =>
                        editarDraftConfig((prev) => ({
                          ...prev,
                          raioGeofenceHospitalMetros: Number(e.target.value),
                        }))
                      }
                      className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                    />
                    <span className="text-[11px] text-[var(--eds-text-icon-hint)]">
                      Aviso proativo GPS · 100–1000 m
                    </span>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="it-intervalo-check"
                      className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                    >
                      Intervalo de Verificação de Rede (segundos)
                    </label>
                    <input
                      id="it-intervalo-check"
                      type="number"
                      min={10}
                      max={300}
                      value={draftConfig.intervaloCheckRedeSegundos}
                      onChange={(e) =>
                        editarDraftConfig((prev) => ({
                          ...prev,
                          intervaloCheckRedeSegundos: Number(e.target.value),
                        }))
                      }
                      className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                    />
                    <span className="text-[11px] text-[var(--eds-text-icon-hint)]">
                      Limites seguros: 10–300 s
                    </span>
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="it-telefone-coordenacao"
                      className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
                    >
                      Telefone da Coordenação (24 horas)
                    </label>
                    <input
                      id="it-telefone-coordenacao"
                      type="tel"
                      maxLength={20}
                      value={draftConfig.telefoneCoordenacao}
                      onChange={(e) =>
                        editarDraftConfig((prev) => ({ ...prev, telefoneCoordenacao: e.target.value }))
                      }
                      className="eds-input w-full px-3 py-2 text-xs font-mono-tabular"
                    />
                    <span className="text-[11px] text-[var(--eds-text-icon-hint)]">
                      Aparece à equipa quando há um alerta por enviar e no plano se piorar
                    </span>
                  </div>
                </div>

                <label
                  htmlFor="it-auto-sync-hff"
                  className="flex items-start gap-2.5 p-3 eds-card-filled cursor-pointer"
                >
                  <input
                    id="it-auto-sync-hff"
                    type="checkbox"
                    checked={draftConfig.sincronizacaoAutomaticaRedeHFF}
                    onChange={(e) =>
                      editarDraftConfig((prev) => ({
                        ...prev,
                        sincronizacaoAutomaticaRedeHFF: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 accent-[var(--eds-button-primary)]"
                  />
                  <span className="text-xs text-[var(--eds-text-icon-label)] leading-relaxed">
                    <strong className="text-[var(--eds-text-icon-default)]">
                      Sincronização automática ativa na rede HFF
                    </strong>{' '}
                    — envia imediatamente os registos sem conflito e alerta a equipa caso existam
                    alterações de prescrição no servidor.
                  </span>
                </label>
              </div>

              {erroConfig && (
                <p role="alert" className="text-xs font-semibold text-[var(--eds-input-error-text)]">
                  {erroConfig}
                </p>
              )}

              {configDesatualizada && (
                <EdsSystemNotification severity="warning">
                  Outro utilizador gravou entretanto a configuração (versão {configuracaoIT.versao}). Descarte as
                  suas alterações para continuar a partir da versão atual.
                </EdsSystemNotification>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--eds-border-subtle-divider)]">
                <span className="text-[11px] text-[var(--eds-text-icon-label)]">
                  Última gravação: {configuracaoIT.atualizadoPor} ({configuracaoIT.atualizadoEm})
                </span>
                <div className="flex items-center gap-2">
                  {temAlteracoesConfig && (
                    <EdsButton variant="neutral" size="sm" onClick={handleDescartarConfig}>
                      Descartar alterações
                    </EdsButton>
                  )}
                  <EdsButton type="submit" variant="primary" size="sm" disabled={aGuardarConfig}>
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    Guardar Configuração Técnica
                  </EdsButton>
                </div>
              </div>
            </form>
          </section>

          {/* Right: Policy JSON Export & Environment Reset */}
          <div className="xl:col-span-5 space-y-5">
            <section
              aria-label="Exportação JSON do motor de regras"
              className="eds-card p-5 space-y-4"
            >
              <div>
                <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                  Esquema JSON do Motor de Regras (ZEN Engine)
                </h3>
                <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                  Versão publicada pela Direção Clínica:{' '}
                  <span className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                    {politicaAtiva.policyId}
                  </span>{' '}
                  ({politicaAtiva.criterios.length} regras)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <EdsButton variant="neutral" size="sm" onClick={handleCopiarPolitica}>
                  {copiadoJson ? (
                    <Check
                      className="w-3.5 h-3.5 text-[var(--eds-text-icon-green)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {copiadoJson ? 'JSON Copiado' : 'Copiar Política JSON'}
                </EdsButton>
                <EdsButton variant="primary" size="sm" onClick={handleExportarPolitica}>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Descarregar JSON
                </EdsButton>
                <EdsButton
                  variant="ghost"
                  size="sm"
                  onClick={() => setMostrarPreviewJson((v) => !v)}
                >
                  {mostrarPreviewJson ? 'Ocultar JSON' : 'Pré-visualizar JSON'}
                </EdsButton>
              </div>

              {mostrarPreviewJson && (
                <pre className="p-3.5 bg-[var(--eds-color-gray-975)] text-[var(--eds-color-gray-100)] border border-[var(--eds-border-subtle-divider)] text-[11px] font-code rounded-[var(--eds-shape-medium)] max-h-64 overflow-auto leading-relaxed">
                  {JSON.stringify(politicaAtiva, null, 2)}
                </pre>
              )}
            </section>

            <section
              aria-label="Validação de bloqueio por inatividade"
              className="eds-card p-5 space-y-3"
            >
              <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--eds-text-icon-default)]">
                <Clock className="w-4 h-4 text-[var(--eds-navigation-active)]" aria-hidden="true" />
                Validação de Session Timeout
              </div>
              <p className="text-xs text-[var(--eds-text-icon-label)]">
                Teste o aviso prévio de{' '}
                <span className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                  {configuracaoIT.avisoPreTimeoutSegundos}s
                </span>{' '}
                ou ative imediatamente a cortina de bloqueio RGPD sem aguardar pelo temporizador.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <EdsButton variant="secondary" size="sm" onClick={onSimularAvisoTimeout}>
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  Simular Aviso ({configuracaoIT.avisoPreTimeoutSegundos}s)
                </EdsButton>
                <EdsButton variant="neutral" size="sm" onClick={onBloquearSessaoAgora}>
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Bloquear Sessão Agora
                </EdsButton>
              </div>
            </section>

            <section
              aria-label="Manutenção do ambiente de piloto"
              className="eds-card p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Manutenção do Ambiente de Piloto
              </h3>
              <p className="text-xs text-[var(--eds-text-icon-label)]">
                Repõe os episódios, mensagens HL7 sintéticas e fila offline para o estado inicial de
                demonstração.
              </p>

              {!confirmarReset ? (
                <EdsButton
                  variant="tertiary"
                  size="sm"
                  onClick={() => setConfirmarReset(true)}
                  className="!text-[var(--eds-text-icon-red)] !border-[var(--eds-status-high-border)]"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Repor Dados Sintéticos do Piloto
                </EdsButton>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <EdsButton
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      onReporDadosPiloto();
                      setConfirmarReset(false);
                    }}
                  >
                    Confirmar Reposição Completa
                  </EdsButton>
                  <EdsButton
                    variant="neutral"
                    size="sm"
                    onClick={() => setConfirmarReset(false)}
                  >
                    Cancelar
                  </EdsButton>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: RBAC Matrix & Offline Sync Event Diagnostics */}
      {subTab === 'rbac_sync' && (
        <div className="space-y-5">
          <section
            aria-label="Matriz de permissões RBAC por perfil"
            className="eds-card overflow-hidden"
          >
            <div className="p-5 border-b border-[var(--eds-border-subtle-divider)] bg-[var(--eds-background-fill-03)]">
              <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Matriz de Perfis &amp; Controlo de Acessos (RBAC)
              </h3>
              <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                Separação estrita de funções: equipa clínica foca-se no doente, Direção Clínica gere
                critérios e Informática Hospitalar gere integrações e HL7.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="eds-table">
                <thead>
                  <tr>
                    <th>Conta AD / Utilizador</th>
                    <th>Grupo de Segurança AD</th>
                    <th>Critérios de Elegibilidade</th>
                    <th>Backoffice IT &amp; HL7</th>
                    <th>Timeout Inatividade</th>
                    <th className="!text-right">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {PERFIS_PILOTO.map((p) => {
                    const isCurrent = p.id === perfilAtivo.id;
                    const grupoPrincipal = p.gruposAD[p.gruposAD.length - 1];
                    const timeoutResumo = p.podeAcederBackoffice
                      ? `${configuracaoIT.timeoutBackofficeITMinutos} min (AD)`
                      : `${configuracaoIT.timeoutClinicoMinutos} min · ${configuracaoIT.timeoutTerrenoPinMinutos} min (PIN)`;
                    return (
                      <tr
                        key={p.id}
                        className={isCurrent ? 'bg-[var(--eds-background-selected)]' : ''}
                      >
                        <td>
                          <div className="font-semibold text-[var(--eds-text-icon-default)]">
                            {p.nome}
                          </div>
                          <div className="font-mono-tabular text-[11px] text-[var(--eds-text-icon-label)] mt-0.5">
                            {p.upn}
                          </div>
                        </td>
                        <td className="font-mono-tabular text-xs text-[var(--eds-text-icon-label)]">
                          {grupoPrincipal.split(',')[0]}
                        </td>
                        <td>
                          {p.podeEditarPolitica ? (
                            <EdsBadge severity="success">
                              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              Editar &amp; Publicar
                            </EdsBadge>
                          ) : (
                            <span className="text-xs text-[var(--eds-text-icon-label)]">
                              Só leitura
                            </span>
                          )}
                        </td>
                        <td>
                          {p.podeAcederBackoffice ? (
                            <EdsBadge severity="info">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Administrador IT
                            </EdsBadge>
                          ) : (
                            <span className="text-xs text-[var(--eds-text-icon-hint)]">
                              Oculto / Bloqueado
                            </span>
                          )}
                        </td>
                        <td className="font-mono-tabular text-xs text-[var(--eds-text-icon-default)] whitespace-nowrap">
                          {timeoutResumo}
                        </td>
                        <td className="text-right">
                          {isCurrent ? (
                            <EdsBadge severity="info">Sessão Ativa</EdsBadge>
                          ) : (
                            <span className="text-xs text-[var(--eds-text-icon-hint)]">
                              Via Login AD
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section
              aria-label="Registo técnico de sincronização offline"
              className="eds-card p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                  Fila de Eventos Offline (Append-Only)
                </h3>
                <span className="font-mono-tabular text-xs text-[var(--eds-text-icon-label)]">
                  {eventosLog.length} evento(s) · {conflitos.filter((c) => !c.resolvido).length}{' '}
                  conflito(s)
                </span>
              </div>

              {eventosLog.length === 0 ? (
                <p className="text-xs text-[var(--eds-text-icon-label)]">
                  Sem eventos de terreno registados nesta sessão.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--eds-border-subtle-divider)] max-h-64 overflow-y-auto text-xs">
                  {eventosLog.slice(0, 10).map((ev) => (
                    <li key={ev.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                          {ev.tipo} · {ev.timestamp}
                        </div>
                        <div className="text-[var(--eds-text-icon-label)] truncate">
                          {ev.resumo}
                        </div>
                      </div>
                      <EdsBadge severity={ev.sincronizado ? 'success' : 'mid'}>
                        {ev.sincronizado ? 'Sincronizado' : 'Pendente'}
                      </EdsBadge>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section
              aria-label="Auditoria de versões de política clínica"
              className="eds-card p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
                Auditoria de Publicações da Política Clínica
              </h3>
              {auditoriaPolitica.length === 0 ? (
                <p className="text-xs text-[var(--eds-text-icon-label)]">
                  Nenhuma publicação local efetuada além da norma base ({politicaAtiva.policyId}).
                </p>
              ) : (
                <ul className="divide-y divide-[var(--eds-border-subtle-divider)] max-h-64 overflow-y-auto text-xs">
                  {auditoriaPolitica.map((a) => (
                    <li key={a.id} className="py-2.5 space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono-tabular font-semibold text-[var(--eds-text-icon-default)]">
                          {a.versao}
                        </span>
                        <span className="font-mono-tabular text-[var(--eds-text-icon-label)]">
                          {a.timestamp}
                        </span>
                      </div>
                      <div className="text-[var(--eds-text-icon-default)]">{a.resumoAlteracao}</div>
                      <div className="text-[11px] text-[var(--eds-text-icon-label)]">
                        {a.autorNome}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
