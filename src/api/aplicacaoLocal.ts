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
  return def.executar(estado, def.entrada.parse(pedido.entrada), { agora: new Date(), perfil, modoDemo: false }).estado;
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
  registarCheckIn: 'Chegada à visita',
  registarSinaisVitais: 'Sinais vitais',
  registarAdministracao: 'Administração de medicação',
  registarColheitaSangue: 'Colheita de sangue',
  registarAtrasoCascata: 'Atraso na rota',
  registarCheckOut: 'Conclusão da visita',
  registarMonitorizacaoVisita: 'Monitorização da visita',
};

export interface DescricaoRecusado {
  idComando: string;
  acao: string;
  doente: string;
  registadoEm: string;
  motivo: string;
  /** O que o utilizador escreveu ou mediu, para o poder registar de novo. */
  texto?: string;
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
    nota?: unknown;
    tipoAnalise?: unknown;
    vitais?: Record<string, unknown>;
  };
  const v = entrada.vitais;
  const texto = v
    ? `PA ${v.pas}/${v.pad} · FC ${v.fc} · SpO2 ${v.spo2}% · ${v.temp} °C`
    : entrada.notaFinal ?? entrada.dados?.observacoes ?? entrada.nota ?? entrada.tipoAnalise;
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
    ...(typeof texto === 'string' && texto.trim() !== '' && texto !== NOTA_CHECKOUT_DEFEITO && { texto }),
  };
}
