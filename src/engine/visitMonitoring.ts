import type {
  CompetenciaClinica,
  EpisodioUHD,
  EquipaMonitorizacaoSlots,
  EquipaTurno,
  EscalaoDeslocacaoHFF,
  NivelPrevencaoHFF,
  OrigemAvaliacaoTelefonica,
  PedidoVisitaNaoProgramada,
  PerfilUtilizador,
  RascunhoMonitorizacaoVisita,
  RegistoMonitorizacaoVisita,
  SlotProfissionalHFF,
  TipoEquipaAvaliacao,
  TipoVisitaPresencial,
} from '../types/uhd';
import { dataLisboa, horaLisboa } from '../../shared/datas';
import {
  estimarTempoConducaoHFF,
  estimarTempoViagemEntrePontosMin,
} from './geoRouting';

export const MAX_OBSERVACOES_MONITORIZACAO = 1500;

export const LABELS_TIPO_VISITA_PRESENCIAL: Record<TipoVisitaPresencial, string> = {
  programada: 'Programada',
  nao_programada: 'Não programada',
};

export const LABELS_ESCALAO_DESLOCACAO: Record<EscalaoDeslocacaoHFF, string> = {
  '10_15': 'Entre 10 a 15 min.',
  '15_20': 'Entre 15 a 20 min.',
  '20_30': 'Entre 20 a 30 min.',
  '30_60': '>30 min < 60 min.',
};

export const ORDEM_ESCALOES_DESLOCACAO: EscalaoDeslocacaoHFF[] = [
  '10_15',
  '15_20',
  '20_30',
  '30_60',
];

export const LABELS_ORIGEM_TELEFONICA: Record<OrigemAvaliacaoTelefonica, string> = {
  iniciativa_utente_familia: 'Por iniciativa utente/ família/ cuidador',
  iniciativa_equipa_uhd: 'Por iniciativa equipa UHD',
  entre_equipa_uhd: 'Entre equipa UHD',
};

export const LABELS_NIVEL_PREVENCAO: Record<NivelPrevencaoHFF, string> = {
  P1: 'P1 - Avaliação enfermagem sem visita',
  P2: 'P2 - Avaliação enfermagem com necessidade de visita',
  P3: 'P3 - Avaliação médica sem visita',
  P4: 'P4 - Avaliação médica com necessidade de visita',
};

export const LABELS_TIPO_EQUIPA: Record<TipoEquipaAvaliacao, string> = {
  singular: 'Avaliação Singular (só uma categoria profissional)',
  conjunta: 'Avaliação Conjunta (mais do que 1 categoria profissional)',
};

export type CategoriaSlotHFF =
  | 'medicina'
  | 'enfermagem'
  | 'servico_social'
  | 'nutricao'
  | 'outro';

export const SLOTS_PROFISSIONAIS_HFF: {
  key: SlotProfissionalHFF;
  label: string;
  categoria: CategoriaSlotHFF;
}[] = [
  { key: 'medico_1', label: 'Médico 1', categoria: 'medicina' },
  { key: 'medico_2', label: 'Médico 2', categoria: 'medicina' },
  { key: 'enf_1', label: 'Enf. 1', categoria: 'enfermagem' },
  { key: 'enf_2', label: 'Enf. 2', categoria: 'enfermagem' },
  { key: 'ts_social', label: 'T. S. Social', categoria: 'servico_social' },
  { key: 'nutricionista', label: 'Nutricionista', categoria: 'nutricao' },
  { key: 'outro', label: 'Outro', categoria: 'outro' },
];

export interface ProfissionalDiretorioUHD {
  nome: string;
  numeroMecanografico: string;
  categoria: CategoriaSlotHFF;
  equipaPadraoId?: string;
}

export const DIRETORIO_PROFISSIONAIS_UHD: ProfissionalDiretorioUHD[] = [
  {
    nome: 'Enf.ª Sofia Antunes',
    numeroMecanografico: '41820',
    categoria: 'enfermagem',
    equipaPadraoId: 'eq-a',
  },
  {
    nome: 'Dr. Tiago Mendes',
    numeroMecanografico: '30914',
    categoria: 'medicina',
    equipaPadraoId: 'eq-a',
  },
  {
    nome: 'Enf.º Rui Carvalho',
    numeroMecanografico: '42108',
    categoria: 'enfermagem',
    equipaPadraoId: 'eq-b',
  },
  {
    nome: 'Dra. Inês Baptista',
    numeroMecanografico: '31245',
    categoria: 'medicina',
    equipaPadraoId: 'eq-b',
  },
  {
    nome: 'Enf.ª Catarina Lopes',
    numeroMecanografico: '43519',
    categoria: 'enfermagem',
    equipaPadraoId: 'eq-c',
  },
  {
    nome: 'Dra. Helena Vasconcelos',
    numeroMecanografico: '21405',
    categoria: 'medicina',
  },
  {
    nome: 'Dra. Marta Ferreira',
    numeroMecanografico: '61042',
    categoria: 'servico_social',
  },
  {
    nome: 'Dra. Beatriz Nogueira',
    numeroMecanografico: '64218',
    categoria: 'nutricao',
  },
];

export function criarEquipaSlotsVazia(): EquipaMonitorizacaoSlots {
  return {
    medico_1: { nome: '', numeroMecanografico: '' },
    medico_2: { nome: '', numeroMecanografico: '' },
    enf_1: { nome: '', numeroMecanografico: '' },
    enf_2: { nome: '', numeroMecanografico: '' },
    ts_social: { nome: '', numeroMecanografico: '' },
    nutricionista: { nome: '', numeroMecanografico: '' },
    outro: { nome: '', numeroMecanografico: '' },
  };
}

export function mapearMinutosParaEscalaoDeslocacao(
  minutos: number
): EscalaoDeslocacaoHFF {
  if (minutos <= 15) return '10_15';
  if (minutos <= 20) return '15_20';
  if (minutos <= 30) return '20_30';
  return '30_60';
}

export function listarProfissionaisPreenchidos(
  slots: EquipaMonitorizacaoSlots
): { slot: SlotProfissionalHFF; label: string; categoria: CategoriaSlotHFF; nome: string; numeroMecanografico: string }[] {
  return SLOTS_PROFISSIONAIS_HFF.filter(
    (s) =>
      slots[s.key].nome.trim().length > 0 ||
      slots[s.key].numeroMecanografico.trim().length > 0
  ).map((s) => ({
    slot: s.key,
    label: s.label,
    categoria: s.categoria,
    nome: slots[s.key].nome.trim(),
    numeroMecanografico: slots[s.key].numeroMecanografico.trim(),
  }));
}

export function inferirTipoEquipaAvaliacao(
  slots: EquipaMonitorizacaoSlots
): TipoEquipaAvaliacao {
  const categorias = new Set<CategoriaSlotHFF>();
  for (const s of SLOTS_PROFISSIONAIS_HFF) {
    const item = slots[s.key];
    if (item.nome.trim() || item.numeroMecanografico.trim()) {
      categorias.add(s.categoria);
    }
  }
  return categorias.size >= 2 ? 'conjunta' : 'singular';
}

function inserirProfissionalNosSlots(
  slots: EquipaMonitorizacaoSlots,
  prof: { nome: string; numeroMecanografico: string; categoria: CategoriaSlotHFF }
): void {
  // Evitar duplicar o mesmo profissional pelo nº mecanográfico ou nome
  const jaExiste = Object.values(slots).some(
    (s) =>
      (prof.numeroMecanografico && s.numeroMecanografico === prof.numeroMecanografico) ||
      (s.nome && s.nome.toLowerCase() === prof.nome.toLowerCase())
  );
  if (jaExiste) return;

  const candidatoSlots: SlotProfissionalHFF[] =
    prof.categoria === 'medicina'
      ? ['medico_1', 'medico_2']
      : prof.categoria === 'enfermagem'
        ? ['enf_1', 'enf_2']
        : prof.categoria === 'servico_social'
          ? ['ts_social']
          : prof.categoria === 'nutricao'
            ? ['nutricionista']
            : ['outro'];

  for (const slot of candidatoSlots) {
    if (!slots[slot].nome && !slots[slot].numeroMecanografico) {
      slots[slot] = {
        nome: prof.nome,
        numeroMecanografico: prof.numeroMecanografico,
      };
      return;
    }
  }
}

function categoriaPorPerfilAD(perfil: PerfilUtilizador): CategoriaSlotHFF {
  if (perfil.role === 'enfermeiro_uhd') return 'enfermagem';
  if (perfil.role === 'medico_uhd' || perfil.role === 'direcao_clinica') return 'medicina';
  return 'outro';
}

export function preencherEquipaAutomatica(
  contexto: 'terreno' | 'camas_virtuais',
  perfilAtivo: PerfilUtilizador,
  equipaTurno?: EquipaTurno
): EquipaMonitorizacaoSlots {
  const slots = criarEquipaSlotsVazia();

  if (contexto === 'terreno' && equipaTurno) {
    for (const rawNome of equipaTurno.profissionais) {
      const limpo = rawNome.replace(/\s*\(Esp\.\)\s*/i, '').trim();
      const match = DIRETORIO_PROFISSIONAIS_UHD.find(
        (d) =>
          d.nome.toLowerCase() === limpo.toLowerCase() ||
          limpo.toLowerCase().includes(d.nome.toLowerCase())
      );
      if (match) {
        inserirProfissionalNosSlots(slots, match);
      } else {
        const isMed = /^dr/i.test(limpo);
        inserirProfissionalNosSlots(slots, {
          nome: limpo,
          numeroMecanografico: '',
          categoria: isMed ? 'medicina' : 'enfermagem',
        });
      }
    }
  }

  // Incluir sempre o utilizador autenticado em AD (em Internados UHD é o autor principal;
  // no Terreno garante-se se pertencer a perfil clínico)
  if (contexto === 'camas_virtuais' || perfilAtivo.role !== 'informatica_it') {
    inserirProfissionalNosSlots(slots, {
      nome: perfilAtivo.nome,
      numeroMecanografico: perfilAtivo.numeroMecanografico,
      categoria: categoriaPorPerfilAD(perfilAtivo),
    });
  }

  return slots;
}

export function dataHojeISO(refDate: Date = new Date()): string {
  return dataLisboa(refDate);
}

export function horaFormatadaHHMM(refDate: Date = new Date()): string {
  return horaLisboa(refDate);
}

export function gerarRascunhoMonitorizacao(params: {
  contexto: 'terreno' | 'camas_virtuais';
  episodio: EpisodioUHD;
  perfilAtivo: PerfilUtilizador;
  equipaTurno?: EquipaTurno;
  fatorTransito?: number;
  notaInicial?: string;
  agora?: Date;
}): RascunhoMonitorizacaoVisita {
  const {
    contexto,
    episodio,
    perfilAtivo,
    equipaTurno,
    fatorTransito = 1.1,
    notaInicial = '',
    agora = new Date(),
  } = params;

  const hoje = dataHojeISO(agora);
  const horaAgora = horaFormatadaHHMM(agora);

  // Só horas registadas: sem check-in ou check-out ficam vazias, para quem fez a visita as escrever.
  const chegadaHora = episodio.checkInAt ?? '';

  const tempoConducaoMin = estimarTempoConducaoHFF(
    episodio.moradaInternamento.coords,
    episodio.moradaInternamento.freguesia,
    fatorTransito
  );
  const escalaoSugerido = mapearMinutosParaEscalaoDeslocacao(tempoConducaoMin);

  const slotsPresencial = preencherEquipaAutomatica('terreno', perfilAtivo, equipaTurno);
  const slotsTelefonica = preencherEquipaAutomatica('camas_virtuais', perfilAtivo, equipaTurno);

  return {
    incluiPresencial: contexto === 'terreno',
    incluiTelefonica: contexto === 'camas_virtuais',
    presencial: {
      modalidade: episodio.visitaNaoProgramadaPendente ? 'nao_programada' : 'programada',
      chegadaData: hoje,
      chegadaHora,
      saidaData: hoje,
      saidaHora: episodio.checkOutAt ?? '',
      duracaoDeslocacao: escalaoSugerido,
      tipoEquipa: inferirTipoEquipaAvaliacao(slotsPresencial),
      equipa: slotsPresencial,
    },
    telefonica: {
      origem: '',
      dataAvaliacao: hoje,
      horaAvaliacao: horaAgora,
      nivelPrevencao: '',
      tipoEquipa: inferirTipoEquipaAvaliacao(slotsTelefonica),
      equipa: slotsTelefonica,
    },
    observacoes: notaInicial.slice(0, MAX_OBSERVACOES_MONITORIZACAO),
    origemAutopreenchimento: {
      chegada: episodio.checkInAt
        ? `Pré-preenchido via Check-in ${episodio.checkInModo === 'gps_geofence' ? 'GPS' : 'Manual'}`
        : 'Sem chegada registada: escreva a hora',
      deslocacao: `Sugerido pela rota (~${tempoConducaoMin} min)`,
      equipaPresencial: equipaTurno
        ? `Pré-preenchido via ${equipaTurno.nome.split('·')[0].trim()} e AD`
        : 'Pré-preenchido via Sessão AD',
      equipaTelefonica: `Pré-preenchido via Sessão AD (Nº Mec. ${perfilAtivo.numeroMecanografico})`,
    },
  };
}

export interface ResultadoValidacaoMonitorizacao {
  valido: boolean;
  erros: string[];
  errosPorCampo: Record<string, string>;
}

/** A mesma validação do formulário, sobre os dados que chegam ao comando. */
export function validarDadosMonitorizacao(
  dados: Pick<RegistoMonitorizacaoVisita, 'observacoes'> & { presencial?: unknown; telefonica?: unknown }
): ResultadoValidacaoMonitorizacao {
  return validarRascunhoMonitorizacao({
    ...(dados as unknown as RascunhoMonitorizacaoVisita),
    incluiPresencial: dados.presencial !== undefined,
    incluiTelefonica: dados.telefonica !== undefined,
  });
}

export function validarRascunhoMonitorizacao(
  rascunho: RascunhoMonitorizacaoVisita
): ResultadoValidacaoMonitorizacao {
  const erros: string[] = [];
  const errosPorCampo: Record<string, string> = {};

  const registrarErro = (campo: string, mensagem: string) => {
    errosPorCampo[campo] = mensagem;
    erros.push(mensagem);
  };

  if (!rascunho.incluiPresencial && !rascunho.incluiTelefonica) {
    registrarErro(
      'tipoAvaliacao',
      'Selecione pelo menos um Tipo de Avaliação (Presencial e/ou Telefónica).'
    );
  }

  if (rascunho.incluiPresencial) {
    const p = rascunho.presencial;
    if (!p.modalidade) {
      registrarErro(
        'presencial.modalidade',
        'Indique se a visita presencial foi Programada ou Não programada.'
      );
    }
    if (!p.chegadaData || !p.chegadaHora) {
      registrarErro(
        'presencial.chegada',
        'Preencha a data e hora de chegada da equipa ao domicílio.'
      );
    }
    if (!p.saidaData || !p.saidaHora) {
      registrarErro(
        'presencial.saida',
        'Preencha a data e hora de saída da equipa do domicílio.'
      );
    }
    if (p.chegadaData && p.chegadaHora && p.saidaData && p.saidaHora) {
      const inicioMs = Date.parse(`${p.chegadaData}T${p.chegadaHora}:00`);
      const fimMs = Date.parse(`${p.saidaData}T${p.saidaHora}:00`);
      if (!Number.isNaN(inicioMs) && !Number.isNaN(fimMs) && fimMs < inicioMs) {
        registrarErro(
          'presencial.saida',
          'A data/hora de saída da equipa não pode ser anterior à chegada.'
        );
      }
    }
    if (!p.duracaoDeslocacao) {
      registrarErro(
        'presencial.duracaoDeslocacao',
        'Selecione a Duração da Deslocação (Hospital - Casa).'
      );
    }
    if (!p.tipoEquipa) {
      registrarErro(
        'presencial.tipoEquipa',
        'Indique se a avaliação presencial foi Singular ou Conjunta.'
      );
    }
    if (listarProfissionaisPreenchidos(p.equipa).length === 0) {
      registrarErro(
        'presencial.equipa',
        'Identifique pelo menos um profissional na equipa presencial (Nome ou Nº Mecanográfico).'
      );
    }
  }

  if (rascunho.incluiTelefonica) {
    const t = rascunho.telefonica;
    if (!t.origem) {
      registrarErro(
        'telefonica.origem',
        'Selecione a origem da avaliação telefónica.'
      );
    }
    if (!t.dataAvaliacao || !t.horaAvaliacao) {
      registrarErro(
        'telefonica.data',
        'Preencha a data e hora da avaliação telefónica.'
      );
    }
    // Regra exata do formulário HFF_UHD_MonitorizacaoVisita:
    // Níveis de prevenção são obrigatórios quando iniciativa é utente/família/cuidador
    if (t.origem === 'iniciativa_utente_familia' && !t.nivelPrevencao) {
      registrarErro(
        'telefonica.nivelPrevencao',
        'Selecione o Nível de Prevenção (P1–P4), obrigatório quando a chamada é iniciada pelo utente/família/cuidador.'
      );
    }
    if (!t.tipoEquipa) {
      registrarErro(
        'telefonica.tipoEquipa',
        'Indique se a avaliação telefónica foi Singular ou Conjunta.'
      );
    }
    if (listarProfissionaisPreenchidos(t.equipa).length === 0) {
      registrarErro(
        'telefonica.equipa',
        'Identifique pelo menos um profissional na equipa da avaliação telefónica.'
      );
    }
  }

  if (rascunho.observacoes.length > MAX_OBSERVACOES_MONITORIZACAO) {
    registrarErro(
      'observacoes',
      `As observações excedem o limite máximo de ${MAX_OBSERVACOES_MONITORIZACAO} caracteres.`
    );
  }

  return {
    valido: erros.length === 0,
    erros,
    errosPorCampo,
  };
}

export function avaliarEscalonamentoP2P4(
  registo: RegistoMonitorizacaoVisita,
  episodio: EpisodioUHD,
  equipas: EquipaTurno[],
  fatorTransito = 1.1
): PedidoVisitaNaoProgramada | null {
  const nivel = registo.telefonica?.nivelPrevencao;
  if (!registo.incluiTelefonica || (nivel !== 'P2' && nivel !== 'P4')) {
    return null;
  }

  const competenciaRequerida: CompetenciaClinica =
    nivel === 'P4' ? 'medico' : 'enfermeiro_especialista';

  const equipasAtivas = equipas.filter((e) => e.ativa);
  const candidatasAtivas = equipasAtivas.filter((e) =>
    e.competencias.includes(competenciaRequerida)
  );
  const candidatasFallback = equipas.filter((e) =>
    e.competencias.includes(competenciaRequerida)
  );
  const pool =
    candidatasAtivas.length > 0
      ? candidatasAtivas
      : equipasAtivas.length > 0
        ? equipasAtivas
        : candidatasFallback.length > 0
          ? candidatasFallback
          : equipas;

  let melhorEquipa = pool[0];
  let melhorScore = Number.POSITIVE_INFINITY;
  let melhorTempoMin = 18;

  for (const eq of pool) {
    const tempoMin = estimarTempoViagemEntrePontosMin(
      eq.ultimaCoord,
      episodio.moradaInternamento.coords,
      fatorTransito
    );
    // Pequeno bónus se já é a equipa titular do doente para continuidade clínica
    const bonusTitular = eq.id === episodio.equipaId ? -4 : 0;
    const score = tempoMin + bonusTitular;
    if (score < melhorScore) {
      melhorScore = score;
      melhorEquipa = eq;
      melhorTempoMin = tempoMin;
    }
  }

  const motivoResumo =
    registo.observacoes.trim() ||
    (nivel === 'P4'
      ? 'Chamada telefónica com necessidade de avaliação médica presencial não programada.'
      : 'Chamada telefónica com necessidade de visita de enfermagem não programada.');

  return {
    id: `ped-np-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    episodioId: episodio.id,
    nomeDoente: episodio.nome,
    freguesia: episodio.moradaInternamento.freguesia,
    monitorizacaoId: registo.id,
    nivelPrevencao: nivel,
    competenciaRequerida,
    equipaSugeridaId: melhorEquipa?.id ?? episodio.equipaId,
    equipaSugeridaNome: melhorEquipa?.nome ?? 'Equipa UHD disponível',
    tempoDeslocacaoEstMin: melhorTempoMin,
    motivoResumo,
    criadoEm: registo.registadoEm,
    estado: 'pendente',
  };
}

export interface MetricasMonitorizacaoVisitas {
  totalRegistos: number;
  totalPresenciais: number;
  presenciaisProgramadas: number;
  presenciaisNaoProgramadas: number;
  totalTelefonicas: number;
  telefonicasUtente: number;
  telefonicasEquipa: number;
  telefonicasEntreEquipa: number;
  contagemPrevencao: Record<NivelPrevencaoHFF, number>;
  totalComNivelPrevencao: number;
  resolvidasSemVisita: number; // P1 + P3
  comNecessidadeVisita: number; // P2 + P4
  taxaResolucaoTelefonicaPct: number;
  distribuicaoDeslocacao: Record<EscalaoDeslocacaoHFF, number>;
  avaliacoesSingulares: number;
  avaliacoesConjuntas: number;
  pedidosNaoProgramadosPendentes: number;
  pedidosNaoProgramadosAgendados: number;
}

export function calcularMetricasMonitorizacao(
  registos: RegistoMonitorizacaoVisita[],
  pedidos: PedidoVisitaNaoProgramada[]
): MetricasMonitorizacaoVisitas {
  let totalPresenciais = 0;
  let presenciaisProgramadas = 0;
  let presenciaisNaoProgramadas = 0;
  let totalTelefonicas = 0;
  let telefonicasUtente = 0;
  let telefonicasEquipa = 0;
  let telefonicasEntreEquipa = 0;
  let avaliacoesSingulares = 0;
  let avaliacoesConjuntas = 0;

  const contagemPrevencao: Record<NivelPrevencaoHFF, number> = {
    P1: 0,
    P2: 0,
    P3: 0,
    P4: 0,
  };

  const distribuicaoDeslocacao: Record<EscalaoDeslocacaoHFF, number> = {
    '10_15': 0,
    '15_20': 0,
    '20_30': 0,
    '30_60': 0,
  };

  for (const r of registos) {
    if (r.incluiPresencial && r.presencial) {
      totalPresenciais += 1;
      if (r.presencial.modalidade === 'programada') {
        presenciaisProgramadas += 1;
      } else if (r.presencial.modalidade === 'nao_programada') {
        presenciaisNaoProgramadas += 1;
      }
      if (r.presencial.duracaoDeslocacao) {
        distribuicaoDeslocacao[r.presencial.duracaoDeslocacao] += 1;
      }
      if (r.presencial.tipoEquipa === 'conjunta') {
        avaliacoesConjuntas += 1;
      } else if (r.presencial.tipoEquipa === 'singular') {
        avaliacoesSingulares += 1;
      }
    }

    if (r.incluiTelefonica && r.telefonica) {
      totalTelefonicas += 1;
      if (r.telefonica.origem === 'iniciativa_utente_familia') {
        telefonicasUtente += 1;
      } else if (r.telefonica.origem === 'iniciativa_equipa_uhd') {
        telefonicasEquipa += 1;
      } else if (r.telefonica.origem === 'entre_equipa_uhd') {
        telefonicasEntreEquipa += 1;
      }

      const nivel = r.telefonica.nivelPrevencao;
      if (nivel === 'P1' || nivel === 'P2' || nivel === 'P3' || nivel === 'P4') {
        contagemPrevencao[nivel] += 1;
      }

      // Contabilizar tipo de equipa telefónica apenas se o registo não for também presencial
      if (!r.incluiPresencial) {
        if (r.telefonica.tipoEquipa === 'conjunta') {
          avaliacoesConjuntas += 1;
        } else if (r.telefonica.tipoEquipa === 'singular') {
          avaliacoesSingulares += 1;
        }
      }
    }
  }

  const resolvidasSemVisita = contagemPrevencao.P1 + contagemPrevencao.P3;
  const comNecessidadeVisita = contagemPrevencao.P2 + contagemPrevencao.P4;
  const totalComNivelPrevencao = resolvidasSemVisita + comNecessidadeVisita;
  const taxaResolucaoTelefonicaPct =
    totalComNivelPrevencao > 0
      ? Math.round((resolvidasSemVisita / totalComNivelPrevencao) * 100)
      : 0;

  return {
    totalRegistos: registos.length,
    totalPresenciais,
    presenciaisProgramadas,
    presenciaisNaoProgramadas,
    totalTelefonicas,
    telefonicasUtente,
    telefonicasEquipa,
    telefonicasEntreEquipa,
    contagemPrevencao,
    totalComNivelPrevencao,
    resolvidasSemVisita,
    comNecessidadeVisita,
    taxaResolucaoTelefonicaPct,
    distribuicaoDeslocacao,
    avaliacoesSingulares,
    avaliacoesConjuntas,
    pedidosNaoProgramadosPendentes: pedidos.filter((p) => p.estado === 'pendente').length,
    pedidosNaoProgramadosAgendados: pedidos.filter((p) => p.estado === 'agendada_rota').length,
  };
}

function slotsCom(
  items: Partial<Record<SlotProfissionalHFF, { nome: string; numeroMecanografico: string }>>
): EquipaMonitorizacaoSlots {
  return {
    ...criarEquipaSlotsVazia(),
    ...items,
  };
}

export const SEED_MONITORIZACOES_INICIAIS: RegistoMonitorizacaoVisita[] = [
  {
    id: 'mon-seed-1',
    episodioId: 'ep-1',
    nomeDoente: 'António Joaquim Silveira',
    registadoEm: 'Ontem 10:25',
    contextoOrigem: 'terreno',
    autorNome: 'Enf.ª Sofia Antunes',
    autorNumeroMecanografico: '41820',
    criadoOffline: false,
    sincronizado: true,
    incluiPresencial: true,
    incluiTelefonica: false,
    presencial: {
      modalidade: 'programada',
      chegadaData: '2026-12-10',
      chegadaHora: '09:40',
      saidaData: '2026-12-10',
      saidaHora: '10:20',
      duracaoDeslocacao: '10_15',
      tipoEquipa: 'conjunta',
      equipa: slotsCom({
        medico_1: { nome: 'Dr. Tiago Mendes', numeroMecanografico: '30914' },
        enf_1: { nome: 'Enf.ª Sofia Antunes', numeroMecanografico: '41820' },
      }),
    },
    observacoes:
      'Avaliação conjunta no domicílio. Mantém apirexia e boa tolerância à antibioterapia EV; cuidador instruído.',
  },
  {
    id: 'mon-seed-2',
    episodioId: 'ep-1',
    nomeDoente: 'António Joaquim Silveira',
    registadoEm: 'Ontem 18:15',
    contextoOrigem: 'camas_virtuais',
    autorNome: 'Enf.ª Sofia Antunes',
    autorNumeroMecanografico: '41820',
    criadoOffline: false,
    sincronizado: true,
    incluiPresencial: false,
    incluiTelefonica: true,
    telefonica: {
      origem: 'iniciativa_utente_familia',
      dataAvaliacao: '2026-12-10',
      horaAvaliacao: '18:15',
      nivelPrevencao: 'P1',
      tipoEquipa: 'singular',
      equipa: slotsCom({
        enf_1: { nome: 'Enf.ª Sofia Antunes', numeroMecanografico: '41820' },
      }),
    },
    observacoes:
      'Filha ligou por dúvida sobre horário da terapêutica oral adjuvante e cuidados com o penso. Esclarecido sem necessidade de deslocação.',
  },
  {
    id: 'mon-seed-3',
    episodioId: 'ep-2',
    nomeDoente: 'Maria de Lourdes Gonçalves',
    registadoEm: 'Ontem 11:30',
    contextoOrigem: 'terreno',
    autorNome: 'Enf.ª Sofia Antunes',
    autorNumeroMecanografico: '41820',
    criadoOffline: false,
    sincronizado: true,
    incluiPresencial: true,
    incluiTelefonica: false,
    presencial: {
      modalidade: 'programada',
      chegadaData: '2026-12-10',
      chegadaHora: '10:55',
      saidaData: '2026-12-10',
      saidaHora: '11:25',
      duracaoDeslocacao: '15_20',
      tipoEquipa: 'singular',
      equipa: slotsCom({
        enf_1: { nome: 'Enf.ª Sofia Antunes', numeroMecanografico: '41820' },
      }),
    },
    observacoes:
      'Administração de diurético EV sem intercorrências. Edemas dos membros inferiores em regressão.',
  },
  {
    id: 'mon-seed-4',
    episodioId: 'ep-3',
    nomeDoente: 'José Fernando Correia',
    registadoEm: 'Hoje 08:20',
    contextoOrigem: 'camas_virtuais',
    autorNome: 'Dr. Tiago Mendes',
    autorNumeroMecanografico: '30914',
    criadoOffline: false,
    sincronizado: true,
    incluiPresencial: false,
    incluiTelefonica: true,
    telefonica: {
      origem: 'iniciativa_utente_familia',
      dataAvaliacao: '2026-12-11',
      horaAvaliacao: '08:20',
      nivelPrevencao: 'P3',
      tipoEquipa: 'singular',
      equipa: slotsCom({
        medico_1: { nome: 'Dr. Tiago Mendes', numeroMecanografico: '30914' },
      }),
    },
    observacoes:
      'Contacto da esposa por pico febril ligeiro (37,8 °C). Ajustado paracetamol em horário fixo e mantida vigilância na visita programada da manhã.',
  },
  {
    id: 'mon-seed-5',
    episodioId: 'ep-4',
    nomeDoente: 'Rosa Maria Pinheiro',
    registadoEm: 'Ontem 15:10',
    contextoOrigem: 'terreno',
    autorNome: 'Enf.º Rui Carvalho',
    autorNumeroMecanografico: '42108',
    criadoOffline: false,
    sincronizado: true,
    incluiPresencial: true,
    incluiTelefonica: false,
    presencial: {
      modalidade: 'nao_programada',
      chegadaData: '2026-12-10',
      chegadaHora: '14:30',
      saidaData: '2026-12-10',
      saidaHora: '15:05',
      duracaoDeslocacao: '20_30',
      tipoEquipa: 'conjunta',
      equipa: slotsCom({
        medico_1: { nome: 'Dra. Inês Baptista', numeroMecanografico: '31245' },
        enf_1: { nome: 'Enf.º Rui Carvalho', numeroMecanografico: '42108' },
      }),
    },
    observacoes:
      'Visita não programada após contacto telefónico P2 por extravasamento do cateter periférico. Substituído acesso venoso com sucesso.',
  },
  {
    id: 'mon-seed-6',
    episodioId: 'ep-5',
    nomeDoente: 'Domingos Pereira Vaz',
    registadoEm: 'Ontem 16:45',
    contextoOrigem: 'terreno',
    autorNome: 'Enf.º Rui Carvalho',
    autorNumeroMecanografico: '42108',
    criadoOffline: false,
    sincronizado: true,
    incluiPresencial: true,
    incluiTelefonica: true,
    presencial: {
      modalidade: 'programada',
      chegadaData: '2026-12-10',
      chegadaHora: '15:50',
      saidaData: '2026-12-10',
      saidaHora: '16:35',
      duracaoDeslocacao: '30_60',
      tipoEquipa: 'conjunta',
      equipa: slotsCom({
        enf_1: { nome: 'Enf.º Rui Carvalho', numeroMecanografico: '42108' },
        ts_social: { nome: 'Dra. Marta Ferreira', numeroMecanografico: '61042' },
      }),
    },
    telefonica: {
      origem: 'iniciativa_equipa_uhd',
      dataAvaliacao: '2026-12-10',
      horaAvaliacao: '15:10',
      tipoEquipa: 'singular',
      equipa: slotsCom({
        enf_1: { nome: 'Enf.º Rui Carvalho', numeroMecanografico: '42108' },
      }),
    },
    observacoes:
      'Contacto telefónico prévio para confirmar presença da cuidadora e visita conjunta com Serviço Social para articulação pós-alta.',
  },
  {
    id: 'mon-seed-7',
    episodioId: 'ep-6',
    nomeDoente: 'Amélia Rodrigues Costa',
    registadoEm: 'Ontem 19:05',
    contextoOrigem: 'camas_virtuais',
    autorNome: 'Enf.ª Sofia Antunes',
    autorNumeroMecanografico: '41820',
    criadoOffline: false,
    sincronizado: true,
    incluiPresencial: false,
    incluiTelefonica: true,
    telefonica: {
      origem: 'iniciativa_utente_familia',
      dataAvaliacao: '2026-12-10',
      horaAvaliacao: '19:05',
      nivelPrevencao: 'P2',
      tipoEquipa: 'singular',
      equipa: slotsCom({
        enf_1: { nome: 'Enf.ª Sofia Antunes', numeroMecanografico: '41820' },
      }),
    },
    observacoes:
      'Cuidador reportou alarme intermitente da bomba infusora; agendada verificação presencial na rota seguinte.',
  },
];
