import { ErroComando, type DefinicaoComando, type EstadoDominio } from '../../shared/estado';
import type { PerfilUtilizador } from '../types/uhd';
import { COMANDOS } from '../dominio/comandos';
import { NOTA_CHECKOUT_DEFEITO } from '../dominio/notas';
import type { PedidoFila } from './filaOffline';

type MapaComandos = Record<string, DefinicaoComando<any>>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Aplica um pedido da fila ao estado com a mesma `DefinicaoComando` do servidor (lança `ErroComando` se inválido). */
export function aplicarPedidoLocal(
  estado: EstadoDominio,
  pedido: PedidoFila,
  perfil: PerfilUtilizador,
  comandos: MapaComandos = COMANDOS,
): EstadoDominio {
  const def = comandos[pedido.nome];
  if (!def) throw new ErroComando('invalido', `Comando desconhecido: ${pedido.nome}`);
  return def.executar(estado, def.entrada.parse(pedido.entrada), { agora: new Date(), perfil, modoDemo: false, semRede: true }).estado;
}

/**
 * Estado do servidor + os pedidos ainda na fila, para o ecrã não perder ações feitas sem rede quando chega um
 * estado novo. Um pedido que já não se aplica é ignorado (será recusado no reenvio e comunicado).
 */
export function reaplicarFila(
  estado: EstadoDominio,
  pedidos: PedidoFila[],
  perfil: PerfilUtilizador,
  comandos: MapaComandos = COMANDOS,
): EstadoDominio {
  let atual = estado;
  for (const pedido of pedidos) {
    try {
      atual = aplicarPedidoLocal(atual, pedido, perfil, comandos);
    } catch {
      // ignorado
    }
  }
  return atual;
}

const ROTULOS_COMANDO: Record<string, string> = {
  registarCheckIn: 'Check-in na visita',
  registarSinaisVitais: 'Sinais vitais',
  registarAdministracao: 'Administração de medicação',
  registarColheitaSangue: 'Colheita de sangue',
  registarAtrasoCascata: 'Atraso na rota',
  registarCheckOut: 'Check-out da visita',
  registarMonitorizacaoVisita: 'Monitorização da visita',
};

export interface DescricaoRecusado {
  idComando: string;
  acao: string;
  doente: string;
  registadoEm: string;
  motivo: string;
  /** Texto livre que o utilizador escreveu, para o poder copiar. */
  texto?: string;
}

/** O que foi medido ou registado, para se poder voltar a escrever depois de uma recusa. */
function valoresMedidos(entrada: unknown): string[] {
  const e = (entrada ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const p = e.dados?.presencial;
  const t = e.dados?.telefonica;
  return [
    e.vitais &&
      `PA ${e.vitais.pas}/${e.vitais.pad} mmHg · FC ${e.vitais.fc} bpm · SpO2 ${e.vitais.spo2}% · Temp ${e.vitais.temp} °C`,
    e.nota,
    e.tipoAnalise && `Análise: ${e.tipoAnalise}`,
    e.minutos && `Atraso de ${e.minutos} min`,
    p && `Visita: chegada ${p.chegadaData} ${p.chegadaHora}, saída ${p.saidaData} ${p.saidaHora}`,
    t && `Chamada: ${t.dataAvaliacao} ${t.horaAvaliacao}${t.nivelPrevencao ? ` · ${t.nivelPrevencao}` : ''}`,
  ].filter((x): x is string => typeof x === 'string');
}

/** Texto legível de um pedido recusado: ação em português, doente/processo, hora (Lisboa) e motivo do servidor. */
export function descreverRecusado(
  pedido: PedidoFila & { estado: number; codigo: string; mensagem?: string },
  episodios: { id: string; nome: string; processo: string }[],
): DescricaoRecusado {
  const entrada = (pedido.entrada ?? {}) as {
    episodioId?: unknown;
    registadoEm?: unknown;
    notaFinal?: unknown;
    dados?: { observacoes?: unknown };
  };
  const texto = [entrada.notaFinal ?? entrada.dados?.observacoes, ...valoresMedidos(pedido.entrada)]
    .filter((t) => typeof t === 'string' && t.trim() !== '' && t !== NOTA_CHECKOUT_DEFEITO)
    .join('\n');
  const ep = episodios.find((e) => e.id === entrada.episodioId);
  const quando = new Date(typeof entrada.registadoEm === 'string' ? entrada.registadoEm : pedido.criadoEm);
  return {
    idComando: pedido.idComando,
    acao: ROTULOS_COMANDO[pedido.nome] ?? pedido.nome,
    doente: ep ? `${ep.nome} (processo ${ep.processo})` : 'Episódio não identificado',
    registadoEm: Number.isNaN(quando.getTime())
      ? '—'
      : quando.toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' }),
    motivo: pedido.mensagem ?? pedido.codigo,
    ...(texto !== '' && { texto }),
  };
}
