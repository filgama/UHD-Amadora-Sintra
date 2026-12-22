import { z } from 'zod';
import {
  ErroComando,
  type ContextoComando,
  type DefinicaoComando,
  type EstadoDominio,
} from '../../../shared/estado';
import { dataLisboa } from '../../../shared/datas';
import { esquemaDadosMonitorizacao } from '../../../shared/esquemaFormularios';
import { classificarSinaisVitais, sincronizarEventosOffline } from '../../engine/clinicalOps';
import { avaliarEscalonamentoP2P4, MAX_OBSERVACOES_MONITORIZACAO } from '../../engine/visitMonitoring';
import type {
  AmostraBiologica,
  EpisodioUHD,
  EstadoRedeTerreno,
  EventoClinicoLog,
  RegistoMonitorizacaoVisita,
  SinaisVitais,
} from '../../types/uhd';
import { episodioInternado } from './episodio';
import { permitirClinico } from './permissoes';
import { LIMITES_VITAIS } from '../vitaisUi';
import { dataHoraLisboa, horaHHMM } from './tempo';
import { novoId } from '../id';
import { criarNota } from '../notas';

/** Fator de trânsito por omissão (o mesmo valor inicial do App). */
const FATOR_TRANSITO = 1.1;
/** O risco com que um doente é admitido; volta a este valor quando os sinais normalizam. */
const RISCO_BASE = 3;
const MARGEM_FUTURO_MS = 5 * 60_000;
const LIMITE_PASSADO_MS = 72 * 3600_000;
const id100 = z.string().min(1).max(100);

const baseTerreno = {
  /** Instante ISO capturado no clique (preserva a hora real num reenvio offline). */
  registadoEm: z.string().datetime({ offset: true }),
  /** Metadados de auditoria (não decidem a deteção de conflitos). */
  estadoRede: z.enum(['offline', '4g_rua', 'rede_hospital_hff']),
  modoAviao: z.boolean(),
  /** Versão da prescrição vista pelo cliente no clique; omissão = versão atual (só em comandos sem prescrição). */
  basePrescricaoVersao: z.number().int().min(1).optional(),
};
const basePrescricaoObrigatoria = z.number().int().min(1);

interface BaseTerreno {
  registadoEm: string;
  estadoRede: EstadoRedeTerreno;
  modoAviao: boolean;
  basePrescricaoVersao?: number;
}

const permitido = (perfil: Parameters<typeof permitirClinico>[0]) => permitirClinico(perfil);

function instante(entrada: BaseTerreno, ctx: ContextoComando): Date {
  const d = new Date(entrada.registadoEm);
  if (Number.isNaN(d.getTime())) throw new ErroComando('invalido', 'registadoEm inválido.');
  if (d.getTime() > ctx.agora.getTime() + MARGEM_FUTURO_MS) {
    throw new ErroComando('invalido', 'registadoEm não pode estar no futuro.');
  }
  if (d.getTime() < ctx.agora.getTime() - LIMITE_PASSADO_MS) {
    throw new ErroComando('invalido', 'registadoEm demasiado antigo (mais de 72 h).');
  }
  return d;
}

/** Um registo de outro dia (enviado tarde) fica no histórico, mas não altera a visita de hoje. */
const doProprioDia = (d: Date, ctx: ContextoComando) => dataLisboa(d) === dataLisboa(ctx.agora);

function validarBase(ep: EpisodioUHD, entrada: BaseTerreno): number {
  const base = entrada.basePrescricaoVersao ?? ep.prescricao.versao;
  if (base > ep.prescricao.versao) {
    throw new ErroComando('invalido', 'basePrescricaoVersao superior à versão atual da prescrição.');
  }
  return base;
}

function sincronizadoImediato(estado: EstadoDominio, entrada: BaseTerreno): boolean {
  return entrada.estadoRede === 'rede_hospital_hff' && estado.configuracaoIT.sincronizacaoAutomaticaRedeHFF;
}

function novoEvento(
  estado: EstadoDominio,
  ep: EpisodioUHD,
  entrada: BaseTerreno,
  d: Date,
  tipo: EventoClinicoLog['tipo'],
  resumo: string,
  payload: Record<string, unknown>,
  sincronizadoOverride?: boolean,
): EventoClinicoLog {
  return {
    id: `ev-${novoId()}`,
    episodioId: ep.id,
    equipaId: ep.equipaId,
    tipo,
    timestamp: horaHHMM(d),
    criadoOffline: entrada.modoAviao,
    sincronizado: sincronizadoOverride ?? sincronizadoImediato(estado, entrada),
    basePrescricaoVersao: validarBase(ep, entrada),
    payload,
    resumo,
  };
}

/** Evento ligado à prescrição: o comando é o momento em que chega ao HFF, por isso a deteção de conflito corre aqui. */
function eventoComConflito(
  estado: EstadoDominio,
  ep: EpisodioUHD,
  entrada: BaseTerreno,
  d: Date,
  ctx: ContextoComando,
  tipo: EventoClinicoLog['tipo'],
  resumo: string,
  payload: Record<string, unknown>,
): { evento: EventoClinicoLog; conflitos: EstadoDominio['conflitos'] } {
  const evento = novoEvento(estado, ep, entrada, d, tipo, resumo, payload, true);
  const desatualizado = evento.basePrescricaoVersao < ep.prescricao.versao;
  return {
    evento,
    conflitos: desatualizado
      ? [
          {
            id: `conf-${evento.id}`,
            episodioId: ep.id,
            nomeDoente: ep.nome,
            eventoLocal: { ...evento, sincronizado: true },
            prescricaoServidor: ep.prescricao,
            detetadoEm: ctx.agora.toISOString(),
            resolvido: false,
          },
          ...estado.conflitos,
        ]
      : estado.conflitos,
  };
}

const schema = <I>(s: z.ZodType) => s as unknown as z.ZodType<I>;

// --- registarCheckIn ---
export interface EntradaCheckIn extends BaseTerreno {
  episodioId: string;
  modo: 'gps_geofence' | 'manual_override';
  /** Ausente quando o dispositivo não deu a localização. */
  distanciaMetros?: number;
}
export const registarCheckIn: DefinicaoComando<EntradaCheckIn> = {
  nome: 'registarCheckIn',
  entrada: schema(
    z.object({
      ...baseTerreno,
      episodioId: id100,
      modo: z.enum(['gps_geofence', 'manual_override']),
      distanciaMetros: z.number().finite().min(0).optional(),
    }).refine((v) => v.modo === 'manual_override' || v.distanciaMetros !== undefined, {
      message: 'A chegada por GPS precisa da distância ao domicílio.',
    }),
  ),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioInternado(estado, entrada.episodioId);
    const { modo, distanciaMetros } = entrada;
    const ev = novoEvento(
      estado,
      ep,
      entrada,
      d,
      'check_in',
      modo === 'gps_geofence'
        ? `Chegada confirmada por GPS (a ${distanciaMetros} m do domicílio)`
        : distanciaMetros === undefined
          ? 'Chegada registada manualmente (sem GPS)'
          : `Chegada registada manualmente (GPS a ${distanciaMetros} m do domicílio)`,
      { modo, ...(distanciaMetros !== undefined && { distanciaMetros }) },
    );
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === ep.id && doProprioDia(d, ctx)
            ? // Sem marca: o alerta de segurança desta visita volta a poder disparar (`equipaPorContactar`).
              { ...e, checkInAt: horaHHMM(d), checkInModo: modo, loneWorkerOverdue: undefined }
            : e,
        ),
        eventosLog: [ev, ...estado.eventosLog],
      },
    };
  },
};

// --- registarSinaisVitais ---
const vitaisSchema = z.object({
  pas: z.number().int().min(LIMITES_VITAIS.pas.min).max(LIMITES_VITAIS.pas.max),
  pad: z.number().int().min(LIMITES_VITAIS.pad.min).max(LIMITES_VITAIS.pad.max),
  fc: z.number().int().min(LIMITES_VITAIS.fc.min).max(LIMITES_VITAIS.fc.max),
  spo2: z.number().int().min(LIMITES_VITAIS.spo2.min).max(LIMITES_VITAIS.spo2.max),
  temp: z.number().min(LIMITES_VITAIS.temp.min).max(LIMITES_VITAIS.temp.max),
  lactato: z.number().min(0).max(30).optional(),
  pcr: z.number().min(0).max(1000).optional(),
  registadoEm: z.string().max(50),
});
export interface EntradaSinaisVitais extends BaseTerreno {
  episodioId: string;
  vitais: SinaisVitais;
}
export const registarSinaisVitais: DefinicaoComando<EntradaSinaisVitais> = {
  nome: 'registarSinaisVitais',
  entrada: schema(z.object({ ...baseTerreno, episodioId: id100, vitais: vitaisSchema })),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioInternado(estado, entrada.episodioId);
    // A hora da medição é a do clique, mesmo que o registo só chegue mais tarde (fila offline).
    const vitais = { ...entrada.vitais, medidoEm: d.toISOString() };
    const cls = classificarSinaisVitais(vitais);
    const medidaAtual = ep.sinaisVitaisAtuais.medidoEm;
    const tardia = medidaAtual !== undefined && new Date(medidaAtual).getTime() > d.getTime();
    const reavHora = horaHHMM(new Date(d.getTime() + 60 * 60_000));
    const ev = novoEvento(
      estado,
      ep,
      entrada,
      d,
      'sinais_vitais',
      `Sinais vitais: PA ${vitais.pas}/${vitais.pad}, FC ${vitais.fc}, SpO2 ${vitais.spo2}%, Temp ${vitais.temp}°C (${cls.nivel})`,
      { vitais, classificacao: cls.nivel },
    );
    // «A caminho do hospital» só termina com a alta.
    const aCaminho = ep.estado === 'alerta_su';
    const normalizou = ep.riscoPrioridade === 1 && !ep.visitaNaoProgramadaPendente && !aCaminho;
    const novo: EpisodioUHD = tardia
      ? // Já há uma medição mais recente: esta só entra no histórico.
        { ...ep, leiturasTardias: [...(ep.leiturasTardias ?? []), vitais] }
      : {
          ...ep,
          sinaisVitaisAtuais: vitais,
          estado: aCaminho
            ? 'alerta_su'
            : cls.nivel === 'critico'
              ? 'alerta_clinico'
              : cls.nivel === 'desvio_ligeiro'
                ? 'reavaliacao_60m'
                : ep.altaHoje
                  ? 'alta_prevista'
                  : 'ativo',
          riscoPrioridade: cls.nivel !== 'normal' ? 1 : normalizou ? RISCO_BASE : ep.riscoPrioridade,
          reavaliacaoAte: cls.nivel === 'desvio_ligeiro' ? reavHora : undefined,
        };
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) => (e.id === ep.id ? novo : e)),
        eventosLog: [ev, ...estado.eventosLog],
      },
    };
  },
};

// --- registarAdministracao ---
// Não bloqueia com 'conflito': o evento é guardado com a basePrescricaoVersao do cliente e a
// prescrição não é alterada; se essa versão já não é a atual, o conflito é registado aqui mesmo
// (eventoComConflito), para o médico o resolver.
export interface EntradaAdministracao extends BaseTerreno {
  episodioId: string;
  nota: string;
}
export const registarAdministracao: DefinicaoComando<EntradaAdministracao> = {
  nome: 'registarAdministracao',
  entrada: schema(z.object({ ...baseTerreno, basePrescricaoVersao: basePrescricaoObrigatoria, episodioId: id100, nota: z.string().max(2000) })),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioInternado(estado, entrada.episodioId);
    const { evento, conflitos } = eventoComConflito(estado, ep, entrada, d, ctx, 'administracao_terapeutica', entrada.nota, {
      nota: entrada.nota,
    });
    return { estado: { ...estado, conflitos, eventosLog: [evento, ...estado.eventosLog] } };
  },
};

// --- registarColheitaSangue ---
export interface EntradaColheita extends BaseTerreno {
  episodioId: string;
  tipoAnalise: string;
  refrigerada: boolean;
}
export const registarColheitaSangue: DefinicaoComando<EntradaColheita> = {
  nome: 'registarColheitaSangue',
  entrada: schema(
    z.object({
      ...baseTerreno,
      episodioId: id100,
      tipoAnalise: z.string().min(1).max(200),
      refrigerada: z.boolean(),
    }),
  ),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioInternado(estado, entrada.episodioId);
    const amostra: AmostraBiologica = {
      id: `amo-${novoId()}`,
      episodioId: ep.id,
      nomeDoente: ep.nome,
      equipaId: ep.equipaId,
      tipoAnalise: entrada.tipoAnalise,
      refrigerada: entrada.refrigerada,
      colhidaEmMs: d.getTime(),
      limiteEstabilidadeMin: entrada.refrigerada ? 180 : 120,
      estado: 'em_transporte',
    };
    const ev = novoEvento(
      estado,
      ep,
      entrada,
      d,
      'colheita_sangue',
      `Colheita de sangue (${entrada.tipoAnalise}) · estabilidade ${amostra.limiteEstabilidadeMin} min`,
      { tipoAnalise: entrada.tipoAnalise, refrigerada: entrada.refrigerada },
    );
    return {
      estado: {
        ...estado,
        amostras: [amostra, ...estado.amostras],
        eventosLog: [ev, ...estado.eventosLog],
      },
    };
  },
};

// --- registarAtrasoCascata ---
export interface EntradaAtraso extends BaseTerreno {
  episodioId: string;
  minutos: 15 | 30 | 60;
}
export const registarAtrasoCascata: DefinicaoComando<EntradaAtraso> = {
  nome: 'registarAtrasoCascata',
  entrada: schema(
    z.object({
      ...baseTerreno,
      episodioId: id100,
      minutos: z.union([z.literal(15), z.literal(30), z.literal(60)]),
    }),
  ),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioInternado(estado, entrada.episodioId);
    const ev = novoEvento(
      estado,
      ep,
      entrada,
      d,
      'atraso_cascata',
      `Atraso de ${entrada.minutos} min avisado a partir do domicílio`,
      { minutos: entrada.minutos },
    );
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === ep.id && doProprioDia(d, ctx) ? { ...e, atrasoAcumuladoMin: e.atrasoAcumuladoMin + entrada.minutos } : e,
        ),
        eventosLog: [ev, ...estado.eventosLog],
      },
    };
  },
};

// --- registarCheckOut ---
export interface EntradaCheckOut extends BaseTerreno {
  episodioId: string;
  notaFinal: string;
  acaoEquipamento?: 'recolhido_viatura' | 'recolha_posterior';
}
export const registarCheckOut: DefinicaoComando<EntradaCheckOut> = {
  nome: 'registarCheckOut',
  entrada: schema(
    z.object({
      ...baseTerreno,
      basePrescricaoVersao: basePrescricaoObrigatoria,
      episodioId: id100,
      notaFinal: z.string().trim().min(1, 'Escreva a nota da visita.').max(2000),
      acaoEquipamento: z.enum(['recolhido_viatura', 'recolha_posterior']).optional(),
    }),
  ),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioInternado(estado, entrada.episodioId);
    const hora = horaHHMM(d);
    const { evento: ev, conflitos } = eventoComConflito(estado, ep, entrada, d, ctx, 'check_out', `Visita concluída: ${entrada.notaFinal}`, {
      notaFinal: entrada.notaFinal,
      acaoEquipamento: entrada.acaoEquipamento,
    });
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === ep.id
            ? {
                ...e,
                ...(doProprioDia(d, ctx) && { visitaConcluidaHoje: true, checkOutAt: hora, loneWorkerOverdue: false }),
                // hora do clique (não a do envio), para não a perder num reenvio offline
                notasEvolucao: [criarNota(entrada.notaFinal, { ...ctx, agora: d }), ...e.notasEvolucao],
              }
            : e,
        ),
        equipamentos:
          entrada.acaoEquipamento === 'recolhido_viatura'
            ? estado.equipamentos.map((eqp) =>
                eqp.episodioId === ep.id && eqp.estado === 'em_domicilio'
                  ? { ...eqp, estado: 'recolhido', ultimaAtualizacao: dataHoraLisboa(d) }
                  : eqp,
              )
            : estado.equipamentos,
        conflitos,
        eventosLog: [ev, ...estado.eventosLog],
      },
    };
  },
};

// --- registarMonitorizacaoVisita ---
export interface EntradaMonitorizacao extends BaseTerreno {
  episodioId: string;
  contextoOrigem: 'terreno' | 'camas_virtuais';
  dados: z.infer<typeof esquemaDadosMonitorizacao>;
}
export const registarMonitorizacaoVisita: DefinicaoComando<EntradaMonitorizacao, { monitorizacaoId: string; pedidoId?: string }> = {
  nome: 'registarMonitorizacaoVisita',
  entrada: schema(
    z.object({
      ...baseTerreno,
      episodioId: id100,
      contextoOrigem: z.enum(['terreno', 'camas_virtuais']),
      dados: esquemaDadosMonitorizacao.refine((v) => v.observacoes.length <= MAX_OBSERVACOES_MONITORIZACAO, {
        message: `Observações excedem ${MAX_OBSERVACOES_MONITORIZACAO} caracteres.`,
      }),
    }),
  ),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioInternado(estado, entrada.episodioId);
    const { dados } = entrada;
    const incluiPresencial = dados.presencial !== undefined;
    const incluiTelefonica = dados.telefonica !== undefined;
    if (!incluiPresencial && !incluiTelefonica) {
      throw new ErroComando('invalido', 'Selecione pelo menos um Tipo de Avaliação (Presencial e/ou Telefónica).');
    }
    const emTerreno = entrada.contextoOrigem === 'terreno';
    const sincronizado = emTerreno ? sincronizadoImediato(estado, entrada) : true;
    const registo = {
      id: `mon-${novoId()}`,
      episodioId: ep.id,
      nomeDoente: ep.nome,
      registadoEm: dataHoraLisboa(d),
      contextoOrigem: entrada.contextoOrigem,
      autorNome: ctx.perfil.nome,
      autorNumeroMecanografico: ctx.perfil.numeroMecanografico,
      criadoOffline: emTerreno ? entrada.modoAviao : false,
      sincronizado,
      incluiPresencial,
      incluiTelefonica,
      presencial: dados.presencial,
      telefonica: dados.telefonica
        ? { ...dados.telefonica, nivelPrevencao: dados.telefonica.nivelPrevencao || undefined }
        : undefined,
      observacoes: dados.observacoes.trim(),
    } as RegistoMonitorizacaoVisita;

    const escalonado = avaliarEscalonamentoP2P4(registo, ep, estado.equipas, FATOR_TRANSITO);
    const pedido = escalonado
      ? { ...escalonado, id: `ped-np-${novoId()}`, criadoEm: registo.registadoEm }
      : null;
    const encerraNaoProgramada = incluiPresencial && registo.presencial?.modalidade === 'nao_programada';
    const nivelTel = registo.telefonica?.nivelPrevencao;

    const modalidades: string[] = [];
    if (incluiPresencial) {
      modalidades.push(
        registo.presencial?.modalidade === 'nao_programada' ? 'Presencial (Não prog.)' : 'Presencial (Prog.)',
      );
    }
    if (incluiTelefonica) modalidades.push(nivelTel ? `Telefónica (${nivelTel})` : 'Telefónica');

    const ev = novoEvento(
      estado,
      ep,
      entrada,
      d,
      'monitorizacao_visita',
      `Monitorização registada: ${modalidades.join(' + ')}`,
      {
        monitorizacaoId: registo.id,
        incluiPresencial,
        incluiTelefonica,
        nivelPrevencao: nivelTel ?? null,
      },
      sincronizado,
    );

    const mensagem = pedido
      ? `Alerta ${pedido.nivelPrevencao} criado para ${ep.nome}: sugerida visita não programada com ${pedido.equipaSugeridaNome} (~${pedido.tempoDeslocacaoEstMin} min).`
      : !sincronizado
        ? `Monitorização de ${ep.nome} guardada; falta sincronizar com o hospital.`
        : `Monitorização de visita registada para ${ep.nome} (${modalidades.join(' + ')}).`;

    return {
      estado: {
        ...estado,
        monitorizacoes: [registo, ...estado.monitorizacoes],
        pedidosNaoProgramados: pedido
          ? [pedido, ...estado.pedidosNaoProgramados]
          : encerraNaoProgramada
            ? estado.pedidosNaoProgramados.map((p) =>
                p.episodioId === ep.id && p.estado !== 'resolvida' ? { ...p, estado: 'resolvida' } : p,
              )
            : estado.pedidosNaoProgramados,
        episodios: estado.episodios.map((e) =>
          e.id !== ep.id
            ? e
            : {
                ...e,
                ultimoNivelPrevencao:
                  nivelTel === 'P1' || nivelTel === 'P2' || nivelTel === 'P3' || nivelTel === 'P4'
                    ? nivelTel
                    : e.ultimoNivelPrevencao,
                visitaNaoProgramadaPendente: pedido ? true : encerraNaoProgramada ? false : e.visitaNaoProgramadaPendente,
                riscoPrioridade: pedido ? 1 : e.riscoPrioridade,
              },
        ),
        eventosLog: [ev, ...estado.eventosLog],
      },
      mensagem,
      dados: { monitorizacaoId: registo.id, pedidoId: pedido?.id },
    };
  },
};

// --- agendarVisitaNaoProgramada ---
export const agendarVisitaNaoProgramada: DefinicaoComando<{ pedidoId: string }> = {
  nome: 'agendarVisitaNaoProgramada',
  entrada: z.object({ pedidoId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { pedidoId }, ctx) {
    const pedido = estado.pedidosNaoProgramados.find((p) => p.id === pedidoId);
    if (!pedido) throw new ErroComando('nao_encontrado', `Pedido ${pedidoId.slice(0, 100)} não encontrado.`);
    episodioInternado(estado, pedido.episodioId);
    if (!estado.equipas.some((q) => q.id === pedido.equipaSugeridaId)) {
      throw new ErroComando('nao_encontrado', `Equipa ${pedido.equipaSugeridaId.slice(0, 100)} não encontrada.`);
    }
    const maxOrdem = estado.episodios
      .filter((e) => e.equipaId === pedido.equipaSugeridaId && e.id !== pedido.episodioId)
      .reduce((max, e) => Math.max(max, e.ordemNaRota), 0);
    return {
      estado: {
        ...estado,
        pedidosNaoProgramados: estado.pedidosNaoProgramados.map((p) =>
          p.id === pedidoId ? { ...p, estado: 'agendada_rota' } : p,
        ),
        episodios: estado.episodios.map((e) => {
          if (e.id !== pedido.episodioId) return e;
          const mudouEquipa = e.equipaId !== pedido.equipaSugeridaId;
          return {
            ...e,
            equipaId: pedido.equipaSugeridaId,
            ordemNaRota: mudouEquipa ? maxOrdem + 1 : e.ordemNaRota,
            visitaConcluidaHoje: false,
            visitaNaoProgramadaPendente: true,
            competenciaNecessaria: pedido.competenciaRequerida,
            riscoPrioridade: 1,
            notasEvolucao: [
              criarNota(
                `Visita não programada (${pedido.nivelPrevencao}) adicionada à rota de ${pedido.equipaSugeridaNome}.`,
                ctx,
              ),
              ...e.notasEvolucao,
            ],
          };
        }),
      },
      mensagem: `Visita não programada (${pedido.nivelPrevencao}) de ${pedido.nomeDoente} adicionada à rota de ${pedido.equipaSugeridaNome}.`,
    };
  },
};

// --- resolverPedidoNaoProgramado ---
export const resolverPedidoNaoProgramado: DefinicaoComando<{ pedidoId: string }> = {
  nome: 'resolverPedidoNaoProgramado',
  entrada: z.object({ pedidoId: id100 }),
  tipo: 'intencao',
  permitido,
  executar(estado, { pedidoId }) {
    const pedido = estado.pedidosNaoProgramados.find((p) => p.id === pedidoId);
    if (!pedido) throw new ErroComando('nao_encontrado', `Pedido ${pedidoId.slice(0, 100)} não encontrado.`);
    // Sem `episodioInternado`: um pedido de um episódio já com alta (ex.: transferência para o hospital) tem de poder ser fechado.
    // Não muda o estado do episódio, por isso não o reabre nem apaga `data_alta`.
    if (!estado.episodios.some((e) => e.id === pedido.episodioId)) {
      throw new ErroComando('nao_encontrado', `Episódio ${pedido.episodioId.slice(0, 100)} não encontrado.`);
    }
    return {
      estado: {
        ...estado,
        pedidosNaoProgramados: estado.pedidosNaoProgramados.map((p) =>
          p.id === pedidoId ? { ...p, estado: 'resolvida' } : p,
        ),
        episodios: estado.episodios.map((e) =>
          e.id === pedido.episodioId ? { ...e, visitaNaoProgramadaPendente: false } : e,
        ),
      },
      mensagem: `Alerta ${pedido.nivelPrevencao} de ${pedido.nomeDoente} marcado como resolvido.`,
    };
  },
};

// --- sincronizarEventosTerreno ---
export interface ResumoSincronizacao {
  totalEnviados: number;
  totalConflitos: number;
  totalSemConflito: number;
}
export const sincronizarEventosTerreno: DefinicaoComando<{ origem?: 'manual' | 'automatica' }, ResumoSincronizacao> = {
  nome: 'sincronizarEventosTerreno',
  entrada: schema(z.object({ origem: z.enum(['manual', 'automatica']).optional() }).strict()),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const pendentes = estado.eventosLog.filter((e) => !e.sincronizado);
    if (pendentes.length === 0) {
      return { estado, dados: { totalEnviados: 0, totalConflitos: 0, totalSemConflito: 0 } };
    }
    const res = sincronizarEventosOffline(pendentes, estado.episodios);
    const idsConflito = new Set(estado.conflitos.map((c) => c.id));
    const novosConflitos = res.novosConflitos
      .filter((c) => !idsConflito.has(c.id))
      .map((c) => ({ ...c, detetadoEm: ctx.agora.toISOString() }));
    const syncedIds = new Set(res.eventosSincronizados.map((e) => e.id));
    const totalEnviados = res.eventosSincronizados.length;
    const totalConflitos = novosConflitos.length;
    const totalSemConflito = Math.max(0, totalEnviados - totalConflitos);
    const prefixo =
      entrada.origem === 'automatica'
        ? 'Rede interna HFF detetada — sincronização automática concluída'
        : 'Sincronização manual concluída';
    return {
      estado: {
        ...estado,
        eventosLog: estado.eventosLog.map((ev) => (syncedIds.has(ev.id) ? { ...ev, sincronizado: true } : ev)),
        monitorizacoes: estado.monitorizacoes.map((m) => (m.sincronizado ? m : { ...m, sincronizado: true })),
        conflitos: [...novosConflitos, ...estado.conflitos],
      },
      mensagem:
        totalConflitos > 0
          ? `${prefixo}: ${totalSemConflito} registo(s) sem conflito sincronizados e ${totalConflitos} conflito(s) clínico(s) enviados para Internados UHD (sem sobrescrever).`
          : `${prefixo}: ${totalEnviados} evento(s) clínicos sincronizados com o servidor HFF.`,
      dados: { totalEnviados, totalConflitos, totalSemConflito },
    };
  },
};

export const comandosTerreno = [
  registarCheckIn,
  registarSinaisVitais,
  registarAdministracao,
  registarColheitaSangue,
  registarAtrasoCascata,
  registarCheckOut,
  registarMonitorizacaoVisita,
  agendarVisitaNaoProgramada,
  resolverPedidoNaoProgramado,
  sincronizarEventosTerreno,
] as const;
