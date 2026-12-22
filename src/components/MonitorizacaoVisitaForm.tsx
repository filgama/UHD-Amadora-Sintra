import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Phone,
  Stethoscope,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  EpisodioUHD,
  EquipaMonitorizacaoSlots,
  EquipaTurno,
  EscalaoDeslocacaoHFF,
  NivelPrevencaoHFF,
  OrigemAvaliacaoTelefonica,
  PerfilUtilizador,
  RascunhoMonitorizacaoVisita,
  RegistoMonitorizacaoVisita,
  SlotProfissionalHFF,
  TipoEquipaAvaliacao,
  TipoVisitaPresencial,
  ResultadoEnvio,
} from '../types/uhd';
import {
  DIRETORIO_PROFISSIONAIS_UHD,
  gerarRascunhoMonitorizacao,
  horaFormatadaHHMM,
  inferirTipoEquipaAvaliacao,
  LABELS_ESCALAO_DESLOCACAO,
  LABELS_NIVEL_PREVENCAO,
  LABELS_ORIGEM_TELEFONICA,
  LABELS_TIPO_EQUIPA,
  LABELS_TIPO_VISITA_PRESENCIAL,
  listarProfissionaisPreenchidos,
  MAX_OBSERVACOES_MONITORIZACAO,
  ORDEM_ESCALOES_DESLOCACAO,
  SLOTS_PROFISSIONAIS_HFF,
  validarRascunhoMonitorizacao,
} from '../engine/visitMonitoring';
import { dataHoraLisboa } from '../dominio/comandos/tempo';
import { EdsBadge, EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

interface MonitorizacaoVisitaFormProps {
  contexto: 'terreno' | 'camas_virtuais';
  episodio: EpisodioUHD;
  perfilAtivo: PerfilUtilizador;
  equipaTurno?: EquipaTurno;
  fatorTransito?: number;
  modoAviao?: boolean;
  notaSugerida?: string;
  /** Resolve com o resultado do envio; o formulário só confirma a gravação quando não falhou. */
  onSubmeter: (registo: RegistoMonitorizacaoVisita) => Promise<ResultadoEnvio>;
  onCancelar?: () => void;
  /** O episódio já não aceita registos: o que está escrito fica visível, sem gravar. */
  bloqueado?: boolean;
  /** Rascunho guardado por quem mostra o formulário, para o que está escrito resistir a mudar de ecrã. */
  rascunhoInicial?: RascunhoMonitorizacaoVisita;
  /** Cada alteração; `null` quando ficou gravado. */
  onRascunho?: (rascunho: RascunhoMonitorizacaoVisita | null) => void;
}

export function MonitorizacaoVisitaForm({
  contexto,
  episodio,
  perfilAtivo,
  equipaTurno,
  fatorTransito = 1.1,
  modoAviao = false,
  notaSugerida = '',
  onSubmeter,
  onCancelar,
  bloqueado = false,
  rascunhoInicial,
  onRascunho,
}: MonitorizacaoVisitaFormProps) {
  const gerarNovo = () =>
    gerarRascunhoMonitorizacao({
      contexto,
      episodio,
      perfilAtivo,
      equipaTurno,
      fatorTransito,
      notaInicial: notaSugerida,
    });
  const [rascunho, preencherRascunho] = useState<RascunhoMonitorizacaoVisita>(() => rascunhoInicial ?? gerarNovo());
  /** Só conta como rascunho o que o utilizador mudou, não o que a app preencheu. */
  const editadoRef = useRef(rascunhoInicial !== undefined);
  const setRascunho: typeof preencherRascunho = (valor) => {
    editadoRef.current = true;
    preencherRascunho(valor);
  };

  const [tipoEquipaPresManual, setTipoEquipaPresManual] = useState(false);
  const [tipoEquipaTelManual, setTipoEquipaTelManual] = useState(false);
  const [mostrarTodosPres, setMostrarTodosPres] = useState(false);
  const [mostrarTodosTel, setMostrarTodosTel] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const [errosPorCampo, setErrosPorCampo] = useState<Record<string, string>>({});
  const [ultimoGuardado, setUltimoGuardado] = useState<string | null>(null);
  const [aSubmeter, setASubmeter] = useState(false);

  const limparErroCampo = (campo: string) => {
    setErrosPorCampo((prev) => {
      if (!prev[campo]) return prev;
      const next = { ...prev };
      delete next[campo];
      if (Object.keys(next).length === 0) {
        setErros([]);
      }
      return next;
    });
  };

  // O rascunho já abre com a chegada e a visita não programada: estes efeitos servem só para o que mudar depois.
  const chegadaVistaRef = useRef(episodio.checkInAt);
  useEffect(() => {
    if (!episodio.checkInAt || episodio.checkInAt === chegadaVistaRef.current) return;
    chegadaVistaRef.current = episodio.checkInAt;
    preencherRascunho((prev) => ({
      ...prev,
      presencial: {
        ...prev.presencial,
        chegadaHora: episodio.checkInAt!,
      },
      origemAutopreenchimento: {
        ...prev.origemAutopreenchimento,
        chegada: `Hora da chegada registada (${episodio.checkInModo === 'gps_geofence' ? 'GPS' : 'manual'})`,
      },
    }));
  }, [episodio.checkInAt, episodio.checkInModo]);

  const naoProgramadaVistaRef = useRef(episodio.visitaNaoProgramadaPendente);
  useEffect(() => {
    if (episodio.visitaNaoProgramadaPendente === naoProgramadaVistaRef.current) return;
    naoProgramadaVistaRef.current = episodio.visitaNaoProgramadaPendente;
    if (!episodio.visitaNaoProgramadaPendente) return;
    preencherRascunho((prev) => ({
      ...prev,
      presencial: {
        ...prev.presencial,
        modalidade: 'nao_programada',
      },
    }));
  }, [episodio.visitaNaoProgramadaPendente]);

  useEffect(() => {
    if (editadoRef.current) onRascunho?.(rascunho);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rascunho]);

  const isTerreno = contexto === 'terreno';
  const btnMinH = isTerreno ? 'min-h-[44px]' : 'min-h-[38px]';
  const btnSize = isTerreno ? 'touch' : 'md';

  const atualizarSlotEquipa = (
    bloco: 'presencial' | 'telefonica',
    slot: SlotProfissionalHFF,
    campo: 'nome' | 'numeroMecanografico',
    valor: string
  ) => {
    setRascunho((prev) => {
      const novaEquipa: EquipaMonitorizacaoSlots = {
        ...prev[bloco].equipa,
        [slot]: {
          ...prev[bloco].equipa[slot],
          [campo]: valor,
        },
      };
      const manual = bloco === 'presencial' ? tipoEquipaPresManual : tipoEquipaTelManual;
      const tipoInferido = manual
        ? prev[bloco].tipoEquipa
        : inferirTipoEquipaAvaliacao(novaEquipa);

      return {
        ...prev,
        [bloco]: {
          ...prev[bloco],
          equipa: novaEquipa,
          tipoEquipa: tipoInferido,
        },
        origemAutopreenchimento: {
          ...prev.origemAutopreenchimento,
          [bloco === 'presencial' ? 'equipaPresencial' : 'equipaTelefonica']:
            'Editado manualmente',
        },
      };
    });
  };

  const adicionarProfissionalDiretorio = (
    bloco: 'presencial' | 'telefonica',
    numeroMecanografico: string
  ) => {
    const prof = DIRETORIO_PROFISSIONAIS_UHD.find(
      (p) => p.numeroMecanografico === numeroMecanografico
    );
    if (!prof) return;

    setRascunho((prev) => {
      const atual = { ...prev[bloco].equipa };
      const jaExiste = Object.values(atual).some(
        (m) => m.numeroMecanografico === prof.numeroMecanografico
      );
      if (jaExiste) return prev;

      const alvos: SlotProfissionalHFF[] =
        prof.categoria === 'medicina'
          ? ['medico_1', 'medico_2']
          : prof.categoria === 'enfermagem'
            ? ['enf_1', 'enf_2']
            : prof.categoria === 'servico_social'
              ? ['ts_social']
              : prof.categoria === 'nutricao'
                ? ['nutricionista']
                : ['outro'];

      const livre = alvos.find((s) => !atual[s].nome && !atual[s].numeroMecanografico);
      const destino = livre ?? alvos[0];
      atual[destino] = {
        nome: prof.nome,
        numeroMecanografico: prof.numeroMecanografico,
      };

      const manual = bloco === 'presencial' ? tipoEquipaPresManual : tipoEquipaTelManual;
      return {
        ...prev,
        [bloco]: {
          ...prev[bloco],
          equipa: atual,
          tipoEquipa: manual ? prev[bloco].tipoEquipa : inferirTipoEquipaAvaliacao(atual),
        },
      };
    });
  };

  const nivelPrevencaoObrigatorio =
    rascunho.telefonica.origem === 'iniciativa_utente_familia';

  const nivelSelecionadoEscala =
    rascunho.incluiTelefonica &&
    (rascunho.telefonica.nivelPrevencao === 'P2' ||
      rascunho.telefonica.nivelPrevencao === 'P4');

  const slotsVisiveisPres = useMemo(() => {
    if (mostrarTodosPres) return SLOTS_PROFISSIONAIS_HFF;
    const ativos = SLOTS_PROFISSIONAIS_HFF.filter(
      (s) =>
        rascunho.presencial.equipa[s.key].nome.trim() ||
        rascunho.presencial.equipa[s.key].numeroMecanografico.trim()
    );
    return ativos.length > 0 ? ativos : SLOTS_PROFISSIONAIS_HFF.slice(0, 4);
  }, [mostrarTodosPres, rascunho.presencial.equipa]);

  const slotsVisiveisTel = useMemo(() => {
    if (mostrarTodosTel) return SLOTS_PROFISSIONAIS_HFF;
    const ativos = SLOTS_PROFISSIONAIS_HFF.filter(
      (s) =>
        rascunho.telefonica.equipa[s.key].nome.trim() ||
        rascunho.telefonica.equipa[s.key].numeroMecanografico.trim()
    );
    return ativos.length > 0 ? ativos : SLOTS_PROFISSIONAIS_HFF.slice(0, 4);
  }, [mostrarTodosTel, rascunho.telefonica.equipa]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aSubmeter || bloqueado) return;
    const validacao = validarRascunhoMonitorizacao(rascunho);
    if (!validacao.valido) {
      setErros(validacao.erros);
      setErrosPorCampo(validacao.errosPorCampo);
      setUltimoGuardado(null);
      return;
    }

    setErros([]);
    setErrosPorCampo({});

    const agoraHora = horaFormatadaHHMM();
    const registo: RegistoMonitorizacaoVisita = {
      id: `mon-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      episodioId: episodio.id,
      nomeDoente: episodio.nome,
      registadoEm: dataHoraLisboa(new Date()),
      contextoOrigem: contexto,
      autorNome: perfilAtivo.nome,
      autorNumeroMecanografico: perfilAtivo.numeroMecanografico,
      criadoOffline: modoAviao,
      sincronizado: !modoAviao,
      incluiPresencial: rascunho.incluiPresencial,
      incluiTelefonica: rascunho.incluiTelefonica,
      presencial: rascunho.incluiPresencial
        ? {
            ...rascunho.presencial,
            equipa: { ...rascunho.presencial.equipa },
          }
        : undefined,
      telefonica: rascunho.incluiTelefonica
        ? {
            ...rascunho.telefonica,
            nivelPrevencao: rascunho.telefonica.nivelPrevencao || undefined,
            equipa: { ...rascunho.telefonica.equipa },
          }
        : undefined,
      observacoes: rascunho.observacoes.trim(),
    };

    setASubmeter(true);
    let resultado: ResultadoEnvio;
    try {
      resultado = await onSubmeter(registo);
    } finally {
      setASubmeter(false);
    }
    if (resultado === 'falhou') return;
    // Formulário novo: o registo gravado não pode voltar como rascunho nem ser enviado duas vezes.
    editadoRef.current = false;
    preencherRascunho(gerarNovo());
    setTipoEquipaPresManual(false);
    setTipoEquipaTelManual(false);
    onRascunho?.(null);
    setUltimoGuardado(
      modoAviao || resultado === 'em_fila'
        ? `Monitorização guardada no dispositivo às ${agoraHora}; é enviada quando houver rede.`
        : `Monitorização de visita registada às ${agoraHora}.`
    );
  };

  const renderEquipaEditor = (
    bloco: 'presencial' | 'telefonica',
    slotsVisiveis: typeof SLOTS_PROFISSIONAIS_HFF,
    mostrarTodos: boolean,
    setMostrarTodos: (fn: (v: boolean) => boolean) => void
  ) => {
    const equipaAtual = rascunho[bloco].equipa;
    const totalPreenchidos = listarProfissionaisPreenchidos(equipaAtual).length;
    const origemTexto =
      bloco === 'presencial'
        ? rascunho.origemAutopreenchimento.equipaPresencial
        : rascunho.origemAutopreenchimento.equipaTelefonica;
    const campoErro = errosPorCampo[`${bloco}.equipa`];

    return (
      <div className="space-y-3 pt-3 border-t border-[var(--eds-border-subtle-divider)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-[var(--eds-text-icon-default)]">
              Equipa (Nome e Nº Mecanográfico) · {totalPreenchidos} identificado(s)
            </div>
            {origemTexto && (
              <div className="text-xs text-[var(--eds-text-icon-label)] mt-0.5">
                {origemTexto}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--eds-text-icon-default)]">
              <UserPlus className="w-3.5 h-3.5 text-[var(--eds-navigation-active)]" aria-hidden="true" />
              <select
                aria-label={`Adicionar profissional à equipa ${bloco}`}
                defaultValue=""
                onChange={(ev) => {
                  if (ev.target.value) {
                    adicionarProfissionalDiretorio(bloco, ev.target.value);
                    ev.target.value = '';
                  }
                }}
                className="eds-input min-h-[36px] px-2.5 py-1 text-xs"
              >
                <option value="">+ Adicionar da equipa UHD...</option>
                {DIRETORIO_PROFISSIONAIS_UHD.map((prof) => (
                  <option key={prof.numeroMecanografico} value={prof.numeroMecanografico}>
                    {prof.nome} ({prof.numeroMecanografico})
                  </option>
                ))}
              </select>
            </label>

            <EdsButton variant="neutral" size="sm" onClick={() => setMostrarTodos((v) => !v)}>
              {mostrarTodos ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  Apenas preenchidos
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  Ver todos os 7 perfis
                </>
              )}
            </EdsButton>
          </div>
        </div>

        <div className="space-y-2">
          {slotsVisiveis.map((slotMeta) => {
            const val = equipaAtual[slotMeta.key];
            return (
              <div
                key={`${bloco}-${slotMeta.key}`}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
              >
                <div className="sm:col-span-3 text-xs font-semibold text-[var(--eds-text-icon-label)]">
                  {slotMeta.label}
                </div>
                <div className="sm:col-span-6">
                  <input
                    type="text"
                    value={val.nome}
                    onChange={(ev) =>
                      atualizarSlotEquipa(bloco, slotMeta.key, 'nome', ev.target.value)
                    }
                    placeholder={`Nome (${slotMeta.label})`}
                    aria-label={`${slotMeta.label} Nome (${bloco})`}
                    className="eds-input w-full min-h-[38px] px-3 text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={val.numeroMecanografico}
                    onChange={(ev) =>
                      atualizarSlotEquipa(
                        bloco,
                        slotMeta.key,
                        'numeroMecanografico',
                        ev.target.value
                      )
                    }
                    placeholder="Nr. Mec."
                    aria-label={`${slotMeta.label} Nr. Mecanográfico (${bloco})`}
                    className="eds-input w-full min-h-[38px] px-3 text-xs font-mono-tabular"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {campoErro && (
          <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
            {campoErro}
          </p>
        )}
      </div>
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {/* Tipo de Avaliação */}
      <fieldset className="space-y-2">
        <legend className="text-xs font-bold text-[var(--eds-text-icon-default)]">
          Tipo de Avaliação (pode selecionar ambos no mesmo registo){' '}
          <span className="text-[var(--eds-text-icon-red)]">*</span>
        </legend>
        <div className="grid grid-cols-2 gap-2.5">
          <EdsButton
            variant={rascunho.incluiPresencial ? 'primary' : 'neutral'}
            size={btnSize}
            aria-pressed={rascunho.incluiPresencial}
            onClick={() =>
              setRascunho((prev) => ({
                ...prev,
                incluiPresencial: !prev.incluiPresencial,
              }))
            }
          >
            <Stethoscope className="w-4 h-4 shrink-0" aria-hidden="true" />
            Presencial
          </EdsButton>

          <EdsButton
            variant={rascunho.incluiTelefonica ? 'primary' : 'neutral'}
            size={btnSize}
            aria-pressed={rascunho.incluiTelefonica}
            onClick={() =>
              setRascunho((prev) => ({
                ...prev,
                incluiTelefonica: !prev.incluiTelefonica,
              }))
            }
          >
            <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
            Telefónica
          </EdsButton>
        </div>
        {errosPorCampo.tipoAvaliacao && (
          <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
            {errosPorCampo.tipoAvaliacao}
          </p>
        )}
      </fieldset>

      {/* SECÇÃO A: AVALIAÇÃO PRESENCIAL */}
      {rascunho.incluiPresencial && (
        <section
          aria-label="Monitorização de visita presencial"
          className="pt-4 border-t border-[var(--eds-border-subtle-divider)] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
              Avaliação Presencial
            </h5>
            {episodio.visitaNaoProgramadaPendente && (
              <EdsBadge severity="mid">
                Originada por alerta {episodio.ultimoNivelPrevencao ?? 'P2/P4'}
              </EdsBadge>
            )}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
              Presencial <span className="text-[var(--eds-text-icon-red)]">*</span>
            </legend>
            <div className="grid grid-cols-2 gap-2.5">
              {(['programada', 'nao_programada'] as TipoVisitaPresencial[]).map((mod) => {
                const active = rascunho.presencial.modalidade === mod;
                return (
                  <EdsButton
                    key={mod}
                    variant={active ? 'secondary' : 'neutral'}
                    size={btnSize}
                    aria-pressed={active}
                    onClick={() =>
                      setRascunho((prev) => ({
                        ...prev,
                        presencial: { ...prev.presencial, modalidade: mod },
                      }))
                    }
                  >
                    {LABELS_TIPO_VISITA_PRESENCIAL[mod]}
                  </EdsButton>
                );
              })}
            </div>
            {errosPorCampo['presencial.modalidade'] && (
              <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
                {errosPorCampo['presencial.modalidade']}
              </p>
            )}
          </fieldset>

          {/* Chegada e Saída */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
                  Chegada da equipa <span className="text-[var(--eds-text-icon-red)]">*</span>
                </label>
                {rascunho.origemAutopreenchimento.chegada && (
                  <span className="text-xs text-[var(--eds-text-icon-label)]">
                    {rascunho.origemAutopreenchimento.chegada}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  aria-label="Data de chegada da equipa"
                  value={rascunho.presencial.chegadaData}
                  onChange={(ev) =>
                    setRascunho((prev) => ({
                      ...prev,
                      presencial: { ...prev.presencial, chegadaData: ev.target.value },
                      origemAutopreenchimento: {
                        ...prev.origemAutopreenchimento,
                        chegada: 'Editado manualmente',
                      },
                    }))
                  }
                  className="eds-input min-h-[38px] px-2.5 text-xs font-mono-tabular"
                />
                <input
                  type="time"
                  aria-label="Hora de chegada da equipa"
                  value={rascunho.presencial.chegadaHora}
                  onChange={(ev) =>
                    setRascunho((prev) => ({
                      ...prev,
                      presencial: { ...prev.presencial, chegadaHora: ev.target.value },
                      origemAutopreenchimento: {
                        ...prev.origemAutopreenchimento,
                        chegada: 'Editado manualmente',
                      },
                    }))
                  }
                  className="eds-input min-h-[38px] px-2.5 text-xs font-mono-tabular"
                />
              </div>
              {errosPorCampo['presencial.chegada'] && (
                <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
                  {errosPorCampo['presencial.chegada']}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
                  Saída da equipa <span className="text-[var(--eds-text-icon-red)]">*</span>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setRascunho((prev) => ({
                      ...prev,
                      presencial: {
                        ...prev.presencial,
                        saidaHora: horaFormatadaHHMM(),
                      },
                    }))
                  }
                  className="min-h-6 max-sm:min-h-[44px] inline-flex items-center gap-1 text-xs font-semibold text-[var(--eds-button-text-icon)] hover:underline cursor-pointer"
                >
                  <Clock className="w-3 h-3" aria-hidden="true" />
                  Atualizar agora
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  aria-label="Data de saída da equipa"
                  value={rascunho.presencial.saidaData}
                  onChange={(ev) =>
                    setRascunho((prev) => ({
                      ...prev,
                      presencial: { ...prev.presencial, saidaData: ev.target.value },
                    }))
                  }
                  className="eds-input min-h-[38px] px-2.5 text-xs font-mono-tabular"
                />
                <input
                  type="time"
                  aria-label="Hora de saída da equipa"
                  value={rascunho.presencial.saidaHora}
                  onChange={(ev) =>
                    setRascunho((prev) => ({
                      ...prev,
                      presencial: { ...prev.presencial, saidaHora: ev.target.value },
                    }))
                  }
                  className="eds-input min-h-[38px] px-2.5 text-xs font-mono-tabular"
                />
              </div>
              {errosPorCampo['presencial.saida'] && (
                <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
                  {errosPorCampo['presencial.saida']}
                </p>
              )}
            </div>
          </div>

          {/* Duração da Deslocação */}
          <fieldset className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
                Duração da Deslocação (Hospital - Casa){' '}
                <span className="text-[var(--eds-text-icon-red)]">*</span>
              </legend>
              {rascunho.origemAutopreenchimento.deslocacao && (
                <span className="text-xs text-[var(--eds-text-icon-label)]">
                  {rascunho.origemAutopreenchimento.deslocacao}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ORDEM_ESCALOES_DESLOCACAO.map((esc: EscalaoDeslocacaoHFF) => {
                const active = rascunho.presencial.duracaoDeslocacao === esc;
                return (
                  <EdsButton
                    key={esc}
                    variant={active ? 'secondary' : 'neutral'}
                    size={btnSize}
                    aria-pressed={active}
                    className="font-mono-tabular"
                    onClick={() =>
                      setRascunho((prev) => ({
                        ...prev,
                        presencial: { ...prev.presencial, duracaoDeslocacao: esc },
                        origemAutopreenchimento: {
                          ...prev.origemAutopreenchimento,
                          deslocacao: 'Selecionado manualmente',
                        },
                      }))
                    }
                  >
                    {LABELS_ESCALAO_DESLOCACAO[esc]}
                  </EdsButton>
                );
              })}
            </div>
            {errosPorCampo['presencial.duracaoDeslocacao'] && (
              <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
                {errosPorCampo['presencial.duracaoDeslocacao']}
              </p>
            )}
          </fieldset>

          {/* Identificação da equipa */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
              Identificação da equipa <span className="text-[var(--eds-text-icon-red)]">*</span>
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(['singular', 'conjunta'] as TipoEquipaAvaliacao[]).map((tipo) => {
                const active = rascunho.presencial.tipoEquipa === tipo;
                return (
                  <button
                    key={tipo}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setTipoEquipaPresManual(true);
                      setRascunho((prev) => ({
                        ...prev,
                        presencial: { ...prev.presencial, tipoEquipa: tipo },
                      }));
                    }}
                    className={`${btnMinH} px-3.5 py-2 text-left text-xs font-semibold rounded-[var(--eds-shape-small)] border transition-colors flex items-center gap-2 cursor-pointer ${
                      active
                        ? 'bg-[var(--eds-background-selected)] border-[var(--eds-border-container-selected)] text-[var(--eds-navigation-active)]'
                        : 'bg-[var(--eds-background-fill-01)] border-[var(--eds-border-default)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                    }`}
                  >
                    <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{LABELS_TIPO_EQUIPA[tipo]}</span>
                  </button>
                );
              })}
            </div>
            {errosPorCampo['presencial.tipoEquipa'] && (
              <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
                {errosPorCampo['presencial.tipoEquipa']}
              </p>
            )}
          </fieldset>

          {renderEquipaEditor(
            'presencial',
            slotsVisiveisPres,
            mostrarTodosPres,
            setMostrarTodosPres
          )}
        </section>
      )}

      {/* SECÇÃO B: AVALIAÇÃO TELEFÓNICA */}
      {rascunho.incluiTelefonica && (
        <section
          aria-label="Monitorização de avaliação telefónica"
          className="pt-4 border-t border-[var(--eds-border-subtle-divider)] space-y-4"
        >
          <h5 className="text-sm font-bold text-[var(--eds-text-icon-default)]">
            Avaliação Telefónica
          </h5>

          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
              Telefónica <span className="text-[var(--eds-text-icon-red)]">*</span>
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  'iniciativa_utente_familia',
                  'iniciativa_equipa_uhd',
                  'entre_equipa_uhd',
                ] as OrigemAvaliacaoTelefonica[]
              ).map((orig) => {
                const active = rascunho.telefonica.origem === orig;
                return (
                  <button
                    key={orig}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      limparErroCampo('telefonica.origem');
                      if (orig !== 'iniciativa_utente_familia') {
                        limparErroCampo('telefonica.nivelPrevencao');
                      }
                      setRascunho((prev) => ({
                        ...prev,
                        telefonica: { ...prev.telefonica, origem: orig },
                      }));
                    }}
                    className={`${btnMinH} px-3 py-2 text-left text-xs font-semibold rounded-[var(--eds-shape-small)] border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--eds-background-selected)] border-[var(--eds-border-container-selected)] text-[var(--eds-navigation-active)]'
                        : 'bg-[var(--eds-background-fill-01)] border-[var(--eds-border-default)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                    }`}
                  >
                    {LABELS_ORIGEM_TELEFONICA[orig]}
                  </button>
                );
              })}
            </div>
            {errosPorCampo['telefonica.origem'] && (
              <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
                {errosPorCampo['telefonica.origem']}
              </p>
            )}
          </fieldset>

          <div className="space-y-1.5 max-w-sm">
            <label className="text-xs font-semibold text-[var(--eds-text-icon-default)] block">
              Data de avaliação telefónica <span className="text-[var(--eds-text-icon-red)]">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Data da avaliação telefónica"
                value={rascunho.telefonica.dataAvaliacao}
                onChange={(ev) =>
                  setRascunho((prev) => ({
                    ...prev,
                    telefonica: { ...prev.telefonica, dataAvaliacao: ev.target.value },
                  }))
                }
                className="eds-input min-h-[38px] px-2.5 text-xs font-mono-tabular"
              />
              <input
                type="time"
                aria-label="Hora da avaliação telefónica"
                value={rascunho.telefonica.horaAvaliacao}
                onChange={(ev) =>
                  setRascunho((prev) => ({
                    ...prev,
                    telefonica: { ...prev.telefonica, horaAvaliacao: ev.target.value },
                  }))
                }
                className="eds-input min-h-[38px] px-2.5 text-xs font-mono-tabular"
              />
            </div>
            {errosPorCampo['telefonica.data'] && (
              <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
                {errosPorCampo['telefonica.data']}
              </p>
            )}
          </div>

          {/* Níveis de prevenção (P1 - P4) */}
          <fieldset className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
                Níveis de prevenção{' '}
                <span
                  className={
                    nivelPrevencaoObrigatorio
                      ? 'font-bold text-[var(--eds-text-icon-red)]'
                      : 'font-normal text-[var(--eds-text-icon-label)]'
                  }
                >
                  {nivelPrevencaoObrigatorio
                    ? '(Obrigatório — iniciativa utente/família)'
                    : '(Opcional para esta origem)'}
                </span>
              </legend>
              {rascunho.telefonica.nivelPrevencao && !nivelPrevencaoObrigatorio && (
                <button
                  type="button"
                  onClick={() =>
                    setRascunho((prev) => ({
                      ...prev,
                      telefonica: { ...prev.telefonica, nivelPrevencao: '' },
                    }))
                  }
                  className="text-xs font-medium text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)] cursor-pointer"
                >
                  Limpar seleção
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(['P1', 'P2', 'P3', 'P4'] as NivelPrevencaoHFF[]).map((nivel) => {
                const active = rascunho.telefonica.nivelPrevencao === nivel;
                const precisaVisita = nivel === 'P2' || nivel === 'P4';
                return (
                  <button
                    key={nivel}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      limparErroCampo('telefonica.nivelPrevencao');
                      setRascunho((prev) => ({
                        ...prev,
                        telefonica: { ...prev.telefonica, nivelPrevencao: nivel },
                      }));
                    }}
                    className={`${btnMinH} px-3.5 py-2 text-left text-xs font-semibold rounded-[var(--eds-shape-small)] transition-colors cursor-pointer ${
                      active
                        ? nivel === 'P4'
                          ? 'bg-[var(--eds-status-high-surface)] border-2 border-[var(--eds-status-high-border)] text-[var(--eds-text-icon-red)]'
                          : precisaVisita
                            ? 'bg-[var(--eds-status-mid-surface)] border-2 border-[var(--eds-status-mid-border)] text-[var(--eds-text-icon-orange)]'
                            : 'bg-[var(--eds-status-success-surface)] border-2 border-[var(--eds-status-success-border)] text-[var(--eds-text-icon-green)]'
                        : 'bg-[var(--eds-background-fill-01)] border border-[var(--eds-border-default)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                    }`}
                  >
                    {LABELS_NIVEL_PREVENCAO[nivel]}
                  </button>
                );
              })}
            </div>

            {nivelSelecionadoEscala && (
              <EdsSystemNotification
                severity={rascunho.telefonica.nivelPrevencao === 'P4' ? 'error' : 'warning'}
              >
                <span className="text-xs">
                  Ao gravar com <strong>{rascunho.telefonica.nivelPrevencao}</strong>, será criado
                  automaticamente um alerta operacional em <strong>Internados UHD</strong> com
                  sugestão de inserção de{' '}
                  <strong>
                    visita não programada (
                    {rascunho.telefonica.nivelPrevencao === 'P4'
                      ? 'competência médica'
                      : 'enfermagem'}
                    )
                  </strong>{' '}
                  na rota.
                </span>
              </EdsSystemNotification>
            )}

            {errosPorCampo['telefonica.nivelPrevencao'] && (
              <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
                {errosPorCampo['telefonica.nivelPrevencao']}
              </p>
            )}
          </fieldset>

          {/* Identificação equipa telefónica */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-[var(--eds-text-icon-default)]">
              Identificação equipa <span className="text-[var(--eds-text-icon-red)]">*</span>
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(['singular', 'conjunta'] as TipoEquipaAvaliacao[]).map((tipo) => {
                const active = rascunho.telefonica.tipoEquipa === tipo;
                return (
                  <button
                    key={tipo}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setTipoEquipaTelManual(true);
                      setRascunho((prev) => ({
                        ...prev,
                        telefonica: { ...prev.telefonica, tipoEquipa: tipo },
                      }));
                    }}
                    className={`${btnMinH} px-3.5 py-2 text-left text-xs font-semibold rounded-[var(--eds-shape-small)] border transition-colors flex items-center gap-2 cursor-pointer ${
                      active
                        ? 'bg-[var(--eds-background-selected)] border-[var(--eds-border-container-selected)] text-[var(--eds-navigation-active)]'
                        : 'bg-[var(--eds-background-fill-01)] border-[var(--eds-border-default)] text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)]'
                    }`}
                  >
                    <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{LABELS_TIPO_EQUIPA[tipo]}</span>
                  </button>
                );
              })}
            </div>
            {errosPorCampo['telefonica.tipoEquipa'] && (
              <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
                {errosPorCampo['telefonica.tipoEquipa']}
              </p>
            )}
          </fieldset>

          {renderEquipaEditor(
            'telefonica',
            slotsVisiveisTel,
            mostrarTodosTel,
            setMostrarTodosTel
          )}
        </section>
      )}

      {/* OBSERVAÇÕES */}
      <div className="pt-4 border-t border-[var(--eds-border-subtle-divider)] space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`mon-obs-${contexto}-${episodio.id}`}
            className="text-xs font-semibold text-[var(--eds-text-icon-default)]"
          >
            Observações
          </label>
          <span className="text-xs font-mono-tabular text-[var(--eds-text-icon-label)]">
            {rascunho.observacoes.length} / {MAX_OBSERVACOES_MONITORIZACAO} caracteres
          </span>
        </div>
        <textarea
          id={`mon-obs-${contexto}-${episodio.id}`}
          rows={3}
          maxLength={MAX_OBSERVACOES_MONITORIZACAO}
          value={rascunho.observacoes}
          onChange={(ev) =>
            setRascunho((prev) => ({ ...prev, observacoes: ev.target.value }))
          }
          placeholder="Registe contexto clínico, intercorrências, motivo de visita não programada ou articulação com cuidador..."
          className={`eds-input w-full p-3 text-xs sm:text-sm ${
            errosPorCampo.observacoes ? 'eds-input-error' : ''
          }`}
        />
        {errosPorCampo.observacoes && (
          <p className="text-xs font-semibold text-[var(--eds-input-error-text)]" role="alert">
            {errosPorCampo.observacoes}
          </p>
        )}
      </div>

      {/* Resumo de erros de validação */}
      {erros.length > 0 && (
        <EdsSystemNotification
          severity="error"
          title="Verifique os campos obrigatórios antes de gravar:"
        >
          <ul className="list-disc pl-4 space-y-0.5 text-xs">
            {erros.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </EdsSystemNotification>
      )}

      {/* Confirmação local */}
      {ultimoGuardado && (
        <EdsSystemNotification severity="success">
          <span className="text-xs">{ultimoGuardado}</span>
        </EdsSystemNotification>
      )}

      {/* Ações */}
      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
        {onCancelar && (
          <EdsButton variant="neutral" size={btnSize} onClick={onCancelar}>
            Cancelar
          </EdsButton>
        )}
        <EdsButton type="submit" variant="primary" size={btnSize} disabled={aSubmeter || bloqueado}>
          Gravar monitorização
        </EdsButton>
      </div>
    </form>
  );
}
