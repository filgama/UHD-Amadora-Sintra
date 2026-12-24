import type {
  MoradaClinica,
  CandidatoSU,
  MotivoIncumprimentoHFF,
  ParentescoCuidador,
  PerfilUtilizador,
  RascunhoAvaliacaoUHD,
  RegistoAvaliacaoUHD,
  RegistoRecusa,
  ResultadoDecisaoDGS,
  TipoAvaliacaoUHD,
  TipoTransporteUHD,
} from '../types/uhd';
import { dataLisboa } from '../../shared/datas';
import { dataOuVazio } from '../../shared/esquemaFormularios';

export const MAX_JUSTIFICACAO_CHARS = 1500;
export const MAX_OBSERVACOES_AVALIACAO_CHARS = 2000;
export const MIN_JUSTIFICACAO_EXCECAO_CHARS = 20;

export const LABELS_TIPO_AVALIACAO_UHD: Record<TipoAvaliacaoUHD, string> = {
  primeira_avaliacao: '1ª Avaliação',
  reavaliacao: 'Reavaliação',
};

export const LABELS_PARENTESCO_CUIDADOR: Record<ParentescoCuidador, string> = {
  pai_mae: 'Pai/Mãe',
  filho_a: 'Filho(a)',
  conjuge: 'Cônjuge',
  outro_a: 'Outro(a)',
};

export const ORDEM_PARENTESCOS_CUIDADOR: ParentescoCuidador[] = [
  'pai_mae',
  'filho_a',
  'conjuge',
  'outro_a',
];

export const LABELS_TIPO_TRANSPORTE_UHD: Record<TipoTransporteUHD, string> = {
  transporte_proprio: 'Transporte próprio (Declaração de responsabilização)',
  ambulancia_sentado: 'Ambulância, sentado',
  ambulancia_cadeira_rodas: 'Ambulância em cadeira de rodas',
  ambulancia_maca: 'Ambulância em maca',
  outro: 'Outro',
};

export const ORDEM_TIPOS_TRANSPORTE_UHD: TipoTransporteUHD[] = [
  'transporte_proprio',
  'ambulancia_sentado',
  'ambulancia_cadeira_rodas',
  'ambulancia_maca',
  'outro',
];

export const ORDEM_MOTIVOS_INCUMPRIMENTO_HFF: MotivoIncumprimentoHFF[] = [
  'voluntariedade_nao_comprovada',
  'criterios_sociais',
  'criterios_clinicos',
  'criterios_geograficos',
  'exequibilidade_nao_garantida',
  'dependencia_substancias_alcool',
  'ideacao_suicida_psicose',
  'incapacidade_mental',
  'incapacidade_fisica_emocional',
  'sem_vaga_uhd',
  'outros',
];

export const LABELS_MOTIVO_INCUMPRIMENTO_HFF: Record<MotivoIncumprimentoHFF, string> = {
  voluntariedade_nao_comprovada: 'Voluntariedade do doente e cuidador não comprovada',
  criterios_sociais: 'Critérios sociais, não reunidos',
  criterios_clinicos: 'Critérios clínicos, não reunidos',
  criterios_geograficos: 'Critérios geográficos, não reunidos',
  exequibilidade_nao_garantida: 'A exequibilidade do tratamento não está garantida',
  dependencia_substancias_alcool:
    'Dependência a substâncias ilícitas ou dependência alcoólica com consumos ativos',
  ideacao_suicida_psicose: 'Ideação suicida, agitação psicomotora e/ou psicose aguda',
  incapacidade_mental:
    'Incapacidade mental do doente e/ou do familiar/cuidador que condicione a compreensão dos cuidados necessários e os tratamentos prescritos',
  incapacidade_fisica_emocional:
    'Incapacidade física/ emocional que impeça quando necessário, a colaboração do doente ou do seu familiar/cuidador',
  sem_vaga_uhd: 'Vaga em UHD não disponível',
  outros: 'Outros',
};

export const LABELS_CURTOS_MOTIVO_HFF: Record<MotivoIncumprimentoHFF, string> = {
  voluntariedade_nao_comprovada: 'Voluntariedade não comprovada',
  criterios_sociais: 'Critérios sociais não reunidos',
  criterios_clinicos: 'Critérios clínicos não reunidos',
  criterios_geograficos: 'Critérios geográficos não reunidos',
  exequibilidade_nao_garantida: 'Exequibilidade do tratamento não garantida',
  dependencia_substancias_alcool: 'Dependência substâncias / álcool ativos',
  ideacao_suicida_psicose: 'Ideação suicida / agitação / psicose aguda',
  incapacidade_mental: 'Incapacidade mental doente/cuidador',
  incapacidade_fisica_emocional: 'Incapacidade física/emocional',
  sem_vaga_uhd: 'Vaga em UHD não disponível',
  outros: 'Outros motivos',
};

const MAPA_MOTIVOS_LEGADOS: Record<string, MotivoIncumprimentoHFF> = {
  sem_cuidador_24h: 'criterios_sociais',
  condicoes_habitacao: 'criterios_sociais',
  habitacao_inadequada: 'criterios_sociais',
  recusa_doente_familia: 'voluntariedade_nao_comprovada',
  fora_isocrona: 'criterios_geograficos',
  fora_area_geografica: 'criterios_geograficos',
  instabilidade_clinica: 'criterios_clinicos',
  sem_capacidade_uhd: 'sem_vaga_uhd',
};

export function normalizarMotivoRecusaLegado(raw: string): MotivoIncumprimentoHFF {
  if (ORDEM_MOTIVOS_INCUMPRIMENTO_HFF.includes(raw as MotivoIncumprimentoHFF)) {
    return raw as MotivoIncumprimentoHFF;
  }
  return MAPA_MOTIVOS_LEGADOS[raw] ?? 'outros';
}

export function normalizarRegistoRecusa(registo: RegistoRecusa): RegistoRecusa {
  const motivoPrincipal = normalizarMotivoRecusaLegado(registo.motivo);
  const listaBruta =
    registo.motivos && registo.motivos.length > 0 ? registo.motivos : [motivoPrincipal];
  const motivosNormalizados = Array.from(
    new Set(listaBruta.map((m) => normalizarMotivoRecusaLegado(m)))
  );
  return {
    ...registo,
    motivo: motivosNormalizados[0] ?? motivoPrincipal,
    motivos: motivosNormalizados,
  };
}

export function decomporMoradaInternamento(candidato: CandidatoSU): {
  ruaAvTravessa: string;
  numeroAndar: string;
  freguesiaLocalidadeCP: string;
} {
  const textoLimpo = candidato.moradaInternamento.texto
    .split(',')[0]
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .trim();

  // Matches street name followed by door/lot/floor number (e.g. "Av. dos Bons Amigos 54 4º Esq" or "R. Dr. Ant.º José Almeida Lt 12 2º Dto")
  const match = textoLimpo.match(/^(.+?)\s+((?:Lt\.?\s*)?\d+.*)$/i);
  const ruaAvTravessa = match ? match[1].trim() : textoLimpo;
  const numeroAndar = match ? match[2].trim() : '';

  const partesLocalidade = [
    candidato.moradaInternamento.freguesia,
    candidato.moradaInternamento.concelho,
    candidato.moradaInternamento.codigoPostal,
  ].filter(Boolean);

  return {
    ruaAvTravessa,
    numeroAndar,
    freguesiaLocalidadeCP: partesLocalidade.join(', '),
  };
}

const ruaNormalizada = (texto: string) =>
  texto.split(',')[0].replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Lê «Freguesia, Concelho, 0000-000». O concelho fica `undefined` se a freguesia mudou e ninguém o escreveu:
 * nunca se supõe o da morada antiga.
 */
export function lerLocalidade(
  texto: string,
  atual: MoradaClinica
): { freguesia: string; concelho?: MoradaClinica['concelho']; codigoPostal: string } {
  const cp = texto.match(/\b\d{4}-\d{3}\b/)?.[0];
  const partes = texto
    .replace(/\b\d{4}-\d{3}\b/, ',')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (partes.length === 0) return { freguesia: atual.freguesia, concelho: atual.concelho, codigoPostal: cp ?? atual.codigoPostal };
  const mesmaFreguesia = partes[0].toLowerCase() === atual.freguesia.toLowerCase();
  const doPiloto = (['Amadora', 'Sintra'] as const).find((c) =>
    partes.some((p) => p.toLowerCase() === c.toLowerCase())
  );
  return {
    freguesia: partes[0],
    concelho: doPiloto ?? (partes.length > 1 ? 'Outro' : mesmaFreguesia ? atual.concelho : undefined),
    codigoPostal: cp ?? (mesmaFreguesia ? atual.codigoPostal : ''),
  };
}

/**
 * Morada com o que a pessoa corrigiu. Se a rua ou a localidade mudaram, as coordenadas são da casa antiga:
 * a localização volta a ficar por confirmar no mapa.
 */
export function corrigirMorada(
  atual: MoradaClinica,
  nova: Partial<Pick<MoradaClinica, 'texto' | 'freguesia' | 'concelho' | 'codigoPostal'>>
): MoradaClinica {
  const texto = nova.texto?.trim() || atual.texto;
  const depois = { ...atual, ...nova, texto, concelho: nova.concelho ?? atual.concelho };
  const mudou =
    ruaNormalizada(texto) !== ruaNormalizada(atual.texto) ||
    depois.freguesia.toLowerCase() !== atual.freguesia.toLowerCase() ||
    depois.concelho !== atual.concelho;
  return mudou ? { ...depois, confiancaGeocoder: 'baixa', pinConfirmadoManualmente: false } : depois;
}

/** A localização no mapa serve para navegar (não é uma morada mudada ou mal localizada). */
export function localizacaoFiavel(m: MoradaClinica): boolean {
  return m.confiancaGeocoder !== 'baixa' || m.pinConfirmadoManualmente;
}

export function comporTextoMorada(ruaAvTravessa: string, numeroAndar: string): string {
  const rua = ruaAvTravessa.trim();
  const num = numeroAndar.trim();
  if (rua && num) return `${rua} ${num}`;
  return rua || num;
}

export function formatarResumoCuidador(
  rascunho: Pick<
    RascunhoAvaliacaoUHD,
    | 'cuidadorNaoAplicavelAutonomo'
    | 'cuidadorNome'
    | 'cuidadorParentesco'
    | 'cuidadorTelemovel'
    | 'cuidadorTelefone'
    | 'contactoDoente'
  >
): string {
  if (rascunho.cuidadorNaoAplicavelAutonomo) {
    const tel = rascunho.contactoDoente.trim();
    return tel ? `Doente autónomo · Tel. ${tel}` : 'Doente autónomo (sem cuidador obrigatório)';
  }
  const nome = rascunho.cuidadorNome.trim();
  const parentesco = rascunho.cuidadorParentesco
    ? LABELS_PARENTESCO_CUIDADOR[rascunho.cuidadorParentesco]
    : '';
  const contacto = rascunho.cuidadorTelemovel.trim() || rascunho.cuidadorTelefone.trim();
  const partes = [
    nome && parentesco ? `${nome} (${parentesco})` : nome || parentesco,
    contacto,
  ].filter(Boolean);

  if (partes.length > 0) return partes.join(' · ');
  return rascunho.contactoDoente.trim() || 'Por confirmar na 1ª visita';
}

export function inferirMotivosSugeridosDGS(
  decisaoDGS: ResultadoDecisaoDGS,
  vagasDisponiveis: number
): MotivoIncumprimentoHFF[] {
  const sugeridos = new Set<MotivoIncumprimentoHFF>();

  for (const regra of decisaoDGS.failedRules) {
    if (regra.categoria === 'diagnostico' || regra.categoria === 'estabilidade' || regra.categoria === 'idade') {
      sugeridos.add('criterios_clinicos');
    } else if (regra.categoria === 'geografia') {
      sugeridos.add('criterios_geograficos');
    } else if (regra.categoria === 'social') {
      sugeridos.add('criterios_sociais');
    }
  }

  if (vagasDisponiveis <= 0) {
    sugeridos.add('sem_vaga_uhd');
  }

  return Array.from(sugeridos);
}

export function hojeISODate(now = new Date()): string {
  return dataLisboa(now);
}

export function gerarRascunhoAvaliacaoUHD(params: {
  candidato: CandidatoSU;
  decisaoDGS: ResultadoDecisaoDGS;
  perfilAtivo: PerfilUtilizador;
  avaliacaoAnterior?: RegistoAvaliacaoUHD;
  vagasDisponiveis: number;
  hojeISO?: string;
}): RascunhoAvaliacaoUHD {
  const { candidato, decisaoDGS, perfilAtivo, avaliacaoAnterior, vagasDisponiveis } = params;
  const hoje = params.hojeISO ?? hojeISODate();

  const isMedicoAD =
    perfilAtivo.role === 'medico_uhd' || perfilAtivo.role === 'direcao_clinica';
  const isEnfermeiroAD = perfilAtivo.role === 'enfermeiro_uhd';

  const avaliadorMedico = isMedicoAD
    ? { nome: perfilAtivo.nome, numeroMecanografico: perfilAtivo.numeroMecanografico }
    : { nome: '', numeroMecanografico: '' };

  const avaliadorEnfermeiro = isEnfermeiroAD
    ? { nome: perfilAtivo.nome, numeroMecanografico: perfilAtivo.numeroMecanografico }
    : { nome: '', numeroMecanografico: '' };

  const temFalhaClinicaDGS = decisaoDGS.failedRules.some(
    (r) => r.categoria === 'diagnostico' || r.categoria === 'estabilidade' || r.categoria === 'idade'
  );
  // A estabilidade responde-a sempre quem avalia; só se antecipa o «não» dos critérios que falham.
  const estabilidadeSugerida: 'nao' | '' = temFalhaClinicaDGS ? 'nao' : '';
  const motivosSugeridos = inferirMotivosSugeridosDGS(decisaoDGS, vagasDisponiveis);

  // When re-evaluating, inherit prior details cleanly while refreshing evaluator & type
  if (avaliacaoAnterior) {
    const sugerirAdmissao: 'sim' | 'nao' | '' =
      decisaoDGS.semaforo === 'verde' && vagasDisponiveis > 0
        ? 'sim'
        : decisaoDGS.semaforo === 'vermelho' || vagasDisponiveis === 0
          ? 'nao'
          : '';

    return {
      tipoAvaliacao: 'reavaliacao',
      dataConsentimentoInformado:
        // Nunca se supõe: é a data que está no documento assinado.
        avaliacaoAnterior.dataConsentimentoInformado || '',
      contactoDoente:
        avaliacaoAnterior.contactoDoente || candidato.validacao.telefoneContacto || '',
      cuidadorNaoAplicavelAutonomo: avaliacaoAnterior.cuidadorNaoAplicavelAutonomo,
      cuidadorNome: avaliacaoAnterior.cuidadorNome,
      cuidadorParentesco: avaliacaoAnterior.cuidadorParentesco,
      cuidadorTelefone: avaliacaoAnterior.cuidadorTelefone,
      cuidadorTelemovel: avaliacaoAnterior.cuidadorTelemovel,
      condicoesHabitabilidade:
        avaliacaoAnterior.condicoesHabitabilidade ||
        (candidato.validacao.condicoesHabitacao ? 'sim' : ''),
      condicoesHabitabilidadeJustificacao: avaliacaoAnterior.condicoesHabitabilidadeJustificacao,
      ruaAvTravessa:
        avaliacaoAnterior.ruaAvTravessa || decomporMoradaInternamento(candidato).ruaAvTravessa,
      numeroAndar:
        avaliacaoAnterior.numeroAndar || decomporMoradaInternamento(candidato).numeroAndar,
      freguesiaLocalidadeCP:
        avaliacaoAnterior.freguesiaLocalidadeCP ||
        decomporMoradaInternamento(candidato).freguesiaLocalidadeCP,
      pontoReferencia: avaliacaoAnterior.pontoReferencia,
      terapeuticaDisponivel: avaliacaoAnterior.terapeuticaDisponivel || '',
      terapeuticaJustificacao: avaliacaoAnterior.terapeuticaJustificacao,
      mcdtsProgramados: avaliacaoAnterior.mcdtsProgramados || '',
      mcdtsJustificacao: avaliacaoAnterior.mcdtsJustificacao,
      articulacaoOutrasEspecialidades: avaliacaoAnterior.articulacaoOutrasEspecialidades || '',
      articulacaoJustificacao: avaliacaoAnterior.articulacaoJustificacao,
      dispositivosMedicosDisponiveis: avaliacaoAnterior.dispositivosMedicosDisponiveis || '',
      dispositivosJustificacao: avaliacaoAnterior.dispositivosJustificacao,
      estabilidadeClinica: estabilidadeSugerida,
      admissaoUHD: sugerirAdmissao,
      dataTransferenciaPrevista: avaliacaoAnterior.dataTransferenciaPrevista || hoje,
      tipoTransporte: avaliacaoAnterior.tipoTransporte || 'ambulancia_sentado',
      outroTipoTransporte: avaliacaoAnterior.outroTipoTransporte,
      motivosIncumprimento:
        sugerirAdmissao === 'nao'
          ? motivosSugeridos.length > 0
            ? motivosSugeridos
            : avaliacaoAnterior.motivosIncumprimento
          : [],
      outrosMotivosTexto: avaliacaoAnterior.outrosMotivosTexto,
      // Cada exceção exige fundamentação própria: não se herda da avaliação anterior
      justificacaoExcecaoAdmissao: '',
      observacoes: avaliacaoAnterior.observacoes,
      avaliadorMedico,
      avaliadorEnfermeiro,
      origemAutopreenchimento: {
        dgs: `Motor ${decisaoDGS.policyVersion}`,
        morada: 'Herdada da avaliação anterior',
        avaliador: `${perfilAtivo.nome} (AD Nº ${perfilAtivo.numeroMecanografico})`,
        baseadoEmReavaliacao: true,
      },
    };
  }

  const morada = decomporMoradaInternamento(candidato);
  const sugerirAdmissao: 'sim' | 'nao' | '' =
    decisaoDGS.semaforo === 'vermelho' || vagasDisponiveis === 0
      ? 'nao'
      : decisaoDGS.semaforo === 'verde'
        ? 'sim'
        : '';

  // Infer caregiver hint from observation notes when available (editable)
  const obsLower = candidato.validacao.observacoes.toLowerCase();
  const parentescoInferido: ParentescoCuidador | '' = obsLower.includes('filh')
    ? 'filho_a'
    : obsLower.includes('cônjuge') || obsLower.includes('espos') || obsLower.includes('marid')
      ? 'conjuge'
      : obsLower.includes('pai') || obsLower.includes('mãe')
        ? 'pai_mae'
        : obsLower.includes('neta') || obsLower.includes('sobrinh')
          ? 'outro_a'
          : '';

  return {
    tipoAvaliacao: 'primeira_avaliacao',
    dataConsentimentoInformado: '',
    contactoDoente: candidato.validacao.telefoneContacto ?? '',
    cuidadorNaoAplicavelAutonomo: false,
    cuidadorNome: '',
    cuidadorParentesco: parentescoInferido,
    cuidadorTelefone: '',
    cuidadorTelemovel: candidato.validacao.cuidador24h ? candidato.validacao.telefoneContacto : '',
    condicoesHabitabilidade: candidato.validacao.condicoesHabitacao ? 'sim' : '',
    condicoesHabitabilidadeJustificacao: '',
    ruaAvTravessa: morada.ruaAvTravessa,
    numeroAndar: morada.numeroAndar,
    freguesiaLocalidadeCP: morada.freguesiaLocalidadeCP,
    pontoReferencia: '',
    terapeuticaDisponivel: '',
    terapeuticaJustificacao: '',
    mcdtsProgramados: '',
    mcdtsJustificacao: '',
    articulacaoOutrasEspecialidades: '',
    articulacaoJustificacao: '',
    dispositivosMedicosDisponiveis: '',
    dispositivosJustificacao: '',
    estabilidadeClinica: estabilidadeSugerida,
    admissaoUHD: sugerirAdmissao,
    dataTransferenciaPrevista: hoje,
    tipoTransporte: 'ambulancia_sentado',
    outroTipoTransporte: '',
    motivosIncumprimento: sugerirAdmissao === 'nao' ? motivosSugeridos : [],
    outrosMotivosTexto: '',
    justificacaoExcecaoAdmissao: '',
    observacoes: candidato.validacao.observacoes ?? '',
    avaliadorMedico,
    avaliadorEnfermeiro,
    origemAutopreenchimento: {
      dgs: `Motor ${decisaoDGS.policyVersion}`,
      morada: 'HL7 + Morada UHD',
      avaliador: `${perfilAtivo.nome} (AD Nº ${perfilAtivo.numeroMecanografico})`,
      baseadoEmReavaliacao: false,
    },
  };
}

export interface ResultadoValidacaoAvaliacaoUHD {
  valido: boolean;
  errosPorCampo: Record<string, string>;
}

const CAMPOS_CRITERIO_ADMISSAO = [
  ['condicoesHabitabilidade', 'Condições de habitabilidade não adequadas'],
  ['terapeuticaDisponivel', 'Terapêutica não disponível'],
  ['mcdtsProgramados', "MCDT's não programados"],
  ['articulacaoOutrasEspecialidades', 'Articulação com outras especialidades não assegurada'],
  ['dispositivosMedicosDisponiveis', 'Dispositivos médicos não disponíveis'],
  ['estabilidadeClinica', 'Sem estabilidade clínica'],
] as const;

/** Critérios não cumpridos que só uma decisão médica fundamentada pode ultrapassar. */
export function listarMotivosExcecaoAdmissao(
  rascunho: RascunhoAvaliacaoUHD,
  decisaoDGS: ResultadoDecisaoDGS
): string[] {
  if (rascunho.admissaoUHD !== 'sim') return [];
  return [
    ...decisaoDGS.failedRules.map((r) => `${r.label}: ${r.detalhe}`),
    ...CAMPOS_CRITERIO_ADMISSAO.filter(([campo]) => rascunho[campo] === 'nao').map(
      ([, label]) => label
    ),
  ];
}

export function podeAutorizarExcecaoAdmissao(perfil: PerfilUtilizador): boolean {
  return perfil.role === 'medico_uhd' || perfil.role === 'direcao_clinica';
}

/**
 * Mirrors exact conditional mandatory rules of Soarian HFF_UHD_Avaliacao:
 * - tipoAvaliacao & admissaoUHD are always required.
 * - When admissaoUHD === 'sim': all 9 starred admission criteria are REQUIRED (habitability, 3 address parts, 4 feasibility items, clinical stability) + bed availability + 'Outro' transport specification if selected.
 * - When admissaoUHD === 'nao': all 9 starred fields become OPTIONAL, and >= 1 of the 11 official non-compliance reasons is REQUIRED (+ 'Outros' text if selected).
 *
 * Em qualquer decisão, a data do consentimento informado, se preenchida, tem de ser uma data real e não
 * posterior a `contexto.hoje` (dia de Lisboa, YYYY-MM-DD, dado por quem chama). Não admite exceção.
 *
 * Regras adicionais de segurança quando admissaoUHD === 'sim':
 * - a data do consentimento informado é obrigatória e não admite exceção;
 * - semáforo vermelho ou qualquer critério respondido 'Não' exige perfil médico e justificação.
 */
export function validarRascunhoAvaliacaoUHD(
  rascunho: RascunhoAvaliacaoUHD,
  vagasDisponiveis: number,
  contexto: { decisaoDGS: ResultadoDecisaoDGS; perfilAtivo: PerfilUtilizador; hoje: string }
): ResultadoValidacaoAvaliacaoUHD {
  const erros: Record<string, string> = {};

  if (!rascunho.tipoAvaliacao) {
    erros.tipoAvaliacao = 'Selecione o tipo de avaliação (1ª Avaliação ou Reavaliação).';
  }

  if (!rascunho.admissaoUHD) {
    erros.admissaoUHD = 'Indique a decisão de Admissão UHD (Sim ou Não).';
  }

  const dataConsentimento = rascunho.dataConsentimentoInformado;
  if (dataConsentimento) {
    if (!dataOuVazio.safeParse(dataConsentimento).success) {
      erros.dataConsentimentoInformado = 'A data do consentimento informado não é válida.';
    } else if (dataConsentimento > contexto.hoje) {
      erros.dataConsentimentoInformado =
        'A data do consentimento informado não pode ser posterior a hoje.';
    }
  }

  if (rascunho.admissaoUHD === 'sim') {
    if (vagasDisponiveis <= 0) {
      erros.admissaoUHD =
        'Não existem vagas disponíveis em Internados UHD para confirmar nova admissão.';
    }

    if (!rascunho.dataConsentimentoInformado) {
      erros.dataConsentimentoInformado =
        'Indique a data do consentimento informado assinado. É obrigatória para admitir.';
    }

    if (!rascunho.condicoesHabitabilidade) {
      erros.condicoesHabitabilidade =
        'Confirme se as condições higiénico-sanitárias e de habitabilidade são adequadas.';
    }

    if (!rascunho.ruaAvTravessa.trim()) {
      erros.ruaAvTravessa = 'Indique a Rua, Avenida ou Travessa do internamento domiciliário.';
    }

    if (!rascunho.numeroAndar.trim()) {
      erros.numeroAndar = 'Indique o Nº de porta e andar do domicílio.';
    }

    if (!rascunho.freguesiaLocalidadeCP.trim()) {
      erros.freguesiaLocalidadeCP = 'Indique a freguesia, localidade e código postal.';
    }

    if (!rascunho.terapeuticaDisponivel) {
      erros.terapeuticaDisponivel = 'Indique se a terapêutica está disponível.';
    }

    if (!rascunho.mcdtsProgramados) {
      erros.mcdtsProgramados = 'Indique se os MCDTs programados são exequíveis.';
    }

    if (!rascunho.articulacaoOutrasEspecialidades) {
      erros.articulacaoOutrasEspecialidades =
        'Indique se a articulação com outras especialidades está assegurada.';
    }

    if (!rascunho.dispositivosMedicosDisponiveis) {
      erros.dispositivosMedicosDisponiveis =
        'Indique se os dispositivos médicos estão disponíveis.';
    }

    if (!rascunho.estabilidadeClinica) {
      erros.estabilidadeClinica =
        'Confirme o critério clínico de estabilidade para internamento domiciliário.';
    }

    if (rascunho.tipoTransporte === 'outro' && !rascunho.outroTipoTransporte.trim()) {
      erros.outroTipoTransporte = 'Especifique o outro tipo de transporte previsto.';
    }

    if (listarMotivosExcecaoAdmissao(rascunho, contexto.decisaoDGS).length > 0) {
      if (!podeAutorizarExcecaoAdmissao(contexto.perfilAtivo)) {
        erros.justificacaoExcecaoAdmissao =
          'Só um médico pode admitir um doente com critérios não cumpridos.';
      } else if (
        rascunho.justificacaoExcecaoAdmissao.trim().length < MIN_JUSTIFICACAO_EXCECAO_CHARS
      ) {
        erros.justificacaoExcecaoAdmissao = `Fundamente a decisão clínica (mínimo ${MIN_JUSTIFICACAO_EXCECAO_CHARS} caracteres).`;
      }
    }
  } else if (rascunho.admissaoUHD === 'nao') {
    if (rascunho.motivosIncumprimento.length === 0) {
      erros.motivosIncumprimento =
        'Selecione pelo menos um motivo oficial de incumprimento para registar a não admissão.';
    }
    if (
      rascunho.motivosIncumprimento.includes('outros') &&
      !rascunho.outrosMotivosTexto.trim()
    ) {
      erros.outrosMotivosTexto = 'Especifique o motivo adicional em "Outros".';
    }
  }

  // Length limits for safe clinical text fields
  const justificacoes: Array<[string, string]> = [
    ['condicoesHabitabilidadeJustificacao', rascunho.condicoesHabitabilidadeJustificacao],
    ['terapeuticaJustificacao', rascunho.terapeuticaJustificacao],
    ['mcdtsJustificacao', rascunho.mcdtsJustificacao],
    ['articulacaoJustificacao', rascunho.articulacaoJustificacao],
    ['dispositivosJustificacao', rascunho.dispositivosJustificacao],
    ['justificacaoExcecaoAdmissao', rascunho.justificacaoExcecaoAdmissao],
  ];

  for (const [campo, valor] of justificacoes) {
    if (valor.length > MAX_JUSTIFICACAO_CHARS) {
      erros[campo] = `A justificação não pode exceder ${MAX_JUSTIFICACAO_CHARS} caracteres.`;
    }
  }

  if (rascunho.observacoes.length > MAX_OBSERVACOES_AVALIACAO_CHARS) {
    erros.observacoes = `As observações não podem exceder ${MAX_OBSERVACOES_AVALIACAO_CHARS} caracteres.`;
  }

  return {
    valido: Object.keys(erros).length === 0,
    errosPorCampo: erros,
  };
}

export function construirRegistoAvaliacaoUHD(params: {
  candidato: CandidatoSU;
  rascunho: RascunhoAvaliacaoUHD;
  decisaoDGS: ResultadoDecisaoDGS;
  perfilAtivo: PerfilUtilizador;
  episodioId?: string;
  registadoEm: string;
  /** Id explícito (comandos puros); por omissão gera um id local. */
  id?: string;
}): RegistoAvaliacaoUHD {
  const { candidato, rascunho, decisaoDGS, perfilAtivo, episodioId, registadoEm } = params;
  const {
    origemAutopreenchimento: _omit,
    justificacaoExcecaoAdmissao,
    ...dadosLimpos
  } = rascunho;
  const motivosExcecao = listarMotivosExcecaoAdmissao(rascunho, decisaoDGS);
  return {
    ...dadosLimpos,
    id: params.id ?? `aval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    candidatoId: candidato.id,
    episodioId,
    processo: candidato.processo,
    nomeDoente: candidato.nome,
    diagnostico: candidato.diagnostico,
    registadoEm,
    registadoPorNome: perfilAtivo.nome,
    registadoPorMecanografico: perfilAtivo.numeroMecanografico,
    tipoAvaliacao: (rascunho.tipoAvaliacao || 'primeira_avaliacao') as TipoAvaliacaoUHD,
    admissaoUHD: (rascunho.admissaoUHD || 'nao') as 'sim' | 'nao',
    // Clear conditional fields that don't apply to the chosen decision
    motivosIncumprimento:
      rascunho.admissaoUHD === 'nao' ? rascunho.motivosIncumprimento : [],
    outrosMotivosTexto:
      rascunho.admissaoUHD === 'nao' && rascunho.motivosIncumprimento.includes('outros')
        ? rascunho.outrosMotivosTexto.trim()
        : '',
    dataTransferenciaPrevista:
      rascunho.admissaoUHD === 'sim' ? rascunho.dataTransferenciaPrevista : '',
    tipoTransporte: rascunho.admissaoUHD === 'sim' ? rascunho.tipoTransporte : '',
    outroTipoTransporte:
      rascunho.admissaoUHD === 'sim' && rascunho.tipoTransporte === 'outro'
        ? rascunho.outroTipoTransporte.trim()
        : '',
    excecaoAdmissao:
      motivosExcecao.length > 0
        ? {
            motivos: motivosExcecao,
            justificacao: justificacaoExcecaoAdmissao.trim(),
            semaforo: decisaoDGS.semaforo,
            policyVersion: decisaoDGS.policyVersion,
            autorizadoPorNome: perfilAtivo.nome,
            autorizadoPorMecanografico: perfilAtivo.numeroMecanografico,
          }
        : undefined,
  };
}

export const SEED_AVALIACOES_UHD_INICIAIS: RegistoAvaliacaoUHD[] = [
  {
    id: 'aval-seed-1',
    candidatoId: 'seed-ep-1',
    episodioId: 'ep-1',
    processo: 'UHD-2026-410',
    nomeDoente: 'António Joaquim Silveira',
    diagnostico: 'Pielonefrite aguda · Ceftriaxona EV 12/12h',
    registadoEm: 'Há 3 dias · 10:18',
    registadoPorNome: 'Dr. Tiago Mendes',
    registadoPorMecanografico: '30914',
    tipoAvaliacao: 'primeira_avaliacao',
    dataConsentimentoInformado: '2026-12-08',
    contactoDoente: '918 440 210',
    cuidadorNaoAplicavelAutonomo: false,
    cuidadorNome: 'Marta Silveira',
    cuidadorParentesco: 'filho_a',
    cuidadorTelefone: '',
    cuidadorTelemovel: '918 440 212',
    condicoesHabitabilidade: 'sim',
    condicoesHabitabilidadeJustificacao: '',
    ruaAvTravessa: 'Rua Luís de Camões',
    numeroAndar: '31 3º Dto',
    freguesiaLocalidadeCP: 'Mina de Água, Amadora, 2700-535',
    pontoReferencia: 'Esquina junto à Farmácia da Mina',
    terapeuticaDisponivel: 'sim',
    terapeuticaJustificacao: '',
    mcdtsProgramados: 'sim',
    mcdtsJustificacao: '',
    articulacaoOutrasEspecialidades: 'sim',
    articulacaoJustificacao: '',
    dispositivosMedicosDisponiveis: 'sim',
    dispositivosJustificacao: '',
    estabilidadeClinica: 'sim',
    admissaoUHD: 'sim',
    dataTransferenciaPrevista: '2026-12-08',
    tipoTransporte: 'ambulancia_sentado',
    outroTipoTransporte: '',
    motivosIncumprimento: [],
    outrosMotivosTexto: '',
    observacoes: 'Doente e filha informados sobre protocolo de antibioterapia EV domiciliária.',
    avaliadorMedico: { nome: 'Dr. Tiago Mendes', numeroMecanografico: '30914' },
    avaliadorEnfermeiro: { nome: 'Enf.ª Sofia Antunes', numeroMecanografico: '41820' },
  },
  {
    id: 'aval-seed-2',
    candidatoId: 'seed-ep-2',
    episodioId: 'ep-2',
    processo: 'UHD-2026-412',
    nomeDoente: 'Maria de Lourdes Gonçalves',
    diagnostico: 'Insuficiência cardíaca congestiva · Furosemida EV',
    registadoEm: 'Há 5 dias · 11:40',
    registadoPorNome: 'Dra. Inês Baptista',
    registadoPorMecanografico: '31402',
    tipoAvaliacao: 'primeira_avaliacao',
    dataConsentimentoInformado: '2026-12-06',
    contactoDoente: '961 305 880',
    cuidadorNaoAplicavelAutonomo: false,
    cuidadorNome: 'Paulo Gonçalves',
    cuidadorParentesco: 'outro_a',
    cuidadorTelefone: '',
    cuidadorTelemovel: '961 305 884',
    condicoesHabitabilidade: 'sim',
    condicoesHabitabilidadeJustificacao: '',
    ruaAvTravessa: 'Av. do Brasil',
    numeroAndar: '19 6º Esq',
    freguesiaLocalidadeCP: 'Queluz e Belas, Sintra, 2745-092',
    pontoReferencia: 'Prédio de esquina em frente ao nº 15 (baia de cargas)',
    terapeuticaDisponivel: 'sim',
    terapeuticaJustificacao: '',
    mcdtsProgramados: 'sim',
    mcdtsJustificacao: '',
    articulacaoOutrasEspecialidades: 'sim',
    articulacaoJustificacao: '',
    dispositivosMedicosDisponiveis: 'sim',
    dispositivosJustificacao: '',
    estabilidadeClinica: 'sim',
    admissaoUHD: 'sim',
    dataTransferenciaPrevista: '2026-12-06',
    tipoTransporte: 'transporte_proprio',
    outroTipoTransporte: '',
    motivosIncumprimento: [],
    outrosMotivosTexto: '',
    observacoes: 'Declaração de responsabilização assinada para transporte próprio com sobrinho.',
    avaliadorMedico: { nome: 'Dra. Inês Baptista', numeroMecanografico: '31402' },
    avaliadorEnfermeiro: { nome: 'Enf.º Rui Carvalho', numeroMecanografico: '42108' },
  },
];
