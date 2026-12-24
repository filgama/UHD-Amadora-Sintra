import type { RegistoAlta } from '../../shared/alta';
import type { AlergiasDoente, DecisaoReuniao, IdaSU, PlanoCuidados, PlanoEscalada, RastreioNutricional } from '../../shared/ficha';

export type SemaforoDGS = 'verde' | 'amarelo' | 'vermelho';

export type CompetenciaClinica =
  | 'enfermeiro_especialista'
  | 'medico'
  | 'assistente_social';

export type EstadoEpisodio =
  | 'ativo'
  | 'alerta_clinico'
  | 'reavaliacao_60m'
  | 'alta_prevista'
  | 'alerta_su'
  | 'alta_concluida';

export type MotivoIncumprimentoHFF =
  | 'voluntariedade_nao_comprovada'
  | 'criterios_sociais'
  | 'criterios_clinicos'
  | 'criterios_geograficos'
  | 'exequibilidade_nao_garantida'
  | 'dependencia_substancias_alcool'
  | 'ideacao_suicida_psicose'
  | 'incapacidade_mental'
  | 'incapacidade_fisica_emocional'
  | 'sem_vaga_uhd'
  | 'outros';

export type MotivoRecusa = MotivoIncumprimentoHFF;

export type TipoProcedimento =
  | 'antibioterapia_ev'
  | 'colheita_analitica'
  | 'penso_complexo'
  | 'avaliacao_medica'
  | 'oxigenoterapia_monitor'
  | 'diuretico_ev';

export interface Coordenadas {
  lat: number;
  lon: number;
}

export interface MoradaClinica {
  texto: string;
  codigoPostal: string;
  freguesia: string;
  concelho: 'Amadora' | 'Sintra' | 'Outro';
  coords: Coordenadas;
  confiancaGeocoder: 'alta' | 'baixa';
  pinConfirmadoManualmente: boolean;
}

export type Consciencia = 'alerta' | 'confusao' | 'voz' | 'dor' | 'sem_resposta';

export interface SinaisVitais {
  pas: number; // Pressão arterial sistólica (mmHg)
  pad: number; // Pressão arterial diastólica (mmHg)
  fc: number; // Frequência cardíaca (bpm)
  spo2: number; // Saturação O2 (%)
  temp: number; // Temperatura (°C)
  lactato?: number; // mmol/L
  pcr?: number; // mg/dL
  /** Frequência respiratória (ciclos/min). Os três seguintes só servem o NEWS2: ausentes = não registados. */
  fr?: number;
  /** A receber oxigénio no momento da medição. */
  oxigenio?: boolean;
  consciencia?: Consciencia;
  /** Escala de SpO₂ do NEWS2 em vigor na medição: 2 = alvo de 88 a 92%. Posta pelo comando, nunca pelo cliente. */
  escalaSpo2?: 2;
  registadoEm: string;
  /** Instante ISO da medição; só existe nas leituras registadas na app com hora própria. */
  medidoEm?: string;
}

export interface RegraAvaliada {
  id: string;
  categoria: 'diagnostico' | 'estabilidade' | 'geografia' | 'idade' | 'social';
  label: string;
  detalhe: string;
  estado: 'passou' | 'pendente' | 'falhou';
  /** Critério não avaliável por falta de registo do parâmetro no episódio. */
  semDados?: boolean;
}

export interface ResultadoDecisaoDGS {
  semaforo: SemaforoDGS;
  policyVersion: string;
  tempoConducaoMin: number;
  distanciaKm: number;
  passedRules: RegraAvaliada[];
  pendingRules: RegraAvaliada[];
  failedRules: RegraAvaliada[];
  resumo: string;
}

export interface ValidacaoHumana {
  cuidador24h: boolean;
  condicoesHabitacao: boolean;
  consentimentoInformado: boolean;
  contactoValidado: boolean;
  telefoneContacto: string;
  observacoes: string;
  validacoesPersonalizadas?: Record<string, boolean>;
}

export type RoleUtilizador =
  | 'enfermeiro_uhd'
  | 'medico_uhd'
  | 'direcao_clinica'
  | 'informatica_it';

export interface PerfilUtilizador {
  id: string;
  nome: string;
  cargo: string;
  upn: string; // Ex: sofia.antunes@ulsas.min-saude.pt
  samAccountName: string; // Ex: ULSAS\sofia.antunes
  numeroMecanografico: string;
  gruposAD: string[];
  role: RoleUtilizador;
  podeEditarPolitica: boolean;
  podeAcederBackoffice: boolean;
}

export interface SessaoAD {
  perfil: PerfilUtilizador;
  autenticadoEm: string;
  metodoAuth: 'AD_SSO_OIDC' | 'AD_CREDENCIAL_DOMINIO';
  dominio: string;
  /** MODO_DEMO do servidor (simulações de demonstração no cliente). Ausente = `false`. */
  modoDemo?: boolean;
  /** Ecrã bloqueado no servidor: não há dados até desbloquear. */
  bloqueada?: boolean;
  /** Há um PIN escolhido para esta sessão. */
  temPin?: boolean;
  /** Demasiados PIN errados: só a palavra-passe desbloqueia. */
  pinEsgotado?: boolean;
}

export interface ConfiguracaoIntegracaoIT {
  versao?: number;
  dominioAD: string;
  endpointAD: string;
  grupoADDirecaoClinica: string;
  grupoADInformaticaIT: string;
  endpointMirthMLLP: string;
  endpointMotorRotas: string;
  endpointGeocoderPhoton: string;
  raioGeofenceMetros: number;
  retencaoCacheHoras: number;
  timeoutClinicoMinutos: number;
  timeoutBackofficeITMinutos: number;
  timeoutTerrenoPinMinutos: number;
  avisoPreTimeoutSegundos: number;
  endpointHealthRedeHFF: string;
  raioGeofenceHospitalMetros: number;
  intervaloCheckRedeSegundos: number;
  sincronizacaoAutomaticaRedeHFF: boolean;
  /** Para onde a equipa liga a qualquer hora. Vazio = por definir. */
  telefoneCoordenacao: string;
  atualizadoPor: string;
  atualizadoEm: string;
}

export type EstadoRedeTerreno = 'offline' | '4g_rua' | 'rede_hospital_hff';

export type CenarioLocalizacaoTerreno =
  | 'em_rota_amadora'
  | 'parque_hff'
  | 'interior_hff'
  | 'gps_dispositivo';

export type DecisaoSyncHibrida =
  | 'auto_sync_rede_hff'
  | 'aviso_geofence_hff'
  | 'rede_hff_manual'
  | 'aguardar_rede_hff'
  | 'sincronizado';

export interface ResultadoSincronizacaoAuto {
  horario: string;
  origem: 'automatica_rede_hff' | 'manual';
  totalEnviados: number;
  totalSemConflito: number;
  totalConflitos: number;
}

export type EstadoBloqueioSessao = 'ativa' | 'aviso' | 'bloqueada';

export type MetodoDesbloqueioSessao = 'ad_reauth' | 'pin_terreno';

export type MotivoBloqueioSessao =
  | 'inatividade_clinica'
  | 'inatividade_it'
  | 'inatividade_terreno'
  | 'bloqueio_manual';

export interface PoliticaTimeoutResolvida {
  limiteMinutos: number;
  avisoSegundos: number;
  metodoDesbloqueio: MetodoDesbloqueioSessao;
  motivoInatividade: MotivoBloqueioSessao;
  contextoLabel: string;
}

export type TipoParametroCriterio =
  | 'idade'
  | 'pas'
  | 'fc'
  | 'spo2'
  | 'temp'
  | 'lactato'
  | 'pcr'
  | 'tempo_conducao'
  | 'concelho'
  | 'diagnostico_lista'
  | 'exclusao_absoluta'
  | 'geocoder_pin'
  | 'validacao_social'
  | 'checklist_personalizado';

export type OperadorCriterio = '>=' | '<=' | 'entre' | 'pertence' | 'obrigatorio';

export type SeveridadeCriterio = 'exclusao' | 'validacao';

export interface CriterioElegibilidade {
  id: string;
  categoria: 'diagnostico' | 'estabilidade' | 'geografia' | 'idade' | 'social';
  label: string;
  descricao: string;
  parametro: TipoParametroCriterio;
  operador: OperadorCriterio;
  valorMin?: number;
  valorMax?: number;
  unidade?: string;
  valoresPermitidos?: string[];
  severidadeFalha: SeveridadeCriterio; // 'exclusao' -> Vermelho, 'validacao' -> Amarelo
  ativo: boolean;
  origem: 'dgs' | 'hospital';
}

export interface DiagnosticoElegivelItem {
  codigo: string;
  nome: string;
}

export interface EntradaAuditoriaPolitica {
  id: string;
  versao: string;
  autorNome: string;
  autorCargo: string;
  timestamp: string;
  resumoAlteracao: string;
}

export interface PoliticaElegibilidade {
  versao?: number;
  policyId: string;
  nome: string;
  normaReferencia: string;
  atualizadoPor: string;
  atualizadoEm: string;
  diagnosticosElegiveis: DiagnosticoElegivelItem[];
  criterios: CriterioElegibilidade[];
}

export interface FichaSobrevivencia {
  codigoPredio: string;
  andarElevador: string;
  estacionamento: 'Facil' | 'Moderado' | 'Critico' | 'PorConfirmar';
  notaEstacionamento: string;
  campainha: string;
  animais: string;
  cuidadorSecundario: string;
  pontoReferencia?: string;
  doenteAutonomo?: boolean;
  cuidadorPrincipalResumo?: string;
}

export interface CandidatoSU {
  versao?: number;
  id: string;
  processo: string;
  nome: string;
  idade: number;
  sexo: 'M' | 'F';
  diagnostico: string;
  codigoDiagnostico: string;
  criterioExclusaoAbsoluta?: string;
  sinaisVitais: SinaisVitais;
  moradaFiscalHL7: string; // Read-only PID-11
  moradaInternamento: MoradaClinica; // Editable + pin adjustment
  procedimentosPrevistos: TipoProcedimento[];
  janelaHorariaSugerida: { inicio: string; fim: string };
  competenciaNecessaria: CompetenciaClinica;
  duracaoVisitaMin: number;
  hl7Tipo: 'ADT^A04' | 'ADT^A08' | 'ORU^R01';
  hl7Timestamp: string;
  hl7Raw: string;
  estadoTriagem: 'pendente' | 'admitido' | 'recusado';
  motivoRecusa?: MotivoRecusa;
  validacao: ValidacaoHumana;
}

export interface PrescricaoAtiva {
  versao: number;
  descricao: string;
  janelaInicio: string;
  janelaFim: string;
  atualizadoPor: string;
  atualizadoEm: string;
}

export type PerfilNota = 'medico' | 'enfermeiro' | 'outro';

/** As notas antigas (e as do seed) só têm `texto`. */
export interface NotaEvolucao {
  texto: string;
  autorId?: string;
  autorNome?: string;
  perfil?: PerfilNota;
  /** Instante ISO. */
  criadaEm?: string;
}

/** Só os campos que o registo trouxe; o que não vem não se toca. */
export interface VisitaTardia {
  /** Dia de Lisboa (AAAA-MM-DD) do registo. */
  data: string;
  concluida?: true;
  checkInAt?: string;
  checkInModo?: 'gps_geofence' | 'manual_override';
  checkOutAt?: string;
  /** Minutos a somar ao atraso desse dia. */
  atrasoMin?: number;
}

export interface EpisodioUHD {
  versao?: number;
  id: string;
  processo: string;
  nome: string;
  idade: number;
  sexo: 'M' | 'F';
  diagnostico: string;
  diaInternamento: number;
  /** `null`: ninguém definiu ainda a data (por confirmar). */
  previsaoAltaDias: number | null;
  /** Alguém reviu a data. Sem isto é uma suposição antiga da aplicação e mostra-se «por confirmar». */
  previsaoAltaConfirmada?: boolean;
  /** Um médico pôs o alvo de oxigénio deste doente em 88 a 92% (escala 2 do NEWS2). */
  escalaSpo2?: 2;
  altaHoje: boolean;
  estado: EstadoEpisodio;
  riscoPrioridade: 1 | 2 | 3 | 4; // 1 = mais urgente
  moradaFiscalHL7: string;
  moradaInternamento: MoradaClinica;
  fichaSobrevivencia: FichaSobrevivencia;
  sinaisVitaisAtuais: SinaisVitais;
  /** Leituras mais antigas do que a atual, a gravar só no histórico. Não voltam do servidor. */
  leiturasTardias?: SinaisVitais[];
  /**
   * Registos de visita de outro dia que só chegaram agora (fila offline): gravam-se na linha da visita desse dia e
   * não mexem nos campos de hoje. Só existe entre o comando e a gravação.
   */
  visitasTardias?: VisitaTardia[];
  procedimentos: TipoProcedimento[];
  prescricao: PrescricaoAtiva;
  competenciaNecessaria: CompetenciaClinica;
  duracaoVisitaMin: number;
  equipaId: string;
  ordemNaRota: number;
  /** Número da visita de hoje (2, 3… quando se marca outra depois de uma já feita). */
  numeroVisitaHoje?: number;
  visitaConcluidaHoje: boolean;
  visitaNaoProgramadaPendente?: boolean;
  ultimoNivelPrevencao?: NivelPrevencaoHFF;
  checkInAt?: string;
  checkInModo?: 'gps_geofence' | 'manual_override';
  checkOutAt?: string;
  tempoPrevistoMin: number;
  atrasoAcumuladoMin: number;
  loneWorkerOverdue?: boolean;
  /** Instante ISO em que se confirmou, por contacto, que a equipa em casa do doente está bem. */
  equipaSeguraEm?: string;
  reavaliacaoAte?: string;
  alertaSuDetalhe?: string;
  /** Registo do fim do internamento; ausente nas altas anteriores a este registo. */
  alta?: RegistoAlta;
  notasEvolucao: NotaEvolucao[];
  /** Ausente = por confirmar. */
  alergias?: AlergiasDoente;
  /** Ausente = por definir. */
  planoCuidados?: PlanoCuidados;
  /** Plano se piorar. Ausente = por definir, o que não é o mesmo que «sem limites». */
  planoEscalada?: PlanoEscalada;
  /** Última decisão da reunião de hoje. Ausente = sem decisão: o doente fica na rota. */
  decisaoHoje?: DecisaoReuniao;
  /** Última ida à urgência deste internamento; sem `voltouEm`, o doente ainda está no hospital. */
  idaSu?: IdaSU;
  /** Último rastreio. Ausente = por avaliar. */
  rastreioNutricional?: RastreioNutricional;
  candidatoOrigemId?: string;
  dataTransferenciaPrevista?: string;
  tipoTransporteAdmissao?: TipoTransporteUHD;
  outroTipoTransporte?: string;
}

export interface EquipaTurno {
  versao?: number;
  id: string;
  nome: string;
  viatura: string;
  turno: 'Manha' | 'Tarde';
  horaSaida: string; // "08:00"
  horaFimTurno: string; // "15:00"
  ativa: boolean;
  profissionais: string[];
  competencias: CompetenciaClinica[];
  telefoneDireto: string;
  ultimaCoord: Coordenadas;
}

export interface ParagemCalculada {
  episodioId: string;
  nomeDoente: string;
  freguesia: string;
  ordem: number;
  distanciaDesdeAnteriorKm: number;
  tempoViagemMin: number;
  etaChegada: string;
  etaSaida: string;
  janelaInicio: string;
  janelaFim: string;
  duracaoVisitaMin: number;
  violacaoJanelaMin: number;
  coords: Coordenadas;
  concluida: boolean;
}

export interface RotaEquipaCalculada {
  equipaId: string;
  equipaNome: string;
  viatura: string;
  cor: string;
  paragens: ParagemCalculada[];
  distanciaTotalKm: number;
  tempoViagemTotalMin: number;
  tempoClinicoTotalMin: number;
  horaRegressoHospital: string;
  violacoesJanela: number;
}

export interface SimulacaoWhatIf {
  candidatoId: string;
  equipaRecomendadaId: string;
  equipaRecomendadaNome: string;
  deltaMinutos: number;
  deltaKm: number;
  impactoJanelas: string[];
  viavel: boolean;
  resumo: string;
}

export interface ItemMala {
  id: string;
  nome: string;
  categoria: 'consumivel' | 'medicacao' | 'colheita' | 'dispositivo';
  quantidade: number;
  unidade: string;
  doentesRef: string[];
}

export type EstadoAmostra =
  | 'em_colheita'
  | 'em_transporte'
  | 'entregue_laboratorio';

export interface AmostraBiologica {
  versao?: number;
  id: string;
  episodioId: string;
  nomeDoente: string;
  equipaId: string;
  tipoAnalise: string;
  refrigerada: boolean;
  colhidaEmMs: number;
  limiteEstabilidadeMin: number;
  estado: EstadoAmostra;
  entregueEm?: string;
}

export type EstadoEquipamento =
  | 'em_domicilio'
  | 'recolhido'
  | 'higienizacao_qa'
  | 'pronto';

export interface EquipamentoHospitalar {
  versao?: number;
  id: string;
  codigoPatrimonio: string;
  nome: string;
  episodioId?: string;
  nomeDoente?: string;
  equipaId?: string;
  estado: EstadoEquipamento;
  ultimaAtualizacao: string;
}

export interface EventoClinicoLog {
  versao?: number;
  id: string;
  episodioId: string;
  equipaId: string;
  tipo:
    | 'check_in'
    | 'sinais_vitais'
    | 'administracao_terapeutica'
    | 'colheita_sangue'
    | 'atraso_cascata'
    | 'check_out'
    | 'nota_evolucao'
    | 'recolha_equipamento'
    | 'monitorizacao_visita';
  timestamp: string;
  criadoOffline: boolean;
  sincronizado: boolean;
  basePrescricaoVersao: number;
  payload: Record<string, unknown>;
  resumo: string;
}

export interface ConflitoSync {
  versao?: number;
  id: string;
  episodioId: string;
  nomeDoente: string;
  eventoLocal: EventoClinicoLog;
  prescricaoServidor: PrescricaoAtiva;
  detetadoEm: string;
  resolvido: boolean;
  resolucao?: 'manter_servidor_anexar_registo' | 'validar_administracao_terreno';
}

export interface RegistoRecusa {
  versao?: number;
  id: string;
  candidatoId?: string;
  avaliacaoId?: string;
  candidatoNome: string;
  diagnostico: string;
  freguesia: string;
  motivo: MotivoRecusa;
  motivos?: MotivoIncumprimentoHFF[];
  outroMotivoTexto?: string;
  data: string;
}

// --- Monitorização de Visita UHD (HFF_UHD_MonitorizacaoVisita) ---

export type TipoVisitaPresencial = 'programada' | 'nao_programada';

export type EscalaoDeslocacaoHFF = '10_15' | '15_20' | '20_30' | '30_60';

export type TipoEquipaAvaliacao = 'singular' | 'conjunta';

export type OrigemAvaliacaoTelefonica =
  | 'iniciativa_utente_familia'
  | 'iniciativa_equipa_uhd'
  | 'entre_equipa_uhd';

export type NivelPrevencaoHFF = 'P1' | 'P2' | 'P3' | 'P4';

export type SlotProfissionalHFF =
  | 'medico_1'
  | 'medico_2'
  | 'enf_1'
  | 'enf_2'
  | 'ts_social'
  | 'nutricionista'
  | 'outro';

export interface MembroEquipaMonitorizacao {
  nome: string;
  numeroMecanografico: string;
}

export type EquipaMonitorizacaoSlots = Record<
  SlotProfissionalHFF,
  MembroEquipaMonitorizacao
>;

export interface DadosMonitorizacaoPresencial {
  modalidade: TipoVisitaPresencial | '';
  chegadaData: string; // YYYY-MM-DD
  chegadaHora: string; // HH:MM
  saidaData: string; // YYYY-MM-DD
  saidaHora: string; // HH:MM
  duracaoDeslocacao: EscalaoDeslocacaoHFF | '';
  tipoEquipa: TipoEquipaAvaliacao | '';
  equipa: EquipaMonitorizacaoSlots;
}

export interface DadosMonitorizacaoTelefonica {
  origem: OrigemAvaliacaoTelefonica | '';
  dataAvaliacao: string; // YYYY-MM-DD
  horaAvaliacao: string; // HH:MM
  nivelPrevencao?: NivelPrevencaoHFF | '';
  tipoEquipa: TipoEquipaAvaliacao | '';
  equipa: EquipaMonitorizacaoSlots;
}

export interface RascunhoMonitorizacaoVisita {
  incluiPresencial: boolean;
  incluiTelefonica: boolean;
  presencial: DadosMonitorizacaoPresencial;
  telefonica: DadosMonitorizacaoTelefonica;
  observacoes: string;
  origemAutopreenchimento: {
    chegada?: string;
    deslocacao?: string;
    equipaPresencial?: string;
    equipaTelefonica?: string;
  };
}

export interface RegistoMonitorizacaoVisita {
  versao?: number;
  id: string;
  episodioId: string;
  nomeDoente: string;
  registadoEm: string;
  contextoOrigem: 'terreno' | 'camas_virtuais';
  autorNome: string;
  autorNumeroMecanografico: string;
  criadoOffline: boolean;
  sincronizado: boolean;
  incluiPresencial: boolean;
  incluiTelefonica: boolean;
  presencial?: DadosMonitorizacaoPresencial;
  telefonica?: DadosMonitorizacaoTelefonica;
  observacoes: string;
}

export interface PedidoVisitaNaoProgramada {
  versao?: number;
  id: string;
  episodioId: string;
  nomeDoente: string;
  freguesia: string;
  monitorizacaoId: string;
  nivelPrevencao: 'P2' | 'P4';
  competenciaRequerida: CompetenciaClinica;
  equipaSugeridaId: string;
  equipaSugeridaNome: string;
  tempoDeslocacaoEstMin: number;
  motivoResumo: string;
  criadoEm: string;
  estado: 'pendente' | 'agendada_rota' | 'resolvida';
}

// --- Avaliação da Unidade de Hospitalização Domiciliária (HFF_UHD_Avaliacao) ---

export type TipoAvaliacaoUHD = 'primeira_avaliacao' | 'reavaliacao';

export type RespostaSimNao = 'sim' | 'nao';

export type ParentescoCuidador = 'pai_mae' | 'filho_a' | 'conjuge' | 'outro_a';

export type TipoTransporteUHD =
  | 'transporte_proprio'
  | 'ambulancia_sentado'
  | 'ambulancia_cadeira_rodas'
  | 'ambulancia_maca'
  | 'outro';

export interface AvaliadorUHD {
  nome: string;
  numeroMecanografico: string;
}

export interface RascunhoAvaliacaoUHD {
  tipoAvaliacao: TipoAvaliacaoUHD | '';
  // Voluntariedade
  dataConsentimentoInformado: string; // YYYY-MM-DD
  // Critérios Sociais
  contactoDoente: string;
  cuidadorNaoAplicavelAutonomo: boolean;
  cuidadorNome: string;
  cuidadorParentesco: ParentescoCuidador | '';
  cuidadorTelefone: string;
  cuidadorTelemovel: string;
  condicoesHabitabilidade: RespostaSimNao | '';
  condicoesHabitabilidadeJustificacao: string;
  // Critérios Geográficos / Localização do internamento domiciliário
  ruaAvTravessa: string;
  numeroAndar: string;
  freguesiaLocalidadeCP: string;
  pontoReferencia: string;
  // Exequibilidade do tratamento
  terapeuticaDisponivel: RespostaSimNao | '';
  terapeuticaJustificacao: string;
  mcdtsProgramados: RespostaSimNao | '';
  mcdtsJustificacao: string;
  articulacaoOutrasEspecialidades: RespostaSimNao | '';
  articulacaoJustificacao: string;
  dispositivosMedicosDisponiveis: RespostaSimNao | '';
  dispositivosJustificacao: string;
  // Critérios Clínicos
  estabilidadeClinica: RespostaSimNao | '';
  // Admissão UHD
  admissaoUHD: RespostaSimNao | '';
  dataTransferenciaPrevista: string; // YYYY-MM-DD
  tipoTransporte: TipoTransporteUHD | '';
  outroTipoTransporte: string;
  motivosIncumprimento: MotivoIncumprimentoHFF[];
  outrosMotivosTexto: string;
  /** Fundamentação médica quando se admite apesar de critérios não cumpridos. */
  justificacaoExcecaoAdmissao: string;
  // Observações & Avaliado por
  observacoes: string;
  avaliadorMedico: AvaliadorUHD;
  avaliadorEnfermeiro: AvaliadorUHD;
  // Metadados discretos de pré-preenchimento
  origemAutopreenchimento: {
    dgs?: string;
    morada?: string;
    avaliador?: string;
    baseadoEmReavaliacao?: boolean;
  };
}

/** Rasto da decisão médica de admitir apesar de critérios não cumpridos. */
export interface ExcecaoAdmissaoUHD {
  motivos: string[];
  justificacao: string;
  semaforo: SemaforoDGS;
  policyVersion: string;
  autorizadoPorNome: string;
  autorizadoPorMecanografico: string;
}

export interface RegistoAvaliacaoUHD
  extends Omit<RascunhoAvaliacaoUHD, 'origemAutopreenchimento' | 'justificacaoExcecaoAdmissao'> {
  versao?: number;
  id: string;
  candidatoId: string;
  episodioId?: string;
  processo: string;
  nomeDoente: string;
  diagnostico: string;
  registadoEm: string;
  registadoPorNome: string;
  registadoPorMecanografico: string;
  tipoAvaliacao: TipoAvaliacaoUHD;
  admissaoUHD: RespostaSimNao;
  excecaoAdmissao?: ExcecaoAdmissaoUHD;
}



/**
 * Resultado de enviar um registo ao servidor, para a vista decidir o feedback e se limpa o formulário.
 * `em_fila`: guardado no dispositivo para envio posterior (fila offline dos comandos de terreno, Task 16).
 */
export type ResultadoEnvio = 'ok' | 'em_fila' | 'falhou';
