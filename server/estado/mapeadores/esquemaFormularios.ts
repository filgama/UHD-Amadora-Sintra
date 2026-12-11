import { z } from 'zod';

const respostaSimNao = z.enum(['sim', 'nao', '']);

/**
 * Conteúdo de `avaliacoes_uhd.dados`: os campos de `RegistoAvaliacaoUHD` que não têm coluna própria.
 * Estrito (campos desconhecidos são erro) e '' mantém-se '' (= por responder). A validação das regras HFF
 * (campos obrigatórios por decisão, limites de texto) é da API.
 */
export const esquemaDadosAvaliacao = z.strictObject({
  dataConsentimentoInformado: z.string(),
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
});

export type DadosAvaliacao = z.infer<typeof esquemaDadosAvaliacao>;

const membroMonitorizacao = z.strictObject({ nome: z.string(), numeroMecanografico: z.string() });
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
      chegadaData: z.string(),
      chegadaHora: z.string(),
      saidaData: z.string(),
      saidaHora: z.string(),
      duracaoDeslocacao: z.enum(['10_15', '15_20', '20_30', '30_60', '']),
      tipoEquipa: tipoEquipaMonitorizacao,
      equipa: equipaMonitorizacao,
    })
    .optional(),
  telefonica: z
    .strictObject({
      origem: z.enum(['iniciativa_utente_familia', 'iniciativa_equipa_uhd', 'entre_equipa_uhd', '']),
      dataAvaliacao: z.string(),
      horaAvaliacao: z.string(),
      nivelPrevencao: z.enum(['P1', 'P2', 'P3', 'P4', '']).optional(),
      tipoEquipa: tipoEquipaMonitorizacao,
      equipa: equipaMonitorizacao,
    })
    .optional(),
  observacoes: z.string(),
});

export type DadosMonitorizacao = z.infer<typeof esquemaDadosMonitorizacao>;
