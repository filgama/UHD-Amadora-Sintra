import { DESTINOS_ALTA, type TipoFecho } from '../../shared/alta';
import type { Tx } from '../db/cliente';
import {
  avaliacoesUhd,
  candidatosSu,
  doentes,
  episodioProcedimentos,
  episodiosUhd,
  fichasSobrevivencia,
  indicadoresDiarios,
  mensagensHl7,
  monitorizacoesVisita,
  moradasInternamento,
  pedidosVisitaNaoProgramada,
  prescricoes,
  recusaMotivos,
  registosRecusa,
  sinaisVitais,
  visitas,
} from '../db/esquema';
import type { DadosAvaliacao, DadosMonitorizacao } from '../../shared/esquemaFormularios';
import { dataLisboa, somarDias } from './datas';

/**
 * Histórico fictício de demonstração para o ecrã «Métricas»: 12 meses (o mês de `agora` e os 11 anteriores)
 * com episódios já com alta, candidatos referenciados, recusas, visitas, monitorizações, pedidos não
 * programados e km poupados. Determinístico: tudo deriva de `agora` e de padrões por índice (sem aleatoriedade).
 * Só corre com o seed de demonstração, na mesma transação que o seed clínico.
 */

type Concelho = 'Amadora' | 'Sintra' | 'Outro';
type Competencia = 'medico' | 'enfermeiro_especialista' | 'assistente_social';
type Nivel = 'P1' | 'P2' | 'P3' | 'P4';

const N_ADMITIDOS_POR_MES = [4, 3, 3, 4, 3, 3, 4, 3, 3, 4, 3, 3]; // 40 episódios
const N_RECUSAS_POR_MES = [2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1]; // 18 recusas
const DIAS_ADMISSAO = [3, 8, 13, 5];
const ESTADIAS = [5, 7, 4, 9];
const CONCELHOS: Concelho[] = ['Amadora', 'Sintra', 'Amadora', 'Sintra', 'Outro'];
const COMPETENCIAS: Competencia[] = ['enfermeiro_especialista', 'medico', 'enfermeiro_especialista', 'assistente_social', 'medico'];
const EQUIPAS = ['eq-a', 'eq-b', 'eq-c'];
const NIVEIS: Nivel[] = ['P1', 'P2', 'P3', 'P4', 'P2', 'P1', 'P4', 'P3'];
const MOTIVOS = [
  'criterios_sociais', 'criterios_clinicos', 'criterios_geograficos', 'sem_vaga_uhd', 'voluntariedade_nao_comprovada',
  'exequibilidade_nao_garantida', 'incapacidade_fisica_emocional', 'dependencia_substancias_alcool', 'outros',
] as const;
const DIAGNOSTICOS: [string, string][] = [
  ['Pneumonia adquirida na comunidade', 'J18.9'],
  ['Insuficiência cardíaca descompensada', 'I50.9'],
  ['Infeção urinária complicada', 'N39.0'],
  ['Celulite do membro inferior', 'L03.115'],
  ['DPOC agudizada', 'J44.1'],
  ['Úlcera de pressão infetada', 'L89.9'],
];
const FREGUESIAS: Record<Concelho, string[]> = {
  Amadora: ['Venteira', 'Falagueira-Venda Nova', 'Águas Livres', 'Encosta do Sol'],
  Sintra: ['Cacém e São Marcos', 'Algueirão-Mem Martins', 'Rio de Mouro', 'Massamá e Monte Abraão'],
  Outro: ['Odivelas', 'Oeiras'],
};
const GEO: Record<Concelho, { lat: number; lon: number; cp: string }> = {
  Amadora: { lat: 38.754, lon: -9.23, cp: '2700' },
  Sintra: { lat: 38.8, lon: -9.38, cp: '2710' },
  Outro: { lat: 38.72, lon: -9.14, cp: '1675' },
};
const PRIMEIROS = ['Albertina', 'Bernardo', 'Carlota', 'Délio', 'Eugénia', 'Fausto', 'Gracinda', 'Horácio', 'Isaura', 'Jaime', 'Leonor', 'Mário', 'Noémia', 'Olegário', 'Palmira', 'Quitério', 'Rosalina', 'Sérgio', 'Teresa', 'Ulisses'];
const MEIOS = ['Augusta', 'Carlos', 'Conceição', 'Eduardo', 'Filomena', 'Gabriel', 'Ivone', 'Jorge', 'Lurdes', 'Miguel', 'Nazaré', 'Octávio', 'Piedade', 'Rui', 'Sofia', 'Tiago', 'Vitória'];
const APELIDOS = ['Albuquerque', 'Barbosa', 'Calado', 'Dias', 'Espírito Santo', 'Fontes', 'Garcia', 'Henriques', 'Inácio', 'Lacerda', 'Matos', 'Nogueira', 'Oliveira', 'Paiva', 'Queirós', 'Rebelo', 'Sampaio', 'Teixeira', 'Valente'];

/** Um em cada dez fica sem tipo, como as altas anteriores ao registo do fim do internamento. */
const FECHOS: (TipoFecho | null)[] = [
  null, 'alta_clinica', 'alta_clinica', 'transferencia_hospitalar', 'alta_clinica',
  'alta_clinica', 'transferencia_outra', 'alta_clinica', 'obito', 'alta_clinica',
];

const TOTAL_ADMITIDOS = N_ADMITIDOS_POR_MES.reduce((a, b) => a + b, 0);
const TOTAL_RECUSAS = N_RECUSAS_POR_MES.reduce((a, b) => a + b, 0);
const TOTAL_PESSOAS = TOTAL_ADMITIDOS + TOTAL_RECUSAS;

const pad = (n: number, c = 2) => String(n).padStart(c, '0');
const nomeDe = (i: number) => `${PRIMEIROS[i % 20]} ${MEIOS[(i * 7) % 17]} ${APELIDOS[(i * 3) % 19]}`;
const processoHffDe = (i: number) => `HFF-2026-${9001 + i}`;
const processoUhdDe = (i: number) => `UHD-2026-${901 + i}`;

/** Nomes e processos (HFF do candidato e UHD do episódio) de todos os doentes fictícios do histórico. */
export function doentesHistoricoMetricas(): { nome: string; processos: string[] }[] {
  return Array.from({ length: TOTAL_PESSOAS }, (_, i) => ({
    nome: nomeDe(i),
    processos: i < TOTAL_ADMITIDOS ? [processoHffDe(i), processoUhdDe(i)] : [processoHffDe(i)],
  }));
}

const rotuloDe = (data: string, hora: string) => `${data.slice(8, 10)}/${data.slice(5, 7)} ${hora}`;
const iniciais = (nome: string) =>
  nome
    .split(' ')
    .filter((_, k, a) => k === 0 || k === a.length - 1)
    .map((p) => `${p[0]}.`)
    .join(' ');

const membroVazio = { nome: '', numeroMecanografico: '' };
const equipaVazia = {
  medico_1: membroVazio, medico_2: membroVazio, enf_1: membroVazio, enf_2: membroVazio,
  ts_social: membroVazio, nutricionista: membroVazio, outro: membroVazio,
};

interface Pessoa {
  i: number;
  doenteId: string;
  candidatoId: string;
  nome: string;
  concelho: Concelho;
  competencia: Competencia;
  diagnostico: [string, string];
  /** Dia (Lisboa) da referenciação / admissão. */
  dia: string;
}

export async function seedHistoricoMetricas(tx: Tx, agora: Date): Promise<void> {
  const hoje = dataLisboa(agora);
  /** Nada histórico cai em hoje: dia mais recente do histórico = ontem. */
  const ontem = somarDias(hoje, -1);
  const mesAtual = Number(hoje.slice(0, 4)) * 12 + Number(hoje.slice(5, 7)) - 1;
  const instante = (data: string, hora: string): Date => {
    const t = new Date(`${data}T${hora}:00Z`); // 08–13h UTC cai sempre no mesmo dia em Lisboa
    return t.getTime() > agora.getTime() ? agora : t;
  };
  /** Dia `d` do mês `k` meses antes do atual, limitado ao fim do mês e a ontem. */
  const diaDoMes = (k: number, d: number): string => {
    const total = mesAtual - k;
    const ano = Math.floor(total / 12);
    const mes = (total % 12) + 1;
    const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    const data = `${ano}-${pad(mes)}-${pad(Math.min(d, ultimo))}`;
    return data > ontem ? ontem : data;
  };

  // ------------------------------------------------------------ pessoas e calendário
  const admitidos: (Pessoa & { alta: string; equipaId: string })[] = [];
  const recusados: (Pessoa & { motivos: string[]; avaliacaoId: string; recusaId: string })[] = [];
  let i = 0;
  const base = (k: number, d: number): Pessoa => {
    const n = i++;
    return {
      i: n,
      doenteId: `hist-doente-${pad(n, 3)}`,
      candidatoId: `hist-cand-${pad(n, 3)}`,
      nome: nomeDe(n),
      concelho: CONCELHOS[n % CONCELHOS.length]!,
      competencia: COMPETENCIAS[(n * 2 + 1) % COMPETENCIAS.length]!,
      diagnostico: DIAGNOSTICOS[n % DIAGNOSTICOS.length]!,
      dia: diaDoMes(k, d),
    };
  };
  for (let k = 11; k >= 0; k--) {
    for (let j = 0; j < N_ADMITIDOS_POR_MES[11 - k]!; j++) {
      const p = base(k, DIAS_ADMISSAO[j % 4]!);
      const alta = diaDoMes(k, DIAS_ADMISSAO[j % 4]! + ESTADIAS[(p.i + j) % 4]!);
      admitidos.push({ ...p, alta: alta < p.dia ? p.dia : alta, equipaId: EQUIPAS[p.i % 3]! });
    }
  }
  for (let k = 11; k >= 0; k--) {
    for (let j = 0; j < N_RECUSAS_POR_MES[11 - k]!; j++) {
      const p = base(k, 6 + j * 9);
      const motivos = [MOTIVOS[p.i % MOTIVOS.length]!, ...(p.i % 4 === 0 ? [MOTIVOS[(p.i + 3) % MOTIVOS.length]!] : [])].filter(
        (m, x, a) => a.indexOf(m) === x
      );
      recusados.push({ ...p, motivos, avaliacaoId: `hist-aval-r${pad(p.i, 3)}`, recusaId: `hist-rec-${pad(p.i, 3)}` });
    }
  }
  const todos: Pessoa[] = [...admitidos, ...recusados];

  // ------------------------------------------------------------ doentes, moradas
  await tx.insert(doentes).values(
    todos.map((p) => ({
      id: p.doenteId,
      processo: processoHffDe(p.i),
      nome: p.nome,
      dataNascimento: `${1936 + ((p.i * 3) % 45)}-${pad((p.i % 12) + 1)}-${pad((p.i % 27) + 1)}`,
      sexo: (p.i % 2 === 0 ? 'F' : 'M') as 'F' | 'M',
      moradaFiscalHl7: `Morada fiscal fictícia ${p.i + 1}`,
      criadoEm: instante(p.dia, '08:00'),
      atualizadoEm: instante(p.dia, '08:00'),
    }))
  );
  const moradaDe = (p: Pessoa, tipo: 'c' | 'e') => {
    const g = GEO[p.concelho];
    const fregs = FREGUESIAS[p.concelho];
    return {
      id: `hist-mor-${tipo}${pad(p.i, 3)}`,
      texto: `Rua Fictícia ${p.i + 1}, ${(p.i % 9) + 1}.º Esq.`,
      codigoPostal: `${g.cp}-${pad(100 + p.i, 3)}`,
      freguesia: fregs[p.i % fregs.length]!,
      concelho: p.concelho,
      lat: g.lat + (p.i % 10) * 0.002,
      lon: g.lon + (p.i % 7) * 0.002,
      confiancaGeocoder: 'alta' as const,
      pinConfirmadoManualmente: false,
    };
  };
  await tx.insert(moradasInternamento).values([...todos.map((p) => moradaDe(p, 'c')), ...admitidos.map((p) => moradaDe(p, 'e'))]);

  // ------------------------------------------------------------ candidatos (todos referenciados)
  await tx.insert(candidatosSu).values(
    todos.map((p) => {
      const recusa = recusados.find((r) => r.i === p.i);
      return {
        id: p.candidatoId,
        doenteId: p.doenteId,
        moradaId: `hist-mor-c${pad(p.i, 3)}`,
        diagnostico: p.diagnostico[0],
        codigoDiagnostico: p.diagnostico[1],
        janelaInicio: '09:00',
        janelaFim: '12:00',
        competenciaNecessaria: p.competencia,
        duracaoVisitaMin: 30 + (p.i % 3) * 15,
        estadoTriagem: (recusa ? 'recusado' : 'admitido') as 'recusado' | 'admitido',
        motivoRecusa: recusa ? recusa.motivos[0]! : null,
        cuidador24h: !recusa,
        condicoesHabitacao: true,
        consentimentoInformado: true,
        contactoValidado: true,
        telefoneContacto: `91${pad(1000000 + p.i * 137, 7)}`.slice(0, 9),
        observacoesValidacao: 'Registo fictício de demonstração.',
        criadoEm: instante(p.dia, '08:30'),
        atualizadoEm: instante(p.dia, '08:30'),
      };
    })
  );
  await tx.insert(mensagensHl7).values(
    todos.map((p) => ({
      id: `hist-hl7-${pad(p.i, 3)}`,
      candidatoId: p.candidatoId,
      tipo: 'ADT^A04' as const,
      hora: '08:30',
      bruto: `MSH|^~\\&|HIS|HFF|UHD|ULS|${p.dia.replaceAll('-', '')}0830||ADT^A04|HIST${pad(p.i, 3)}|P|2.5`,
    }))
  );
  const sinais = (p: Pessoa, dono: { candidatoId: string } | { episodioId: string }) => ({
    doenteId: p.doenteId,
    ...dono,
    pas: 110 + (p.i % 6) * 5,
    pad: 65 + (p.i % 5) * 4,
    fc: 68 + (p.i % 7) * 4,
    spo2: 93 + (p.i % 6),
    temp: 36.2 + (p.i % 8) * 0.2,
    registadoEmRotulo: '08:30',
    registadoEm: instante(p.dia, '08:30'),
  });
  await tx.insert(sinaisVitais).values(todos.map((p) => sinais(p, { candidatoId: p.candidatoId })));

  // ------------------------------------------------------------ episódios com alta
  const epId = (p: Pessoa) => `hist-ep-${pad(p.i, 3)}`;
  const registoAlta = (p: Pessoa & { alta: string }) => {
    const tipoFecho = FECHOS[p.i % FECHOS.length]!;
    if (tipoFecho === null) return {};
    return {
      tipoFecho,
      destinoAlta: tipoFecho === 'alta_clinica' ? DESTINOS_ALTA[(p.i * 3) % DESTINOS_ALTA.length]! : null,
      origemAlta: 'manual' as const,
      altaRegistadaPor: 'Equipa de demonstração',
      altaRegistadaEm: instante(p.alta, '12:00'),
    };
  };
  await tx.insert(episodiosUhd).values(
    admitidos.map((p) => ({
      id: epId(p),
      doenteId: p.doenteId,
      moradaId: `hist-mor-e${pad(p.i, 3)}`,
      candidatoOrigemId: p.candidatoId,
      numeroProcessoUhd: processoUhdDe(p.i),
      equipaId: p.equipaId,
      diagnostico: p.diagnostico[0],
      dataAdmissao: p.dia,
      dataAltaPrevista: p.alta,
      dataAlta: p.alta,
      ...registoAlta(p),
      estado: 'alta_concluida' as const,
      riscoPrioridade: 1 + (p.i % 4),
      competenciaNecessaria: p.competencia,
      duracaoVisitaMin: 30 + (p.i % 3) * 15,
      criadoEm: instante(p.dia, '12:00'),
      atualizadoEm: instante(p.alta, '12:00'),
    }))
  );
  await tx.insert(fichasSobrevivencia).values(
    admitidos.map((p) => ({
      episodioId: epId(p),
      codigoPredio: `${1000 + p.i}`,
      andarElevador: `${(p.i % 6) + 1}.º andar, com elevador`,
      estacionamento: (['Facil', 'Moderado', 'Critico'] as const)[p.i % 3]!,
      notaEstacionamento: 'Estacionamento na rua.',
      campainha: 'Campainha funcional.',
      animais: 'Sem animais.',
      cuidadorSecundario: 'Sem cuidador secundário.',
    }))
  );
  await tx.insert(episodioProcedimentos).values(
    admitidos.map((p) => ({
      id: `hist-proc-${pad(p.i, 3)}`,
      episodioId: epId(p),
      procedimento: (['antibioterapia_ev', 'colheita_analitica', 'penso_complexo', 'diuretico_ev'] as const)[p.i % 4]!,
      ordem: 0,
    }))
  );
  await tx.insert(prescricoes).values(
    admitidos.map((p) => ({
      id: `hist-presc-${pad(p.i, 3)}`,
      episodioId: epId(p),
      versao: 1,
      descricao: 'Plano terapêutico fictício de demonstração.',
      janelaInicio: '09:00',
      janelaFim: '12:00',
      atualizadoPor: 'Demonstração',
      atualizadoEmRotulo: rotuloDe(p.dia, '09:00'),
      criadoEm: instante(p.dia, '12:00'),
    }))
  );
  await tx.insert(sinaisVitais).values(admitidos.map((p) => sinais(p, { episodioId: epId(p) })));

  // ------------------------------------------------------------ visitas concluídas
  const linhasVisitas: (typeof visitas.$inferInsert)[] = [];
  for (const p of admitidos) {
    for (let t = 0; t < 3; t++) {
      const data = somarDias(p.dia, t);
      if (data > p.alta) break;
      linhasVisitas.push({
        id: `hist-vis-${pad(p.i, 3)}-${t}`,
        episodioId: epId(p),
        data,
        ordemNaRota: p.i % 4,
        tempoPrevistoMin: 30 + (p.i % 3) * 15,
        concluida: true,
        checkInAt: '09:30',
        checkInModo: 'gps_geofence',
        checkOutAt: '10:05',
        atrasoAcumuladoMin: 0,
      });
    }
  }
  await tx.insert(visitas).values(linhasVisitas);

  // ------------------------------------------------------------ avaliações (admissões e recusas)
  const dadosAval = (motivos: string[]): DadosAvaliacao => ({
    dataConsentimentoInformado: '',
    contactoDoente: '',
    cuidadorNaoAplicavelAutonomo: false,
    cuidadorNome: 'Cuidador fictício',
    cuidadorParentesco: 'filho_a',
    cuidadorTelefone: '',
    cuidadorTelemovel: '910000000',
    condicoesHabitabilidade: 'sim',
    condicoesHabitabilidadeJustificacao: '',
    ruaAvTravessa: 'Rua Fictícia',
    numeroAndar: '1',
    freguesiaLocalidadeCP: '',
    pontoReferencia: '',
    terapeuticaDisponivel: 'sim',
    terapeuticaJustificacao: '',
    mcdtsProgramados: 'sim',
    mcdtsJustificacao: '',
    articulacaoOutrasEspecialidades: 'nao',
    articulacaoJustificacao: '',
    dispositivosMedicosDisponiveis: 'sim',
    dispositivosJustificacao: '',
    estabilidadeClinica: motivos.length === 0 ? 'sim' : 'nao',
    tipoTransporte: 'transporte_proprio',
    outroTipoTransporte: '',
    motivosIncumprimento: motivos as DadosAvaliacao['motivosIncumprimento'],
    outrosMotivosTexto: motivos.includes('outros') ? 'Outro motivo fictício.' : '',
    observacoes: '',
  });
  const linhaAval = (p: Pessoa, id: string, motivos: string[], episodioId: string | null) => ({
    id,
    candidatoId: p.candidatoId,
    episodioId,
    processo: processoHffDe(p.i),
    nomeDoente: p.nome,
    diagnostico: p.diagnostico[0],
    registadoEmRotulo: rotuloDe(p.dia, '09:00'),
    registadoPorNome: 'Equipa de demonstração',
    registadoPorMecanografico: '000000',
    tipoAvaliacao: 'primeira_avaliacao' as const,
    admissaoUhd: (motivos.length === 0 ? 'sim' : 'nao') as 'sim' | 'nao',
    avaliadorMedicoNome: 'Médico de demonstração',
    avaliadorMedicoMecanografico: '000001',
    avaliadorEnfermeiroNome: 'Enfermeiro de demonstração',
    avaliadorEnfermeiroMecanografico: '000002',
    dados: dadosAval(motivos),
    criadoEm: instante(p.dia, '09:00'),
    atualizadoEm: instante(p.dia, '09:00'),
  });
  await tx.insert(avaliacoesUhd).values([
    ...admitidos.map((p) => linhaAval(p, `hist-aval-a${pad(p.i, 3)}`, [], epId(p))),
    ...recusados.map((p) => linhaAval(p, p.avaliacaoId, p.motivos, null)),
  ]);

  // ------------------------------------------------------------ recusas com motivos
  await tx.insert(registosRecusa).values(
    recusados.map((p) => ({
      id: p.recusaId,
      candidatoId: p.candidatoId,
      avaliacaoId: p.avaliacaoId,
      candidatoNome: `${iniciais(p.nome)} (${2026 - (1936 + ((p.i * 3) % 45))} anos)`,
      diagnostico: p.diagnostico[0],
      freguesia: FREGUESIAS[p.concelho][p.i % FREGUESIAS[p.concelho].length]!,
      motivo: p.motivos[0]!,
      outroMotivoTexto: p.motivos.includes('outros') ? 'Outro motivo fictício.' : null,
      dataRotulo: p.dia.split('-').reverse().join('/'),
      criadoEm: instante(p.dia, '10:00'),
      atualizadoEm: instante(p.dia, '10:00'),
    }))
  );
  await tx.insert(recusaMotivos).values(
    recusados.flatMap((p) => p.motivos.map((motivo, ordem) => ({ recusaId: p.recusaId, motivo, ordem })))
  );

  // ------------------------------------------------------------ monitorizações e pedidos não programados
  const linhasMon: (typeof monitorizacoesVisita.$inferInsert)[] = [];
  const linhasPedidos: (typeof pedidosVisitaNaoProgramada.$inferInsert)[] = [];
  for (const p of admitidos) {
    for (let j = 0; j < 2; j++) {
      const data = somarDias(p.dia, j + 1) > p.alta ? p.alta : somarDias(p.dia, j + 1);
      const nivel = NIVEIS[(p.i + j * 3) % NIVEIS.length]!;
      const presencial = (p.i + j) % 3 === 0;
      const telefonica = !presencial || (p.i + j) % 2 === 0;
      const dados: DadosMonitorizacao = {
        ...(presencial && {
          presencial: {
            modalidade: 'programada' as const, chegadaData: data, chegadaHora: '09:30', saidaData: data, saidaHora: '10:05',
            duracaoDeslocacao: '10_15' as const, tipoEquipa: 'singular' as const, equipa: equipaVazia,
          },
        }),
        ...(telefonica && {
          telefonica: {
            origem: 'iniciativa_equipa_uhd' as const, dataAvaliacao: data, horaAvaliacao: '10:30', nivelPrevencao: nivel,
            tipoEquipa: 'singular' as const, equipa: equipaVazia,
          },
        }),
        observacoes: '',
      };
      const id = `hist-mon-${pad(p.i, 3)}-${j}`;
      linhasMon.push({
        id,
        episodioId: epId(p),
        contextoOrigem: 'terreno',
        autorNome: 'Equipa de demonstração',
        autorNumeroMecanografico: '000000',
        registadoEmRotulo: rotuloDe(data, '10:30'),
        criadoOffline: false,
        sincronizado: true,
        incluiPresencial: presencial,
        incluiTelefonica: telefonica,
        nivelPrevencao: telefonica ? nivel : null,
        dados,
        criadoEm: instante(data, '11:00'),
        atualizadoEm: instante(data, '11:00'),
      });
      if (telefonica && (nivel === 'P2' || nivel === 'P4')) {
        linhasPedidos.push({
          id: `hist-ped-${pad(p.i, 3)}-${j}`,
          episodioId: epId(p),
          monitorizacaoId: id,
          nivelPrevencao: nivel,
          competenciaRequerida: p.competencia,
          equipaSugeridaId: p.equipaId,
          tempoDeslocacaoEstMin: 10 + (p.i % 4) * 5,
          motivoResumo: 'Pedido de visita não programada (demonstração).',
          criadoEmRotulo: rotuloDe(data, '10:30'),
          estado: 'resolvida',
          criadoEm: instante(data, '11:05'),
          atualizadoEm: instante(data, '11:05'),
        });
      }
    }
  }
  await tx.insert(monitorizacoesVisita).values(linhasMon);
  await tx.insert(pedidosVisitaNaoProgramada).values(linhasPedidos);

  // ------------------------------------------------------------ km poupados por dia (até ontem; hoje é do seed)
  const dias: (typeof indicadoresDiarios.$inferInsert)[] = [];
  const inicio = diaDoMes(11, 1);
  for (let d = inicio, n = 0; d < hoje; d = somarDias(d, 1), n++) {
    dias.push({ data: d, kmPoupados: (8 + ((n * 7) % 13) + (n % 3) * 0.5).toFixed(1) });
  }
  if (dias.length > 0) await tx.insert(indicadoresDiarios).values(dias).onConflictDoNothing();
}
