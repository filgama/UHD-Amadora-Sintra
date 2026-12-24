import type {
  AmostraBiologica,
  CandidatoSU,
  ConflitoSync,
  EpisodioUHD,
  EquipamentoHospitalar,
  EventoClinicoLog,
  ItemMala,
  MotivoRecusa,
  RegistoRecusa,
  SinaisVitais,
  TipoProcedimento,
} from '../types/uhd';
import {
  LABELS_MOTIVO_INCUMPRIMENTO_HFF,
  normalizarMotivoRecusaLegado,
  ORDEM_MOTIVOS_INCUMPRIMENTO_HFF,
} from './uhdAssessment';

// Smart Bag templates mapped to clinical procedures
const CONSUMIVEIS_POR_PROCEDIMENTO: Record<
  TipoProcedimento,
  Omit<ItemMala, 'id' | 'doentesRef'>[]
> = {
  antibioterapia_ev: [
    { nome: 'Cateter venoso periférico 20G', categoria: 'consumivel', quantidade: 1, unidade: 'un' },
    { nome: 'Soro fisiológico NaCl 0,9% 100 mL', categoria: 'medicacao', quantidade: 1, unidade: 'frasco' },
    { nome: 'Sistema de perfusão EV com filtro', categoria: 'consumivel', quantidade: 1, unidade: 'un' },
    { nome: 'Seringa 10 mL + agulha preparação', categoria: 'consumivel', quantidade: 2, unidade: 'un' },
    { nome: 'Compressas esterilizadas + Cloro-hexidina', categoria: 'consumivel', quantidade: 1, unidade: 'kit' },
  ],
  colheita_analitica: [
    { nome: 'Tubos vacutainer (EDTA + Bioquímica)', categoria: 'colheita', quantidade: 2, unidade: 'tubo' },
    { nome: 'Agulha butterfly 21G + adaptador', categoria: 'colheita', quantidade: 1, unidade: 'un' },
    { nome: 'Saco biosegurança + contentor térmico', categoria: 'colheita', quantidade: 1, unidade: 'kit' },
  ],
  penso_complexo: [
    { nome: 'Kit de penso estéril (pinça + tesoura)', categoria: 'consumivel', quantidade: 1, unidade: 'kit' },
    { nome: 'Penso hidrofibra com prata 10x10 cm', categoria: 'consumivel', quantidade: 1, unidade: 'un' },
    { nome: 'Soro fisiológico lavagem 250 mL', categoria: 'consumivel', quantidade: 1, unidade: 'frasco' },
  ],
  avaliacao_medica: [
    { nome: 'Kit exame objetivo (estetoscópio + otoscópio)', categoria: 'dispositivo', quantidade: 1, unidade: 'kit' },
    { nome: 'Tiras glicemia capilar + lancetas', categoria: 'consumivel', quantidade: 2, unidade: 'un' },
  ],
  oxigenoterapia_monitor: [
    { nome: 'Cânula nasal de oxigénio adulto', categoria: 'consumivel', quantidade: 1, unidade: 'un' },
    { nome: 'Oxímetro de pulso calibrado (reserva)', categoria: 'dispositivo', quantidade: 1, unidade: 'un' },
  ],
  diuretico_ev: [
    { nome: 'Furosemida 20 mg/2 mL ampola', categoria: 'medicacao', quantidade: 2, unidade: 'amp' },
    { nome: 'Seringa 10 mL + seringa 5 mL', categoria: 'consumivel', quantidade: 2, unidade: 'un' },
    { nome: 'Soro fisiológico lavagem 10 mL (flush)', categoria: 'consumivel', quantidade: 2, unidade: 'amp' },
  ],
};

/** Identifica o item e a quantidade verificada: se a quantidade mudar, volta a aparecer por preparar. */
export function chaveItemMala(equipaId: string, item: Pick<ItemMala, 'nome' | 'quantidade'>): string {
  return `${equipaId}::${item.nome}::${item.quantidade}`;
}

export function gerarMalaEquipa(
  equipaId: string,
  episodios: EpisodioUHD[]
): ItemMala[] {
  const mapa = new Map<string, ItemMala>();

  const atribuidos = episodios.filter(
    (e) =>
      e.equipaId === equipaId &&
      e.estado !== 'alta_concluida' &&
      e.estado !== 'alerta_su'
  );

  for (const ep of atribuidos) {
    for (const proc of ep.procedimentos) {
      const itens = CONSUMIVEIS_POR_PROCEDIMENTO[proc] ?? [];
      for (const item of itens) {
        const key = `${item.categoria}::${item.nome}`;
        const existente = mapa.get(key);
        if (existente) {
          existente.quantidade += item.quantidade;
          if (!existente.doentesRef.includes(ep.nome)) {
            existente.doentesRef.push(ep.nome);
          }
        } else {
          mapa.set(key, {
            id: `mala-${equipaId}-${mapa.size + 1}`,
            nome: item.nome,
            categoria: item.categoria,
            quantidade: item.quantidade,
            unidade: item.unidade,
            doentesRef: [ep.nome],
          });
        }
      }
    }
  }

  return Array.from(mapa.values()).sort((a, b) =>
    a.categoria.localeCompare(b.categoria) || a.nome.localeCompare(b.nome)
  );
}

/** PAD (mmHg): limites por confirmar por um clínico (docs/fase-0/perguntas-por-confirmar.md, ponto 10). */
const PAD_CRITICA_BAIXA = 50;
const PAD_ELEVADA = 100;
const PAD_CRITICA_ALTA = 110;

// Erasmus 2026 protocol: 60-min reassessment rule for mild deviations to reduce alert fatigue
export function classificarSinaisVitais(sv: SinaisVitais): {
  nivel: 'normal' | 'desvio_ligeiro' | 'critico';
  motivos: string[];
  acaoRecomendada: string;
} {
  const criticos: string[] = [];
  const ligeiros: string[] = [];

  if (sv.pas < 90 || sv.pas > 180) criticos.push(`PAS ${sv.pas} mmHg`);
  else if (sv.pas < 100 || sv.pas > 150) ligeiros.push(`PAS ${sv.pas} mmHg`);

  if (sv.pad < PAD_CRITICA_BAIXA || sv.pad >= PAD_CRITICA_ALTA) criticos.push(`PAD ${sv.pad} mmHg`);
  else if (sv.pad >= PAD_ELEVADA) ligeiros.push(`PAD ${sv.pad} mmHg`);

  if (sv.fc < 50 || sv.fc > 125) criticos.push(`FC ${sv.fc} bpm`);
  else if (sv.fc < 60 || sv.fc > 120) ligeiros.push(`FC ${sv.fc} bpm`);

  if (sv.spo2 < 90) criticos.push(`SpO2 ${sv.spo2}%`);
  else if (sv.spo2 < 94) ligeiros.push(`SpO2 ${sv.spo2}%`);

  if (sv.temp >= 39.0 || sv.temp < 35.5) criticos.push(`Temp ${sv.temp.toFixed(1)} °C`);
  else if (sv.temp >= 37.8) ligeiros.push(`Febrícula ${sv.temp.toFixed(1)} °C`);

  if (criticos.length > 0) {
    return {
      nivel: 'critico',
      motivos: criticos,
      acaoRecomendada: 'Escalar imediatamente ao médico UHD no Command Center.',
    };
  }
  if (ligeiros.length > 0) {
    return {
      nivel: 'desvio_ligeiro',
      motivos: ligeiros,
      acaoRecomendada:
        'Protocolo anti-fadiga de alertas: agendar reavaliação em 60 minutos antes de escalar.',
    };
  }
  return {
    nivel: 'normal',
    motivos: [],
    acaoRecomendada: 'Parâmetros dentro dos limites clínicos esperados.',
  };
}

// Reverse Logistics: Blood sample stability countdown
export function calcularEstabilidadeAmostra(
  amostra: AmostraBiologica,
  agoraMs = Date.now()
): {
  minutosRestantes: number;
  estadoTempo: 'ok' | 'atencao' | 'expirada';
} {
  if (amostra.estado === 'entregue_laboratorio') {
    return { minutosRestantes: 0, estadoTempo: 'ok' };
  }
  const decorridosMin = Math.floor((agoraMs - amostra.colhidaEmMs) / 60000);
  const minutosRestantes = amostra.limiteEstabilidadeMin - decorridosMin;
  if (minutosRestantes <= 0) {
    return { minutosRestantes: 0, estadoTempo: 'expirada' };
  }
  if (minutosRestantes <= 45) {
    return { minutosRestantes, estadoTempo: 'atencao' };
  }
  return { minutosRestantes, estadoTempo: 'ok' };
}

// Reverse Logistics: Equipment state machine transition
export function proximoEstadoEquipamento(
  atual: EquipamentoHospitalar['estado']
): EquipamentoHospitalar['estado'] {
  switch (atual) {
    case 'em_domicilio':
      return 'recolhido';
    case 'recolhido':
      return 'higienizacao_qa';
    case 'higienizacao_qa':
      return 'pronto';
    case 'pronto':
      return 'pronto';
  }
}

// Append-only offline synchronization with conflict detection (never silently overwrites)
export function sincronizarEventosOffline(
  eventosPendentes: EventoClinicoLog[],
  episodiosServidor: EpisodioUHD[]
): {
  eventosSincronizados: EventoClinicoLog[];
  novosConflitos: ConflitoSync[];
} {
  const mapaEpisodios = new Map(episodiosServidor.map((e) => [e.id, e]));
  const novosConflitos: ConflitoSync[] = [];
  const eventosSincronizados: EventoClinicoLog[] = [];

  for (const ev of eventosPendentes) {
    const ep = mapaEpisodios.get(ev.episodioId);
    const houveAlteracaoPrescricao =
      ep &&
      (ev.tipo === 'administracao_terapeutica' || ev.tipo === 'check_out') &&
      ep.prescricao.versao > ev.basePrescricaoVersao;

    if (houveAlteracaoPrescricao && ep) {
      novosConflitos.push({
        id: `conf-${ev.id}`,
        episodioId: ep.id,
        nomeDoente: ep.nome,
        eventoLocal: { ...ev, sincronizado: true },
        prescricaoServidor: ep.prescricao,
        detetadoEm: new Date().toISOString(),
        resolvido: false,
      });
    }

    eventosSincronizados.push({
      ...ev,
      sincronizado: true,
    });
  }

  return { eventosSincronizados, novosConflitos };
}

// Synthetic HL7 ADT^A04 / ORU^R01 generator (Amadora & Sintra realistic cases)
const TEMPLATES_HL7: Omit<CandidatoSU, 'id' | 'hl7Timestamp' | 'hl7Raw' | 'estadoTriagem'>[] = [
  {
    processo: 'HFF-2026-8941',
    nome: 'Armando José Ferreira',
    idade: 69,
    sexo: 'M',
    diagnostico: 'Celulite do membro inferior direito',
    codigoDiagnostico: 'L03',
    sinaisVitais: {
      pas: 134,
      pad: 78,
      fc: 84,
      spo2: 96,
      temp: 37.6,
      lactato: 1.2,
      pcr: 9.4,
      registadoEm: 'Agora',
    },
    moradaFiscalHL7: 'Av. D. Nuno Álvares Pereira 42 2º Esq, 2700-258 Amadora',
    moradaInternamento: {
      texto: 'Av. D. Nuno Álvares Pereira 42 2º Esq',
      codigoPostal: '2700-258',
      freguesia: 'Venteira',
      concelho: 'Amadora',
      coords: { lat: 38.7556, lon: -9.2361 },
      confiancaGeocoder: 'alta',
      pinConfirmadoManualmente: false,
    },
    procedimentosPrevistos: ['antibioterapia_ev', 'colheita_analitica'],
    janelaHorariaSugerida: { inicio: '09:00', fim: '10:00' },
    competenciaNecessaria: 'enfermeiro_especialista',
    duracaoVisitaMin: 30,
    hl7Tipo: 'ADT^A04',
    validacao: {
      cuidador24h: false,
      condicoesHabitacao: false,
      consentimentoInformado: false,
      contactoValidado: false,
      telefoneContacto: '914 820 311',
      observacoes: '',
    },
  },
  {
    processo: 'HFF-2026-8942',
    nome: 'Maria Graciete Nogueira',
    idade: 77,
    sexo: 'F',
    diagnostico: 'Pielonefrite aguda não complicada',
    codigoDiagnostico: 'N10',
    sinaisVitais: {
      pas: 122,
      pad: 72,
      fc: 92,
      spo2: 95,
      temp: 38.1,
      lactato: 1.5,
      pcr: 12.1,
      registadoEm: 'Agora',
    },
    moradaFiscalHL7: 'R. Dr. Ant.º José Almeida Lt 4 3º Dto, Agualva',
    moradaInternamento: {
      texto: 'R. Dr. Ant.º José Almeida Lt 4 3º Dto',
      codigoPostal: '2735-064',
      freguesia: 'Agualva e Mira-Sintra',
      concelho: 'Sintra',
      coords: { lat: 38.7718, lon: -9.2981 },
      confiancaGeocoder: 'baixa',
      pinConfirmadoManualmente: false,
    },
    procedimentosPrevistos: ['antibioterapia_ev', 'avaliacao_medica'],
    janelaHorariaSugerida: { inicio: '08:30', fim: '09:30' },
    competenciaNecessaria: 'medico',
    duracaoVisitaMin: 35,
    hl7Tipo: 'ORU^R01',
    validacao: {
      cuidador24h: true,
      condicoesHabitacao: true,
      consentimentoInformado: false,
      contactoValidado: true,
      telefoneContacto: '962 411 908',
      observacoes: 'Filha reside no mesmo prédio.',
    },
  },
  {
    processo: 'HFF-2026-8943',
    nome: 'Carlos Alberto Vasconcelos',
    idade: 64,
    sexo: 'M',
    diagnostico: 'Pneumonia adquirida na comunidade com choque séptico',
    codigoDiagnostico: 'J18',
    criterioExclusaoAbsoluta: 'Sépsis grave / hipotensão refratária (PAS 82 mmHg, Lactato 3.6)',
    sinaisVitais: {
      pas: 82,
      pad: 50,
      fc: 124,
      spo2: 88,
      temp: 39.4,
      lactato: 3.6,
      pcr: 24.5,
      registadoEm: 'Agora',
    },
    moradaFiscalHL7: 'Estrada de Colares 118, 2705-351 Sintra',
    moradaInternamento: {
      texto: 'Estrada de Colares 118',
      codigoPostal: '2705-351',
      freguesia: 'Colares',
      concelho: 'Sintra',
      coords: { lat: 38.7985, lon: -9.4465 },
      confiancaGeocoder: 'alta',
      pinConfirmadoManualmente: false,
    },
    procedimentosPrevistos: ['antibioterapia_ev'],
    janelaHorariaSugerida: { inicio: '10:00', fim: '11:00' },
    competenciaNecessaria: 'medico',
    duracaoVisitaMin: 40,
    hl7Tipo: 'ADT^A08',
    validacao: {
      cuidador24h: false,
      condicoesHabitacao: false,
      consentimentoInformado: false,
      contactoValidado: false,
      telefoneContacto: '918 552 041',
      observacoes: '',
    },
  },
];

export function gerarCandidatoHL7(contador: number, agora: Date = new Date()): CandidatoSU {
  const tpl = TEMPLATES_HL7[contador % TEMPLATES_HL7.length];
  const now = agora;
  const stamp = now.toISOString().replace(/[-:T.]/g, '').slice(0, 14);
  const proc = `${tpl.processo}-${contador + 1}`;
  const hl7Raw = [
    `MSH|^~\\&|SU_HFF|ULS_AMADORA_SINTRA|UHD_PILOTO|HFF|${stamp}||${tpl.hl7Tipo}|MSG${stamp}|P|2.5`,
    `PID|1||${proc}^^^HFF||${tpl.nome.toUpperCase().replace(/\s+/g, '^')}||${2026 - tpl.idade}0412|${tpl.sexo}|||${tpl.moradaFiscalHL7}`,
    `DG1|1|ICD10|${tpl.codigoDiagnostico}^${tpl.diagnostico}||${stamp}|A`,
    `OBX|1|NM|PAS^Pressao Sistolica||${tpl.sinaisVitais.pas}|mmHg|||N`,
    `OBX|2|NM|SPO2^Saturacao O2||${tpl.sinaisVitais.spo2}|%|||N`,
  ].join('\n');

  return {
    ...tpl,
    id: `cand-hl7-${now.getTime()}-${contador}`,
    processo: proc,
    hl7Timestamp: now.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' }),
    hl7Raw,
    estadoTriagem: 'pendente',
  };
}

// Executive Board KPIs ("Camas Libertadas no Hospital")
export function calcularMetricasGestao(
  episodios: EpisodioUHD[],
  candidatos: CandidatoSU[],
  recusas: RegistoRecusa[],
  kmPoupadosHoje: number
) {
  // Só o que está registado: sem parcelas fixas nem projeções.
  const episodiosAtivos = episodios.filter((e) => e.estado !== 'alta_concluida');
  const diasEmCasa = episodiosAtivos.reduce((acc, ep) => acc + ep.diaInternamento, 0);

  const totalTriados =
    candidatos.filter((c) => c.estadoTriagem !== 'pendente').length +
    episodios.length +
    recusas.length;
  const admitidosTotal =
    candidatos.filter((c) => c.estadoTriagem === 'admitido').length + episodios.length;
  const taxaConversaoPct =
    totalTriados > 0 ? Math.round((admitidosTotal / totalTriados) * 100) : null;

  const motivosContagem = ORDEM_MOTIVOS_INCUMPRIMENTO_HFF.reduce(
    (acc, codigo) => {
      acc[codigo] = 0;
      return acc;
    },
    {} as Record<MotivoRecusa, number>
  );

  for (const r of recusas) {
    const lista = r.motivos && r.motivos.length > 0 ? r.motivos : [r.motivo];
    const unicos = Array.from(new Set(lista.map((m) => normalizarMotivoRecusaLegado(m))));
    for (const motivo of unicos) {
      motivosContagem[motivo] = (motivosContagem[motivo] ?? 0) + 1;
    }
  }

  return {
    camasVirtuaisOcupadas: episodiosAtivos.length,
    diasEmCasa,
    taxaConversaoPct,
    totalTriados,
    kmPoupadosHoje,
    motivosContagem,
  };
}

export const LABELS_MOTIVO_RECUSA: Record<MotivoRecusa, string> = LABELS_MOTIVO_INCUMPRIMENTO_HFF;

export const LABELS_PROCEDIMENTO: Record<TipoProcedimento, string> = {
  antibioterapia_ev: 'Antibioterapia EV 12/12h',
  colheita_analitica: 'Colheita analítica',
  penso_complexo: 'Penso complexo',
  avaliacao_medica: 'Avaliação médica',
  oxigenoterapia_monitor: 'Monitorização O2',
  diuretico_ev: 'Diurético EV',
};
