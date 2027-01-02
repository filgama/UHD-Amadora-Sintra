import { z } from 'zod';
import { ErroComando, type DefinicaoComando } from '../../../shared/estado';
import {
  aplicarAlteracaoPolitica,
  erroCriteriosPublicar,
  podeAcederBackofficeIT,
  podeEditarPoliticaElegibilidade,
  resolverRBACPorGruposAD,
  validarConfiguracaoIT,
} from '../../engine/policyPermissions';
import type { ConfiguracaoIntegracaoIT, PoliticaElegibilidade } from '../../types/uhd';
import { construirEstadoSeed } from '../estadoInicial';
import { permitirClinico } from './permissoes';
import { episodioInternado } from './episodio';
import { dataHoraLisboa } from './tempo';
import { novoId } from '../id';

const id100 = z.string().min(1).max(100);
const texto = (max: number) => z.string().max(max);
/** Limite do resumo de alteração da política (alinhado com os 1500 das justificações). */
export const MAX_RESUMO_POLITICA_CHARS = 1500;
/** Limite da descrição de uma prescrição ativa. */
export const MAX_DESCRICAO_PRESCRICAO_CHARS = 1500;

/** `policyIdBase`: política ativa sobre a qual o rascunho foi feito (deteta publicações concorrentes). */
export type EntradaPublicarPolitica = { rascunho: PoliticaElegibilidade; resumoAlteracao: string; policyIdBase: string };
export type EntradaConfigIT = ConfiguracaoIntegracaoIT & { versao: number };

type Entrada<T> = z.ZodType<T>;

// --- publicarPolitica ---
const criterioSchema = z.object({
  id: id100,
  categoria: z.enum(['diagnostico', 'estabilidade', 'geografia', 'idade', 'social']),
  label: texto(200),
  descricao: texto(1000),
  parametro: z.enum([
    'idade', 'pas', 'fc', 'spo2', 'temp', 'lactato', 'pcr', 'tempo_conducao', 'concelho',
    'diagnostico_lista', 'exclusao_absoluta', 'geocoder_pin', 'validacao_social', 'checklist_personalizado',
  ]),
  operador: z.enum(['>=', '<=', 'entre', 'pertence', 'obrigatorio']),
  valorMin: z.number().finite().optional(),
  valorMax: z.number().finite().optional(),
  unidade: texto(50).optional(),
  valoresPermitidos: z.array(texto(200)).max(200).optional(),
  severidadeFalha: z.enum(['exclusao', 'validacao']),
  ativo: z.boolean(),
  origem: z.enum(['dgs', 'hospital']),
});
const politicaSchema = z.object({
  versao: z.number().int().min(1).optional(),
  policyId: id100,
  nome: texto(200),
  normaReferencia: texto(500),
  atualizadoPor: texto(200),
  atualizadoEm: texto(100),
  diagnosticosElegiveis: z.array(z.object({ codigo: texto(50), nome: texto(300) })).max(500),
  criterios: z.array(criterioSchema).max(200),
});

export const publicarPolitica: DefinicaoComando<EntradaPublicarPolitica> = {
  nome: 'publicarPolitica',
  entrada: z.object({
    rascunho: politicaSchema,
    resumoAlteracao: z.string().max(MAX_RESUMO_POLITICA_CHARS),
    policyIdBase: id100,
  }) as Entrada<EntradaPublicarPolitica>,
  tipo: 'intencao',
  permitido: (perfil) => podeEditarPoliticaElegibilidade(perfil),
  executar(estado, { rascunho, resumoAlteracao, policyIdBase }, ctx) {
    if (policyIdBase !== estado.politicaElegibilidade.policyId) {
      throw new ErroComando(
        'conflito',
        `A política ativa mudou para ${estado.politicaElegibilidade.policyId} desde que começou a editar. Reveja as alterações sobre a versão atual antes de publicar.`,
      );
    }
    const erro = erroCriteriosPublicar(rascunho.criterios);
    if (erro) throw new ErroComando('invalido', erro);
    // aplicarAlteracaoPolitica usa o relógio da máquina; sobrepomos hora e id com ctx.agora/novoId.
    const res = aplicarAlteracaoPolitica(estado.politicaElegibilidade, rascunho, ctx.perfil, resumoAlteracao);
    if (!res.ok) throw new ErroComando('invalido', res.erro);
    const agoraTxt = dataHoraLisboa(ctx.agora);
    const { versao: _ignorada, ...publicada } = res.politicaPublicada;
    const versaoAtual = estado.politicaElegibilidade.versao;
    const politica: PoliticaElegibilidade = {
      ...publicada,
      ...(versaoAtual !== undefined ? { versao: versaoAtual } : {}),
      atualizadoEm: agoraTxt,
    };
    const auditoria = {
      ...res.entradaAuditoria,
      id: `aud-${novoId()}`,
      timestamp: agoraTxt,
    };
    return {
      estado: {
        ...estado,
        politicaElegibilidade: politica,
        auditoriaPolitica: [auditoria, ...estado.auditoriaPolitica],
      },
      mensagem: `Política ${politica.policyId} publicada por ${ctx.perfil.nome}. Radar SU reavaliado imediatamente.`,
    };
  },
};

// --- guardarConfiguracaoIT ---
const url = texto(500);
const configSchema = z.object({
  versao: z.number().int().min(1),
  dominioAD: url,
  endpointAD: url,
  grupoADDirecaoClinica: url,
  grupoADInformaticaIT: url,
  endpointMirthMLLP: url,
  endpointMotorRotas: url,
  endpointGeocoderPhoton: url,
  raioGeofenceMetros: z.number(),
  retencaoCacheHoras: z.number(),
  timeoutClinicoMinutos: z.number(),
  timeoutBackofficeITMinutos: z.number(),
  timeoutTerrenoPinMinutos: z.number(),
  avisoPreTimeoutSegundos: z.number(),
  endpointHealthRedeHFF: url,
  raioGeofenceHospitalMetros: z.number(),
  intervaloCheckRedeSegundos: z.number(),
  sincronizacaoAutomaticaRedeHFF: z.boolean(),
  // O servidor atribui autor e hora; os valores do cliente são ignorados.
  atualizadoPor: texto(200).optional(),
  atualizadoEm: texto(100).optional(),
});

export const guardarConfiguracaoIT: DefinicaoComando<EntradaConfigIT> = {
  nome: 'guardarConfiguracaoIT',
  entrada: configSchema as unknown as Entrada<EntradaConfigIT>,
  tipo: 'edicao_registo',
  permitido: (perfil) => podeAcederBackofficeIT(perfil),
  versaoAtual: (estado) => estado.configuracaoIT.versao,
  executar(estado, entrada, ctx) {
    const erro = validarConfiguracaoIT(entrada);
    if (erro) throw new ErroComando('invalido', erro);
    // Não deixar a Informática trancar-se fora: quem grava tem de continuar a ser IT com os novos nomes de grupo.
    if (resolverRBACPorGruposAD(ctx.perfil.gruposAD, entrada).role !== 'informatica_it') {
      throw new ErroComando(
        'invalido',
        `Com estes grupos AD a sua conta perderia o acesso ao backoffice IT (não pertence ao grupo "${entrada.grupoADInformaticaIT.trim()}"). Confirme o nome do grupo da Informática.`,
      );
    }
    const { versao: _v, ...resto } = entrada;
    const nova: ConfiguracaoIntegracaoIT = {
      ...resto,
      ...(estado.configuracaoIT.versao !== undefined ? { versao: estado.configuracaoIT.versao } : {}),
      atualizadoPor: `${ctx.perfil.nome} (IT)`,
      atualizadoEm: dataHoraLisboa(ctx.agora),
    };
    return {
      estado: { ...estado, configuracaoIT: nova },
      mensagem: `Configuração IT guardada (Rede HFF: raio ${nova.raioGeofenceHospitalMetros} m · Auto-sync ${
        nova.sincronizacaoAutomaticaRedeHFF ? 'ativo' : 'manual'
      } · Timeouts ${nova.timeoutClinicoMinutos}m/${nova.timeoutBackofficeITMinutos}m/${nova.timeoutTerrenoPinMinutos}m).`,
    };
  },
};

// --- alterarPrescricaoServidor ---
export interface EntradaPrescricao {
  episodioId: string;
  /** Versão que o utilizador estava a ver: se entretanto mudou, tem de a rever antes de gravar. */
  versaoBase: number;
  descricao: string;
  janelaInicio: string;
  janelaFim: string;
}
const horaSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida.');
export const alterarPrescricaoServidor: DefinicaoComando<EntradaPrescricao> = {
  nome: 'alterarPrescricaoServidor',
  entrada: z.object({
    episodioId: id100,
    versaoBase: z.number().int().min(1),
    descricao: z.string().trim().min(1, 'Escreva a prescrição.').max(MAX_DESCRICAO_PRESCRICAO_CHARS),
    janelaInicio: horaSchema,
    janelaFim: horaSchema,
  }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { episodioId, versaoBase, descricao, janelaInicio, janelaFim }, ctx) {
    const ep = episodioInternado(estado, episodioId);
    const atual = ep.prescricao;
    if (versaoBase !== atual.versao) {
      throw new ErroComando('conflito', 'A prescrição foi alterada por outra pessoa. Reveja-a antes de gravar.');
    }
    if (janelaInicio >= janelaFim) {
      throw new ErroComando('invalido', 'A janela tem de começar antes de acabar.');
    }
    if (descricao === atual.descricao && janelaInicio === atual.janelaInicio && janelaFim === atual.janelaFim) {
      throw new ErroComando('invalido', 'Não alterou nada na prescrição.');
    }
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === ep.id
            ? {
                ...e,
                prescricao: {
                  versao: atual.versao + 1,
                  descricao,
                  janelaInicio,
                  janelaFim,
                  atualizadoPor: ctx.perfil.nome,
                  atualizadoEm: dataHoraLisboa(ctx.agora),
                },
              }
            : e,
        ),
      },
      mensagem: `Prescrição de ${ep.nome} atualizada.`,
    };
  },
};

// --- resolverConflito ---
export const resolverConflito: DefinicaoComando<{
  conflitoId: string;
  decisao: 'manter_servidor_anexar_registo' | 'validar_administracao_terreno';
}> = {
  nome: 'resolverConflito',
  entrada: z.object({
    conflitoId: id100,
    decisao: z.enum(['manter_servidor_anexar_registo', 'validar_administracao_terreno']),
  }),
  tipo: 'intencao',
  permitido: (perfil) => permitirClinico(perfil),
  executar(estado, { conflitoId, decisao }) {
    const c = estado.conflitos.find((x) => x.id === conflitoId);
    if (!c) throw new ErroComando('nao_encontrado', `Conflito ${conflitoId.slice(0, 100)} não encontrado.`);
    if (c.resolvido) throw new ErroComando('invalido', 'Este conflito já foi resolvido.');
    return {
      estado: {
        ...estado,
        conflitos: estado.conflitos.map((x) => (x.id === conflitoId ? { ...x, resolvido: true, resolucao: decisao } : x)),
      },
      mensagem: 'Divergência de prescrição resolvida.',
    };
  },
};

// --- reporDadosPiloto ---
/** `dados.reposicaoTotal`: o servidor (Task 14) chama `reporEstadoDemo` em vez de persistir diferenças (auditoria/eventos são append-only). */
export const reporDadosPiloto: DefinicaoComando<Record<string, never>, { reposicaoTotal: true }> = {
  nome: 'reporDadosPiloto',
  entrada: z.object({}).strict() as unknown as Entrada<Record<string, never>>,
  tipo: 'intencao',
  permitido: (perfil, ctx) => perfil.role === 'informatica_it' && ctx.modoDemo,
  executar() {
    return {
      estado: construirEstadoSeed(),
      mensagem: 'Dados sintéticos do piloto repostos para o estado inicial.',
      dados: { reposicaoTotal: true },
    };
  },
};

export const comandosGestao = [
  publicarPolitica,
  guardarConfiguracaoIT,
  alterarPrescricaoServidor,
  resolverConflito,
  reporDadosPiloto,
] as const;
