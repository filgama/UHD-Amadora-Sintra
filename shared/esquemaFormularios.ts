import { z } from 'zod';

const respostaSimNao = z.enum(['sim', 'nao', '']);

/** '' (por responder) ou data real `YYYY-MM-DD` (as vistas fazem `::date`; um valor inválido partiria o SELECT). */
export const dataOuVazio = z.string().refine((v) => {
  if (v === '') return true;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(a, mes - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === d;
}, 'Data inválida (esperado YYYY-MM-DD ou vazio)');
/** '' ou hora `HH:MM` (00:00–23:59). */
export const horaOuVazio = z.string().regex(/^(?:|(?:[01]\d|2[0-3]):[0-5]\d)$/, 'Hora inválida (esperado HH:MM ou vazio)');

/**
 * Conteúdo de `avaliacoes_uhd.dados`: os campos de `RegistoAvaliacaoUHD` que não têm coluna própria.
 * Estrito (campos desconhecidos são erro) e '' mantém-se '' (= por responder). A validação das regras HFF
 * (campos obrigatórios por decisão, limites de texto) é da API.
 */
export const esquemaDadosAvaliacao = z.strictObject({
  dataConsentimentoInformado: dataOuVazio,
  contactoDoente: z.string(),
  cuidadorNaoAplicavelAutonomo: z.boolean(),
  cuidadorNome: z.string(),
  cuidadorParentesco: z.enum(['pai_mae', 'filho_a', 'conjuge', 'outro_a', '']),
  cuidadorTelefone: z.string(),
  cuidadorTelemovel: z.string(),
  condicoesHabitabilidade: respostaSimNao,
  condicoesHabitabilidadeJustificacao: z.string(),
  ruaAvTravessa: z.string(),
  numeroAndar: z.string(),
  freguesiaLocalidadeCP: z.string(),
  pontoReferencia: z.string(),
  terapeuticaDisponivel: respostaSimNao,
  terapeuticaJustificacao: z.string(),
  mcdtsProgramados: respostaSimNao,
  mcdtsJustificacao: z.string(),
  articulacaoOutrasEspecialidades: respostaSimNao,
  articulacaoJustificacao: z.string(),
  dispositivosMedicosDisponiveis: respostaSimNao,
  dispositivosJustificacao: z.string(),
  estabilidadeClinica: respostaSimNao,
  tipoTransporte: z.enum(['transporte_proprio', 'ambulancia_sentado', 'ambulancia_cadeira_rodas', 'ambulancia_maca', 'outro', '']),
  outroTipoTransporte: z.string(),
  motivosIncumprimento: z.array(
    z.enum([
      'voluntariedade_nao_comprovada', 'criterios_sociais', 'criterios_clinicos', 'criterios_geograficos',
      'exequibilidade_nao_garantida', 'dependencia_substancias_alcool', 'ideacao_suicida_psicose',
      'incapacidade_mental', 'incapacidade_fisica_emocional', 'sem_vaga_uhd', 'outros',
    ])
  ),
  outrosMotivosTexto: z.string(),
  observacoes: z.string(),
  /** Só existe quando um médico admitiu apesar de critérios não cumpridos; preenchido pelo servidor. */
  excecaoAdmissao: z
    .strictObject({
      motivos: z.array(z.string()).min(1),
      justificacao: z.string(),
      semaforo: z.enum(['verde', 'amarelo', 'vermelho']),
      policyVersion: z.string(),
      autorizadoPorNome: z.string(),
      autorizadoPorMecanografico: z.string(),
    })
    .optional(),
});

export type DadosAvaliacao = z.infer<typeof esquemaDadosAvaliacao>;

const membroMonitorizacao = z.strictObject({ nome: z.string().max(200), numeroMecanografico: z.string().max(200) });
const equipaMonitorizacao = z.strictObject({
  medico_1: membroMonitorizacao,
  medico_2: membroMonitorizacao,
  enf_1: membroMonitorizacao,
  enf_2: membroMonitorizacao,
  ts_social: membroMonitorizacao,
  nutricionista: membroMonitorizacao,
  outro: membroMonitorizacao,
});
const tipoEquipaMonitorizacao = z.enum(['singular', 'conjunta', '']);

/**
 * Conteúdo de `monitorizacoes_visita.dados`: `presencial` e `telefonica` (opcionais; ausente ≠ presente,
 * mantém-se exatamente) e `observacoes`. Estrito; '' = por responder. Os limites de texto são da API.
 */
export const esquemaDadosMonitorizacao = z.strictObject({
  presencial: z
    .strictObject({
      modalidade: z.enum(['programada', 'nao_programada', '']),
      chegadaData: dataOuVazio,
      chegadaHora: horaOuVazio,
      saidaData: dataOuVazio,
      saidaHora: horaOuVazio,
      duracaoDeslocacao: z.enum(['10_15', '15_20', '20_30', '30_60', '']),
      tipoEquipa: tipoEquipaMonitorizacao,
      equipa: equipaMonitorizacao,
    })
    .optional(),
  telefonica: z
    .strictObject({
      origem: z.enum(['iniciativa_utente_familia', 'iniciativa_equipa_uhd', 'entre_equipa_uhd', '']),
      dataAvaliacao: dataOuVazio,
      horaAvaliacao: horaOuVazio,
      nivelPrevencao: z.enum(['P1', 'P2', 'P3', 'P4', '']).optional(),
      tipoEquipa: tipoEquipaMonitorizacao,
      equipa: equipaMonitorizacao,
    })
    .optional(),
  observacoes: z.string(),
});

export type DadosMonitorizacao = z.infer<typeof esquemaDadosMonitorizacao>;
