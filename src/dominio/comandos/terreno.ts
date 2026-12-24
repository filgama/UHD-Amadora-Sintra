import { z } from 'zod';
import {
  ErroComando,
  type ContextoComando,
  type DefinicaoComando,
  type EstadoDominio,
} from '../../../shared/estado';
import { esquemaDadosMonitorizacao } from '../../../shared/esquemaFormularios';
import { FR_MAX, FR_MIN, LIMITES_VITAIS, vitaisAConfirmar, type CampoVital } from '../../../shared/limitesVitais';
import { classificarSinaisVitais, sincronizarEventosOffline } from '../../engine/clinicalOps';
import { comPrioridade, comSituacaoClinica } from '../../engine/situacaoClinica';
import { avaliarEscalonamentoP2P4, MAX_OBSERVACOES_MONITORIZACAO, validarDadosMonitorizacao } from '../../engine/visitMonitoring';
import type {
  AmostraBiologica,
  EpisodioUHD,
  EstadoRedeTerreno,
  EventoClinicoLog,
  RegistoMonitorizacaoVisita,
  SinaisVitais,
  VisitaTardia,
} from '../../types/uhd';
import { dataLisboa } from '../../../shared/datas';
import { permitirClinico } from './permissoes';
import { diaHora, horaHHMM } from './tempo';
import { novoId } from '../id';
import { comVisitaDeNovo } from '../decisaoReuniao';
import { criarNota } from '../notas';
import { contar } from '../../../shared/texto';

/** Fator de trânsito por omissão (o mesmo valor inicial do App). */
const FATOR_TRANSITO = 1.1;
const MARGEM_FUTURO_MS = 5 * 60_000;
const LIMITE_PASSADO_MS = 72 * 3600_000;
const id100 = z.string().min(1).max(100);

export const baseTerreno = {
  /** Instante ISO capturado no clique (preserva a hora real num reenvio offline). */
  registadoEm: z.string().datetime({ offset: true }),
  /** Metadados de auditoria (não decidem a deteção de conflitos). */
  estadoRede: z.enum(['offline', '4g_rua', 'rede_hospital_hff']),
  modoAviao: z.boolean(),
  /** Versão da prescrição vista pelo cliente no clique; omissão = versão atual (só em comandos sem prescrição). */
  basePrescricaoVersao: z.number().int().min(1).optional(),
};
const basePrescricaoObrigatoria = z.number().int().min(1);

export interface BaseTerreno {
  registadoEm: string;
  estadoRede: EstadoRedeTerreno;
  modoAviao: boolean;
  basePrescricaoVersao?: number;
}

const permitido = (perfil: Parameters<typeof permitirClinico>[0]) => permitirClinico(perfil);

export function instante(entrada: BaseTerreno, ctx: ContextoComando): Date {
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

/** O dia do registo (Lisboa), se não for o de hoje: então não conta para a visita de hoje. */
function diaAnterior(d: Date, ctx: ContextoComando): string | null {
  const dia = dataLisboa(d);
  return dia === dataLisboa(ctx.agora) ? null : dia;
}

/** `AAAA-MM-DD` → `DD/MM`. */
const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

const comVisitaTardia = (e: EpisodioUHD, visita: VisitaTardia): EpisodioUHD => ({
  ...e,
  visitasTardias: [...(e.visitasTardias ?? []), visita],
});

const mensagemTardia = (o_que: string, ep: EpisodioUHD, dia: string) =>
  `${o_que} de ${ep.nome}: ficou no dia ${diaMes(dia)}. A visita de hoje não foi alterada.`;

function episodioDe(estado: EstadoDominio, id: string): EpisodioUHD {
  const ep = estado.episodios.find((e) => e.id === id);
  if (!ep) throw new ErroComando('nao_encontrado', `Episódio ${id.slice(0, 100)} não encontrado.`);
  // Um episódio fechado não volta a ser alterado: gravá-lo reabria-o e apagava `data_alta`.
  if (ep.estado === 'alta_concluida') throw new ErroComando('conflito', 'Este episódio já teve alta.');
  return ep;
}

function validarBase(ep: EpisodioUHD, entrada: BaseTerreno): number {
  const base = entrada.basePrescricaoVersao ?? ep.prescricao.versao;
  if (base > ep.prescricao.versao) {
    throw new ErroComando('invalido', 'basePrescricaoVersao superior à versão atual da prescrição.');
  }
  return base;
}

function novoEvento(
  ctx: ContextoComando,
  ep: EpisodioUHD,
  entrada: BaseTerreno,
  d: Date,
  tipo: EventoClinicoLog['tipo'],
  resumo: string,
  payload: Record<string, unknown>,
): EventoClinicoLog {
  return {
    id: `ev-${novoId()}`,
    episodioId: ep.id,
    equipaId: ep.equipaId,
    tipo,
    timestamp: horaHHMM(d),
    criadoOffline: entrada.modoAviao,
    // O que o servidor grava está sincronizado; só a aplicação local (fila sem rede) fica por enviar.
    sincronizado: !ctx.semRede,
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
  const evento = novoEvento(ctx, ep, entrada, d, tipo, resumo, payload);
  const desatualizado = evento.basePrescricaoVersao < ep.prescricao.versao;
  return {
    evento,
    conflitos: desatualizado
      ? [
          {
            id: `conf-${evento.id}`,
            episodioId: ep.id,
            nomeDoente: ep.nome,
            eventoLocal: evento,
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
  /** Distância lida pelo GPS do telemóvel; ausente quando não houve leitura. */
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
      message: 'Uma chegada confirmada por GPS precisa da distância lida.',
    }),
  ),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioDe(estado, entrada.episodioId);
    const { modo, distanciaMetros } = entrada;
    const ev = novoEvento(
      ctx,
      ep,
      entrada,
      d,
      'check_in',
      modo === 'gps_geofence'
        ? `Check-in EVV por GPS local (${distanciaMetros}m)`
        : distanciaMetros === undefined
          ? 'Check-in manual (sem leitura de GPS)'
          : `Check-in manual (GPS a ${distanciaMetros}m do domicílio)`,
      { modo, ...(distanciaMetros !== undefined && { distanciaMetros }) },
    );
    const dia = diaAnterior(d, ctx);
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) => {
          if (e.id !== ep.id) return e;
          if (dia) return comVisitaTardia(e, { data: dia, checkInAt: horaHHMM(d), checkInModo: modo });
          return { ...e, checkInAt: horaHHMM(d), checkInModo: modo, loneWorkerOverdue: false };
        }),
        eventosLog: [ev, ...estado.eventosLog],
      },
      ...(dia && { mensagem: mensagemTardia('Chegada', ep, dia) }),
    };
  },
};

// --- registarSinaisVitais ---
const vital = (campo: CampoVital) => {
  const { nome, minAbs: min, maxAbs: max, inteiro } = LIMITES_VITAIS[campo];
  const n = z.number().min(min, `${nome} abaixo de ${min}.`).max(max, `${nome} acima de ${max}.`);
  return inteiro ? n.int(`${nome} sem casas decimais.`) : n;
};
const vitaisSchema = z.object({
  pas: vital('pas'),
  pad: vital('pad'),
  fc: vital('fc'),
  spo2: vital('spo2'),
  temp: vital('temp'),
  lactato: z.number().min(0).max(30).optional(),
  pcr: z.number().min(0).max(1000).optional(),
  fr: z.number().int().min(FR_MIN).max(FR_MAX).optional(),
  oxigenio: z.boolean().optional(),
  consciencia: z.enum(['alerta', 'confusao', 'voz', 'dor', 'sem_resposta']).optional(),
  registadoEm: z.string().max(50),
});
export interface EntradaSinaisVitais extends BaseTerreno {
  episodioId: string;
  vitais: SinaisVitais;
  /** Quem mediu confirmou os valores fora dos limites habituais. */
  valoresConfirmados?: boolean;
}
export const registarSinaisVitais: DefinicaoComando<EntradaSinaisVitais> = {
  nome: 'registarSinaisVitais',
  entrada: schema(z.object({ ...baseTerreno, episodioId: id100, vitais: vitaisSchema, valoresConfirmados: z.boolean().optional() })),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioDe(estado, entrada.episodioId);
    // A hora da medição é a do clique, mesmo que o registo só chegue mais tarde (fila offline).
    const vitais: SinaisVitais = {
      ...entrada.vitais,
      ...(ep.escalaSpo2 && { escalaSpo2: ep.escalaSpo2 }),
      medidoEm: d.toISOString(),
    };
    const aConfirmar = vitaisAConfirmar(vitais);
    if (aConfirmar.length > 0 && !entrada.valoresConfirmados) {
      throw new ErroComando('invalido', `Confirme a medição antes de gravar: ${aConfirmar.join('; ')}.`);
    }
    const cls = classificarSinaisVitais(vitais);
    const reavHora = horaHHMM(new Date(d.getTime() + 60 * 60_000));
    const ev = novoEvento(
      ctx,
      ep,
      entrada,
      d,
      'sinais_vitais',
      `Sinais vitais: PA ${vitais.pas}/${vitais.pad}, FC ${vitais.fc}, SpO2 ${vitais.spo2}%, Temp ${vitais.temp}°C (${cls.nivel})` +
        (aConfirmar.length > 0 ? ` · confirmado por quem mediu: ${aConfirmar.join('; ')}` : ''),
      { vitais, classificacao: cls.nivel, ...(aConfirmar.length > 0 && { valoresConfirmados: true }) },
    );
    // Feita sem rede e chegada depois de outra mais nova: fica no histórico, mas não substitui a leitura atual
    // nem mexe no estado (apagaria um alerta mais recente).
    const { medidoEm: atualMedidaEm } = ep.sinaisVitaisAtuais;
    if (atualMedidaEm !== undefined && d.getTime() < new Date(atualMedidaEm).getTime()) {
      return {
        estado: {
          ...estado,
          episodios: estado.episodios.map((e) =>
            e.id === ep.id ? { ...e, leiturasTardias: [...(e.leiturasTardias ?? []), vitais] } : e,
          ),
          eventosLog: [ev, ...estado.eventosLog],
        },
        mensagem: `Leitura das ${horaHHMM(d)} de ${ep.nome} guardada no histórico. Já havia uma mais recente, que se mantém como atual.`,
      };
    }
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) =>
          e.id === ep.id
            ? comSituacaoClinica({
                ...e,
                sinaisVitaisAtuais: vitais,
                reavaliacaoAte: cls.nivel === 'desvio_ligeiro' && e.estado !== 'alerta_su' ? reavHora : undefined,
              })
            : e,
        ),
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
    const ep = episodioDe(estado, entrada.episodioId);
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
    const ep = episodioDe(estado, entrada.episodioId);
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
      ctx,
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
    const ep = episodioDe(estado, entrada.episodioId);
    const ev = novoEvento(
      ctx,
      ep,
      entrada,
      d,
      'atraso_cascata',
      `Atraso em cascata (+${entrada.minutos} min) reportado no domicílio`,
      { minutos: entrada.minutos },
    );
    const dia = diaAnterior(d, ctx);
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) => {
          if (e.id !== ep.id) return e;
          if (dia) return comVisitaTardia(e, { data: dia, atrasoMin: entrada.minutos });
          return { ...e, atrasoAcumuladoMin: e.atrasoAcumuladoMin + entrada.minutos };
        }),
        eventosLog: [ev, ...estado.eventosLog],
      },
      ...(dia && { mensagem: mensagemTardia('Atraso', ep, dia) }),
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
      notaFinal: z.string().max(2000),
      acaoEquipamento: z.enum(['recolhido_viatura', 'recolha_posterior']).optional(),
    }),
  ),
  tipo: 'intencao',
  permitido,
  executar(estado, entrada, ctx) {
    const d = instante(entrada, ctx);
    const ep = episodioDe(estado, entrada.episodioId);
    const hora = horaHHMM(d);
    const { evento: ev, conflitos } = eventoComConflito(estado, ep, entrada, d, ctx, 'check_out', `Check-out concluído: ${entrada.notaFinal}`, {
      notaFinal: entrada.notaFinal,
      acaoEquipamento: entrada.acaoEquipamento,
    });
    const dia = diaAnterior(d, ctx);
    return {
      estado: {
        ...estado,
        episodios: estado.episodios.map((e) => {
          if (e.id !== ep.id) return e;
          // hora do clique (não a do envio), para não a perder num reenvio offline
          const comNota = { ...e, notasEvolucao: [criarNota(entrada.notaFinal, { ...ctx, agora: d }), ...e.notasEvolucao] };
          if (dia) return comVisitaTardia(comNota, { data: dia, concluida: true, checkOutAt: hora });
          return { ...comNota, visitaConcluidaHoje: true, checkOutAt: hora, loneWorkerOverdue: false };
        }),
        equipamentos:
          entrada.acaoEquipamento === 'recolhido_viatura'
            ? estado.equipamentos.map((eqp) =>
                eqp.episodioId === ep.id && eqp.estado === 'em_domicilio'
                  ? { ...eqp, estado: 'recolhido', ultimaAtualizacao: diaHora(d) }
                  : eqp,
              )
            : estado.equipamentos,
        conflitos,
        eventosLog: [ev, ...estado.eventosLog],
      },
      ...(dia && { mensagem: mensagemTardia('Saída', ep, dia) }),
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
    const ep = episodioDe(estado, entrada.episodioId);
    const { dados } = entrada;
    const incluiPresencial = dados.presencial !== undefined;
    const incluiTelefonica = dados.telefonica !== undefined;
    if (!incluiPresencial && !incluiTelefonica) {
      throw new ErroComando('invalido', 'Selecione pelo menos um Tipo de Avaliação (Presencial e/ou Telefónica).');
    }
    const { errosPorCampo } = validarDadosMonitorizacao(dados);
    const [primeiroErro] = Object.values(errosPorCampo);
    if (primeiroErro) throw new ErroComando('invalido', primeiroErro);
    const emTerreno = entrada.contextoOrigem === 'terreno';
    const sincronizado = !ctx.semRede;
    const dia = diaAnterior(d, ctx);
    const registo = {
      id: `mon-${novoId()}`,
      episodioId: ep.id,
      nomeDoente: ep.nome,
      registadoEm: diaHora(d),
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
    const visitaNaoProgramada = incluiPresencial && registo.presencial?.modalidade === 'nao_programada';
    // Uma visita de outro dia não fecha um pedido que pode ter sido aberto depois dela.
    const encerraNaoProgramada = visitaNaoProgramada && !dia;
    const nivelTel = registo.telefonica?.nivelPrevencao;

    const modalidades: string[] = [];
    if (incluiPresencial) {
      modalidades.push(
        registo.presencial?.modalidade === 'nao_programada' ? 'Presencial (Não prog.)' : 'Presencial (Prog.)',
      );
    }
    if (incluiTelefonica) modalidades.push(nivelTel ? `Telefónica (${nivelTel})` : 'Telefónica');

    const ev = novoEvento(
      ctx,
      ep,
      entrada,
      d,
      'monitorizacao_visita',
      `Monitorização HFF registada: ${modalidades.join(' + ')}`,
      {
        monitorizacaoId: registo.id,
        incluiPresencial,
        incluiTelefonica,
        nivelPrevencao: nivelTel ?? null,
      },
    );

    const base = pedido
      ? `Alerta ${pedido.nivelPrevencao} criado para ${ep.nome}: sugerida visita não programada com ${pedido.equipaSugeridaNome} (~${pedido.tempoDeslocacaoEstMin} min).`
      : !sincronizado
        ? `Monitorização de ${ep.nome} guardada neste dispositivo; será enviada quando houver rede.`
        : `Monitorização de visita registada para ${ep.nome} (${modalidades.join(' + ')}).`;
    const porResolver =
      visitaNaoProgramada &&
      !encerraNaoProgramada &&
      estado.pedidosNaoProgramados.some((p) => p.episodioId === ep.id && p.estado !== 'resolvida');
    const mensagem = !dia
      ? base
      : `${base} Ficou no dia ${diaMes(dia)}.` +
        (porResolver ? ' O pedido de visita não programada continua aberto: se foi esta a visita, marque-o como resolvido.' : '');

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
            : comPrioridade({
                ...(pedido ? comVisitaDeNovo(estado, e, `Pedido de visita ${pedido.nivelPrevencao} depois da decisão.`, ctx) : e),
                ultimoNivelPrevencao:
                  nivelTel === 'P1' || nivelTel === 'P2' || nivelTel === 'P3' || nivelTel === 'P4'
                    ? nivelTel
                    : e.ultimoNivelPrevencao,
                visitaNaoProgramadaPendente: pedido ? true : encerraNaoProgramada ? false : e.visitaNaoProgramadaPendente,
              }),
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
    const episodio = episodioDe(estado, pedido.episodioId);
    // A equipa sugerida pode ter ficado indisponível: a do doente, depois outra ativa com a competência.
    const ativas = estado.equipas.filter((q) => q.ativa);
    const equipa =
      ativas.find((q) => q.id === pedido.equipaSugeridaId) ??
      ativas.find((q) => q.id === episodio.equipaId) ??
      ativas.find((q) => q.competencias.includes(pedido.competenciaRequerida)) ??
      ativas[0];
    if (!equipa) throw new ErroComando('conflito', 'Não há nenhuma equipa disponível para esta visita.');
    const maxOrdem = estado.episodios
      .filter((e) => e.equipaId === equipa.id && e.id !== pedido.episodioId)
      .reduce((max, e) => Math.max(max, e.ordemNaRota), 0);
    return {
      estado: {
        ...estado,
        pedidosNaoProgramados: estado.pedidosNaoProgramados.map((p) =>
          p.id === pedidoId ? { ...p, estado: 'agendada_rota' } : p,
        ),
        episodios: estado.episodios.map((e) => {
          if (e.id !== pedido.episodioId) return e;
          const mudouEquipa = e.equipaId !== equipa.id;
          return comPrioridade({
            ...comVisitaDeNovo(estado, e, 'Visita não programada acrescentada à rota.', ctx),
            // A visita já feita hoje fica registada; esta é outra.
            ...(e.visitaConcluidaHoje && {
              numeroVisitaHoje: (e.numeroVisitaHoje ?? 1) + 1,
              checkInAt: undefined,
              checkInModo: undefined,
              checkOutAt: undefined,
              equipaSeguraEm: undefined,
              atrasoAcumuladoMin: 0,
            }),
            equipaId: equipa.id,
            ordemNaRota: mudouEquipa ? maxOrdem + 1 : e.ordemNaRota,
            visitaConcluidaHoje: false,
            visitaNaoProgramadaPendente: true,
            competenciaNecessaria: pedido.competenciaRequerida,
            notasEvolucao: [
              criarNota(
                `Visita não programada (${pedido.nivelPrevencao}) adicionada à rota de ${equipa.nome}.`,
                ctx,
              ),
              ...e.notasEvolucao,
            ],
          });
        }),
      },
      mensagem: `Visita não programada (${pedido.nivelPrevencao}) de ${pedido.nomeDoente} adicionada à rota de ${equipa.nome}.`,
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
    // Sem `episodioDe`: um pedido de um episódio já com alta (ex.: transferência para o hospital) tem de poder ser fechado.
    // Não muda o estado do episódio, por isso não o reabre nem apaga `data_alta`.
    if (!estado.episodios.some((e) => e.id === pedido.episodioId)) {
      throw new ErroComando('nao_encontrado', `Episódio ${pedido.episodioId.slice(0, 100)} não encontrado.`);
    }
    const outroPedidoAberto = estado.pedidosNaoProgramados.some(
      (p) => p.id !== pedidoId && p.episodioId === pedido.episodioId && p.estado !== 'resolvida',
    );
    return {
      estado: {
        ...estado,
        pedidosNaoProgramados: estado.pedidosNaoProgramados.map((p) =>
          p.id === pedidoId ? { ...p, estado: 'resolvida' } : p,
        ),
        episodios: estado.episodios.map((e) =>
          e.id === pedido.episodioId
            ? comPrioridade({ ...e, visitaNaoProgramadaPendente: outroPedidoAberto })
            : e,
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
          ? `${prefixo}: ${contar(totalSemConflito, 'registo enviado', 'registos enviados')} sem conflito e ${contar(totalConflitos, 'conflito clínico', 'conflitos clínicos')} para rever em Internados UHD (nada foi substituído).`
          : `${prefixo}: ${contar(totalEnviados, 'registo clínico enviado', 'registos clínicos enviados')} para o servidor.`,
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
