import { ErroApi } from './cliente';

/** Chave da fila de comandos de terreno feitos sem rede (localStorage). */
export const CHAVE_FILA_OFFLINE = 'uhd_fila_offline_v1';
/** Pedidos recusados pelo servidor no reenvio, por dispensar. */
export const CHAVE_RECUSADOS_OFFLINE = 'uhd_fila_offline_recusados_v1';

export interface PedidoFila {
  /** Gerado uma vez na ação do utilizador e mantido em todos os reenvios (o servidor é idempotente por ele). */
  idComando: string;
  nome: string;
  entrada: unknown;
  criadoEm: string;
  /** Utilizador que fez a ação: a fila nunca é reenviada por outro utilizador. */
  utilizadorId: string;
}

export interface FalhaFila {
  pedido: PedidoFila;
  estado: number;
  codigo: string;
  mensagem?: string;
}

/** Pedido recusado pelo servidor (4xx), guardado até o utilizador tomar conhecimento. */
export interface PedidoRecusado extends PedidoFila {
  estado: number;
  codigo: string;
  mensagem?: string;
  recusadoEm: string;
}

export interface ResultadoReenvio<R = unknown> {
  enviados: number;
  falhados: number;
  /** Pedidos recusados pelo servidor (4xx): já removidos da fila, para mostrar ao utilizador. */
  falhas: FalhaFila[];
  /** Porque parou antes do fim: rede, sessão expirada (401) ou bloqueada (423), erro do servidor (5xx), falha a escrever na storage ou nada. */
  paragem: 'rede' | 'sessao' | 'bloqueio' | 'servidor' | 'armazenamento' | null;
  /** Resposta do último pedido confirmado. */
  ultimo?: R;
}

export interface ArmazenamentoFila {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
  removeItem(chave: string): void;
}

function lerFila(armazenamento: ArmazenamentoFila, chave = CHAVE_FILA_OFFLINE): PedidoFila[] {
  try {
    const bruto = armazenamento.getItem(chave);
    if (!bruto) return [];
    const lista: unknown = JSON.parse(bruto);
    if (!Array.isArray(lista)) return [];
    return lista.filter(
      (p): p is PedidoFila =>
        !!p && typeof p.idComando === 'string' && typeof p.nome === 'string' && typeof p.utilizadorId === 'string',
    );
  } catch {
    return [];
  }
}

export function criarFilaOffline(armazenamento: ArmazenamentoFila) {
  let emCurso = false;

  const guardar = (lista: unknown[], chave = CHAVE_FILA_OFFLINE): boolean => {
    try {
      if (lista.length === 0) armazenamento.removeItem(chave);
      else armazenamento.setItem(chave, JSON.stringify(lista));
      return true;
    } catch {
      return false;
    }
  };

  return {
    itens: (utilizadorId?: string): PedidoFila[] =>
      lerFila(armazenamento).filter((p) => utilizadorId === undefined || p.utilizadorId === utilizadorId),

    tamanho: (utilizadorId?: string): number =>
      lerFila(armazenamento).filter((p) => utilizadorId === undefined || p.utilizadorId === utilizadorId).length,

    /** `false` se não foi possível guardar (storage cheia/indisponível): o chamador não deve dar a ação por guardada. */
    enfileirar(pedido: PedidoFila): boolean {
      return guardar([...lerFila(armazenamento), pedido]);
    },

    /** Esvazia a fila e os recusados (limpeza RGPD). */
    limpar(): void {
      guardar([]);
      guardar([], CHAVE_RECUSADOS_OFFLINE);
    },

    recusados: (utilizadorId?: string): PedidoRecusado[] =>
      (lerFila(armazenamento, CHAVE_RECUSADOS_OFFLINE) as PedidoRecusado[]).filter(
        (p) => utilizadorId === undefined || p.utilizadorId === utilizadorId,
      ),

    /** O utilizador tomou conhecimento: remove o pedido recusado. */
    dispensarRecusado(idComando: string): void {
      guardar(
        lerFila(armazenamento, CHAVE_RECUSADOS_OFFLINE).filter((p) => p.idComando !== idComando),
        CHAVE_RECUSADOS_OFFLINE,
      );
    },

    /** Há um reenvio em curso (ver `reenviarFila`). */
    get ocupada(): boolean {
      return emCurso;
    },

    /**
     * Reenvia por ordem (FIFO) os pedidos de `utilizadorId`; os de outros utilizadores ficam intocados.
     * Confirmado → sai da fila. 4xx (exceto 401 e 423) → sai da fila e vai em `falhas`. Erro de rede, 401,
     * 408, 425, 429, 423 (ecrã bloqueado) e 5xx
     * param o reenvio e mantêm o pedido (e os seguintes). Uma chamada com outra em curso não faz nada.
     */
    async reenviarFila<R>(
      executar: (pedido: PedidoFila) => Promise<R>,
      utilizadorId: string,
    ): Promise<ResultadoReenvio<R>> {
      const resultado: ResultadoReenvio<R> = { enviados: 0, falhados: 0, falhas: [], paragem: null };
      if (emCurso) return resultado;
      emCurso = true;
      try {
        // Repete enquanto houver pedidos (entraram durante o reenvio) e a última volta tiver progredido sem parar.
        const tentados = new Set<string>();
        let progresso = true;
        while (progresso && resultado.paragem === null) {
          const antes = resultado.enviados + resultado.falhados;
          const lote = lerFila(armazenamento).filter((p) => p.utilizadorId === utilizadorId && !tentados.has(p.idComando));
          if (lote.length === 0) break;
          await enviarLote(lote, tentados);
          progresso = resultado.enviados + resultado.falhados > antes;
        }
      } finally {
        emCurso = false;
      }
      return resultado;

      async function enviarLote(lote: PedidoFila[], tentados: Set<string>) {
        for (const pedido of lote) {
          tentados.add(pedido.idComando);
          const remover = () =>
            guardar(lerFila(armazenamento).filter((p) => p.idComando !== pedido.idComando));
          try {
            resultado.ultimo = await executar(pedido);
            resultado.enviados += 1;
            if (!remover()) {
              resultado.paragem = 'armazenamento';
              break;
            }
          } catch (e) {
            if (!(e instanceof ErroApi) || e.codigo === 'rede') {
              resultado.paragem = 'rede';
              break;
            }
            if (e.estado === 401) {
              resultado.paragem = 'sessao';
              break;
            }
            if (e.estado === 423) {
              resultado.paragem = 'bloqueio';
              break;
            }
            // 408, 425 e 429 resolvem-se repetindo: o registo continua na fila.
            if (e.estado >= 500 || [408, 425, 429].includes(e.estado) || e.codigo === 'erro_http') {
              resultado.paragem = 'servidor';
              break;
            }
            const gravado = guardar(
              [
                ...lerFila(armazenamento, CHAVE_RECUSADOS_OFFLINE).filter((p) => p.idComando !== pedido.idComando),
                { ...pedido, estado: e.estado, codigo: e.codigo, mensagem: e.mensagem, recusadoEm: new Date().toISOString() },
              ],
              CHAVE_RECUSADOS_OFFLINE,
            );
            // Sem registo dos recusados o pedido não sai da fila (não se perde um registo clínico).
            if (!gravado || !remover()) {
              resultado.paragem = 'armazenamento';
              break;
            }
            resultado.falhados += 1;
            resultado.falhas.push({ pedido, estado: e.estado, codigo: e.codigo, mensagem: e.mensagem });
          }
        }
      }
    },
  };
}

export type FilaOffline = ReturnType<typeof criarFilaOffline>;
