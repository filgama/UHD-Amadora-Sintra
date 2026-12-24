import { z } from 'zod';
import {
  ErroComando,
  type DefinicaoComando,
  type EstadoDominio,
} from '../../../shared/estado';
import { dataLisboa } from '../../../shared/datas';
import { gerarCandidatoHL7 } from '../../engine/clinicalOps';
import { comSituacaoClinica } from '../../engine/situacaoClinica';
import { avaliarCandidatoDGS, comSinaisDoEpisodio, episodioAtivoDe } from '../../engine/dgsRules';
import {
  comporTextoMorada,
  corrigirMorada,
  construirRegistoAvaliacaoUHD,
  formatarResumoCuidador,
  LABELS_TIPO_AVALIACAO_UHD,
  lerLocalidade,
  validarRascunhoAvaliacaoUHD,
} from '../../engine/uhdAssessment';
import type {
  CandidatoSU,
  Coordenadas,
  EpisodioUHD,
  MoradaClinica,
  PerfilUtilizador,
  RascunhoAvaliacaoUHD,
  RegistoRecusa,
  ValidacaoHumana,
} from '../../types/uhd';
import { dataOuVazio, esquemaDadosAvaliacao } from '../../../shared/esquemaFormularios';
import { permitirClinico, permitirDemo } from './permissoes';
import { CAPACIDADE_MAX_CAMAS } from '../../../shared/constantes';
import { diaHora, horaHHMM } from './tempo';
import { novoId } from '../id';
import { criarNota } from '../notas';
import { contar } from '../../../shared/texto';


/**
 * Edição do candidato pela UI (sincronização da avaliação e confirmação rápida do pin): só os campos de
 * validação humana e o texto, localidade e pin da morada de internamento. Identidade do doente, dados HL7 e estado de
 * triagem vêm sempre do estado guardado; outras chaves enviadas são descartadas.
 */
export interface EntradaAtualizarCandidato {
  id: string;
  versao: number;
  validacao?: Partial<ValidacaoHumana>;
  moradaInternamento?: Partial<
    Pick<MoradaClinica, 'texto' | 'freguesia' | 'concelho' | 'codigoPostal' | 'pinConfirmadoManualmente'>
  >;
}

const atualizarCandidatoSchema: z.ZodType<EntradaAtualizarCandidato> = z.object({
  id: z.string().min(1),
  versao: z.number().int(),
  validacao: z
    .object({
      cuidador24h: z.boolean(),
      condicoesHabitacao: z.boolean(),
      consentimentoInformado: z.boolean(),
      contactoValidado: z.boolean(),
      telefoneContacto: z.string().max(200),
      observacoes: z.string().max(2000),
      validacoesPersonalizadas: z.record(z.string().min(1).max(200), z.boolean()),
    })
    .partial()
    .optional(),
  moradaInternamento: z
    .object({
      texto: z.string().max(500),
      freguesia: z.string().max(200),
      concelho: z.enum(['Amadora', 'Sintra', 'Outro']),
      codigoPostal: z.string().max(20),
      pinConfirmadoManualmente: z.boolean(),
    })
    .partial()
    .optional(),
});

const avaliadorSchema = z.object({ nome: z.string(), numeroMecanografico: z.string() });
// A exceção é construída pelo servidor a partir da sessão; o cliente só envia a justificação
const rascunhoSchema = esquemaDadosAvaliacao.omit({ excecaoAdmissao: true }).extend({
  justificacaoExcecaoAdmissao: z.string().default(''),
  tipoAvaliacao: z.enum(['primeira_avaliacao', 'reavaliacao', '']),
  admissaoUHD: z.enum(['sim', 'nao', '']),
  dataTransferenciaPrevista: dataOuVazio,
  avaliadorMedico: avaliadorSchema,
  avaliadorEnfermeiro: avaliadorSchema,
  origemAutopreenchimento: z.object({
    dgs: z.string().optional(),
    morada: z.string().optional(),
    avaliador: z.string().optional(),
    baseadoEmReavaliacao: z.boolean().optional(),
  }),
}) as unknown as z.ZodType<RascunhoAvaliacaoUHD>;
const coordsSchema = z.object({ lat: z.number(), lon: z.number() });

// --- gerarHL7 ---
export const gerarHL7: DefinicaoComando<Record<string, never>> = {
  nome: 'gerarHL7',
  entrada: z.object({}).strict() as unknown as z.ZodType<Record<string, never>>,
  tipo: 'intencao',
  permitido: permitirDemo,
  executar(estado, _entrada, ctx) {
    const contador = estado.candidatos.filter((c) => c.hl7Raw).length;
    const base = gerarCandidatoHL7(contador, ctx.agora);
    const novo: CandidatoSU = { ...base, id: `cand-hl7-${novoId()}` };
    return {
      estado: { ...estado, candidatos: [novo, ...estado.candidatos] },
      mensagem: `Mensagem ${novo.hl7Tipo} ingerida no canal Mirth e encaminhada para o Radar SU (${novo.nome}).`,
    };
  },
};

// --- simularRegressoSU ---
export const simularRegressoSU: DefinicaoComando<Record<string, never>> = {
  nome: 'simularRegressoSU',
  entrada: z.object({}).strict() as unknown as z.ZodType<Record<string, never>>,
  tipo: 'intencao',
  permitido: permitirDemo,
  executar(estado, _entrada, ctx) {
    const alvo = estado.episodios.find((e) => e.estado !== 'alta_concluida' && e.estado !== 'alerta_su');
    if (!alvo) {
      return { estado, mensagem: 'Não há doentes UHD elegíveis para simular um doente a caminho do hospital.' };
    }
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === alvo.id
            ? {
                ...e,
                estado: 'alerta_su',
                riscoPrioridade: 1,
                alertaSuDetalhe: `Registado às ${horaHHMM(ctx.agora)} — visita cancelada automaticamente.`,
              }
            : e,
        ),
      },
      mensagem: `Evento ADT^A04 processado: ${alvo.nome} a caminho do hospital — sinalizado em Internados UHD.`,
    };
  },
};

// --- atualizarCandidato ---
/** Confirmar o pin vale para a morada que fica: uma morada mudada no mesmo pedido volta a pedir confirmação. */
function moradaCorrigida(
  atual: CandidatoSU['moradaInternamento'],
  alteracoes: EntradaAtualizarCandidato['moradaInternamento'],
) {
  if (!alteracoes) return atual;
  const { pinConfirmadoManualmente, ...campos } = alteracoes;
  const depois = corrigirMorada(atual, campos);
  return pinConfirmadoManualmente === undefined || depois.texto !== atual.texto ? depois : { ...depois, pinConfirmadoManualmente };
}

export const atualizarCandidato: DefinicaoComando<EntradaAtualizarCandidato> = {
  nome: 'atualizarCandidato',
  entrada: atualizarCandidatoSchema,
  tipo: 'edicao_registo',
  permitido: (perfil) => permitirClinico(perfil),
  versaoAtual: (estado, { id }) => estado.candidatos.find((c) => c.id === id)?.versao,
  executar(estado, { id, validacao, moradaInternamento }) {
    if (!estado.candidatos.some((c) => c.id === id)) {
      throw new ErroComando('nao_encontrado', `Candidato ${id} não encontrado.`);
    }
    return {
      estado: {
        ...estado,
        candidatos: estado.candidatos.map((c) =>
          c.id === id
            ? {
                ...c,
                validacao: { ...c.validacao, ...validacao },
                moradaInternamento: moradaCorrigida(c.moradaInternamento, moradaInternamento),
              }
            : c,
        ),
      },
    };
  },
};

// --- submeterAvaliacaoUHD ---
export interface EntradaSubmeterAvaliacao {
  candidatoId: string;
  rascunho: RascunhoAvaliacaoUHD;
  equipaRecomendadaId?: string;
}

/** Quem tem a sessão é o avaliador da sua profissão; o cliente só indica o da outra. */
function comAvaliadorDaSessao(r: RascunhoAvaliacaoUHD, perfil: PerfilUtilizador): RascunhoAvaliacaoUHD {
  const eu = { nome: perfil.nome, numeroMecanografico: perfil.numeroMecanografico };
  return perfil.role === 'enfermeiro_uhd' ? { ...r, avaliadorEnfermeiro: eu } : { ...r, avaliadorMedico: eu };
}

export const submeterAvaliacaoUHD: DefinicaoComando<EntradaSubmeterAvaliacao, { episodioId?: string }> = {
  nome: 'submeterAvaliacaoUHD',
  entrada: z.object({
    candidatoId: z.string(),
    rascunho: rascunhoSchema,
    equipaRecomendadaId: z.string().optional(),
  }) as unknown as z.ZodType<EntradaSubmeterAvaliacao>,
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, entrada, ctx) {
    const { candidatoId, equipaRecomendadaId } = entrada;
    const guardado = estado.candidatos.find((c) => c.id === candidatoId);
    if (!guardado) throw new ErroComando('nao_encontrado', `Candidato ${candidatoId} não encontrado.`);
    const perfilAtivo = ctx.perfil;
    const rascunho = comAvaliadorDaSessao(entrada.rascunho, perfilAtivo);
    // Os critérios avaliam-se com a morada que a pessoa escreveu, não com a que veio do hospital.
    const localidade = lerLocalidade(rascunho.freguesiaLocalidadeCP, guardado.moradaInternamento);
    const candidato: CandidatoSU = {
      ...guardado,
      moradaInternamento: corrigirMorada(guardado.moradaInternamento, {
        texto: comporTextoMorada(rascunho.ruaAvTravessa, rascunho.numeroAndar),
        ...localidade,
      }),
    };
    const episodioExistente = episodioAtivoDe(estado.episodios, candidato.id);
    // Sem isto o doente ficava «recusado» na triagem e internado ao mesmo tempo.
    if (episodioExistente && rascunho.admissaoUHD === 'nao') {
      throw new ErroComando(
        'conflito',
        'Este doente já está internado na UHD. Para terminar o internamento, registe a alta em Internados UHD.',
      );
    }
    // A cama do próprio doente não conta: reavaliar não ocupa uma vaga nova.
    const camasOcupadas = estado.episodios.filter(
      (e) => e.estado !== 'alta_concluida' && e.id !== episodioExistente?.id,
    ).length;
    const decisaoDGS = avaliarCandidatoDGS(
      comSinaisDoEpisodio(candidato, episodioExistente),
      estado.politicaElegibilidade,
    );
    const validacao = validarRascunhoAvaliacaoUHD(rascunho, Math.max(0, CAPACIDADE_MAX_CAMAS - camasOcupadas), {
      decisaoDGS,
      perfilAtivo,
      hoje: dataLisboa(ctx.agora),
    });
    if (!validacao.valido) {
      const primeira = Object.values(validacao.errosPorCampo)[0] ?? 'Avaliação inválida.';
      throw new ErroComando('invalido', primeira);
    }

    const uuid = novoId();
    const moradaAtualizada = candidato.moradaInternamento;
    const cuidadorResumo = formatarResumoCuidador(rascunho);
    const pontoRefLimpo = rascunho.pontoReferencia.trim() || undefined;

    if (rascunho.admissaoUHD === 'sim') {
      if (equipaRecomendadaId && !estado.equipas.some((e) => e.id === equipaRecomendadaId && e.ativa)) {
        throw new ErroComando(
          'conflito',
          'A equipa sugerida deixou de estar disponível. Volte a simular o impacto na rota e submeta de novo.',
        );
      }
      if (!localidade.concelho) {
        throw new ErroComando('invalido', 'Indique a freguesia, o concelho e o código postal, separados por vírgulas.');
      }
      const equipaDestino =
        equipaRecomendadaId ??
        episodioExistente?.equipaId ??
        estado.equipas.find((e) => e.ativa)?.id ??
        estado.equipas[0]?.id ??
        'eq-a';
      const episodioId = episodioExistente?.id ?? `ep-${uuid}`;
      const registoAvaliacao = construirRegistoAvaliacaoUHD({
        candidato,
        rascunho,
        decisaoDGS,
        perfilAtivo,
        episodioId,
        registadoEm: diaHora(ctx.agora),
        id: `aval-${uuid}`,
      });
      const notasExcecao = registoAvaliacao.excecaoAdmissao
        ? [criarNota(`Admissão por exceção clínica: ${registoAvaliacao.excecaoAdmissao.justificacao}`, ctx)]
        : [];
      const maxOrdem = estado.episodios
        .filter((e) => e.equipaId === equipaDestino)
        .reduce((max, e) => Math.max(max, e.ordemNaRota), 0);
      const rotuloTipo = LABELS_TIPO_AVALIACAO_UHD[registoAvaliacao.tipoAvaliacao];

      const novoOuAtualizadoEpisodio: EpisodioUHD = episodioExistente
        ? {
            ...episodioExistente,
            moradaInternamento: moradaAtualizada,
            dataTransferenciaPrevista: rascunho.dataTransferenciaPrevista || undefined,
            tipoTransporteAdmissao: rascunho.tipoTransporte || undefined,
            outroTipoTransporte:
              rascunho.tipoTransporte === 'outro' ? rascunho.outroTipoTransporte.trim() || undefined : undefined,
            fichaSobrevivencia: {
              ...episodioExistente.fichaSobrevivencia,
              andarElevador: rascunho.numeroAndar.trim() || episodioExistente.fichaSobrevivencia.andarElevador,
              cuidadorSecundario: cuidadorResumo,
              cuidadorPrincipalResumo: cuidadorResumo,
              doenteAutonomo: rascunho.cuidadorNaoAplicavelAutonomo,
              pontoReferencia: pontoRefLimpo ?? episodioExistente.fichaSobrevivencia.pontoReferencia,
            },
            notasEvolucao: [
              ...notasExcecao,
              criarNota(`${rotuloTipo} UHD atualizada por ${perfilAtivo.nome}.`, ctx),
              ...episodioExistente.notasEvolucao,
            ],
          }
        : comSituacaoClinica({
            id: episodioId,
            candidatoOrigemId: candidato.id,
            processo: candidato.processo.replace('HFF', 'UHD'),
            nome: candidato.nome,
            idade: candidato.idade,
            sexo: candidato.sexo,
            diagnostico: candidato.diagnostico,
            diaInternamento: 1,
            // Sem data: a previsão de alta fica por confirmar até alguém a definir.
            previsaoAltaDias: null,
            altaHoje: false,
            estado: 'ativo',
            riscoPrioridade: 3,
            moradaFiscalHL7: candidato.moradaFiscalHL7,
            moradaInternamento: moradaAtualizada,
            fichaSobrevivencia: {
              codigoPredio: 'Confirmar na 1ª visita',
              andarElevador: rascunho.numeroAndar.trim() || 'Confirmar acesso',
              estacionamento: 'PorConfirmar',
              notaEstacionamento: pontoRefLimpo ? `Referência: ${pontoRefLimpo}` : 'Confirmar na 1ª visita',
              campainha: 'Confirmar na 1ª visita',
              animais: 'Sem registo',
              cuidadorSecundario: cuidadorResumo,
              cuidadorPrincipalResumo: cuidadorResumo,
              doenteAutonomo: rascunho.cuidadorNaoAplicavelAutonomo,
              pontoReferencia: pontoRefLimpo,
            },
            sinaisVitaisAtuais: candidato.sinaisVitais,
            procedimentos: candidato.procedimentosPrevistos,
            prescricao: {
              versao: 1,
              descricao: `Plano admissão UHD (${candidato.codigoDiagnostico})`,
              janelaInicio: candidato.janelaHorariaSugerida.inicio,
              janelaFim: candidato.janelaHorariaSugerida.fim,
              atualizadoPor: perfilAtivo.nome,
              atualizadoEm: diaHora(ctx.agora),
            },
            competenciaNecessaria: candidato.competenciaNecessaria,
            duracaoVisitaMin: candidato.duracaoVisitaMin,
            equipaId: equipaDestino,
            ordemNaRota: maxOrdem + 1,
            visitaConcluidaHoje: false,
            tempoPrevistoMin: candidato.duracaoVisitaMin,
            atrasoAcumuladoMin: 0,
            dataTransferenciaPrevista: rascunho.dataTransferenciaPrevista || undefined,
            tipoTransporteAdmissao: rascunho.tipoTransporte || undefined,
            outroTipoTransporte:
              rascunho.tipoTransporte === 'outro' ? rascunho.outroTipoTransporte.trim() || undefined : undefined,
            notasEvolucao: [
              ...notasExcecao,
              criarNota(`Admitido em UHD (${rotuloTipo} · ${candidato.moradaInternamento.freguesia}).`, ctx),
            ],
          });

      const novo: EstadoDominio = {
        ...estado,
        candidatos: estado.candidatos.map((c) =>
          c.id === candidato.id
            ? { ...c, moradaInternamento: moradaAtualizada, estadoTriagem: 'admitido', motivoRecusa: undefined }
            : c,
        ),
        episodios: episodioExistente
          ? estado.episodios.map((e) => (e.id === episodioId ? novoOuAtualizadoEpisodio : e))
          : [novoOuAtualizadoEpisodio, ...estado.episodios],
        avaliacoesUHD: [
          registoAvaliacao,
          ...estado.avaliacoesUHD.map((a) =>
            a.candidatoId === candidato.id && !a.episodioId ? { ...a, episodioId } : a,
          ),
        ],
      };
      return {
        estado: novo,
        mensagem: `${candidato.nome} admitido em cama virtual UHD (${rotuloTipo} registada com dados para o Terreno).`,
        dados: { episodioId },
      };
    }

    // Não Admissão UHD -> avaliação cronológica + registo de recusa
    const registoAvaliacao = construirRegistoAvaliacaoUHD({
      candidato,
      rascunho,
      decisaoDGS,
      perfilAtivo,
      registadoEm: diaHora(ctx.agora),
      id: `aval-${uuid}`,
    });
    const motivosSelecionados = registoAvaliacao.motivosIncumprimento;
    const motivoPrincipal = motivosSelecionados[0] ?? 'outros';
    const registoRecusa: RegistoRecusa = {
      id: `rec-${uuid}`,
      candidatoId: candidato.id,
      avaliacaoId: registoAvaliacao.id,
      candidatoNome: candidato.nome,
      diagnostico: candidato.diagnostico,
      freguesia: candidato.moradaInternamento.freguesia,
      motivo: motivoPrincipal,
      motivos: motivosSelecionados,
      outroMotivoTexto: registoAvaliacao.outrosMotivosTexto || undefined,
      data: diaHora(ctx.agora),
    };
    return {
      estado: {
        ...estado,
        candidatos: estado.candidatos.map((c) =>
          c.id === candidato.id
            ? { ...c, moradaInternamento: moradaAtualizada, estadoTriagem: 'recusado', motivoRecusa: motivoPrincipal }
            : c,
        ),
        recusas: [registoRecusa, ...estado.recusas],
        avaliacoesUHD: [registoAvaliacao, ...estado.avaliacoesUHD],
      },
      mensagem: `${LABELS_TIPO_AVALIACAO_UHD[registoAvaliacao.tipoAvaliacao]} de não admissão registada para ${candidato.nome} (${contar(motivosSelecionados.length, 'motivo', 'motivos')}).`,
      dados: {},
    };
  },
};

// --- confirmarPinCandidato ---
export const confirmarPinCandidato: DefinicaoComando<{ candidatoId: string; coords: Coordenadas }> = {
  nome: 'confirmarPinCandidato',
  entrada: z.object({ candidatoId: z.string(), coords: coordsSchema }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { candidatoId, coords }) {
    return {
      estado: {
        ...estado,
        candidatos: estado.candidatos.map((c) =>
          c.id === candidatoId
            ? { ...c, moradaInternamento: { ...c.moradaInternamento, coords, pinConfirmadoManualmente: true } }
            : c,
        ),
      },
      mensagem: 'Pin ajustado manualmente no mapa. Morada desbloqueada para admissão e rota.',
    };
  },
};

export const comandosTriagem = [
  gerarHL7,
  simularRegressoSU,
  atualizarCandidato,
  submeterAvaliacaoUHD,
  confirmarPinCandidato,
] as const;
