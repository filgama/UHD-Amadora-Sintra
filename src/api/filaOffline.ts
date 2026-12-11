import { ErroApi } from './cliente';

/** Chave da fila de comandos de terreno feitos sem rede (localStorage). */
export const CHAVE_FILA_OFFLINE = 'uhd_fila_offline_v1';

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

export interface ResultadoReenvio<R = unknown> {
  enviados: number;
  falhados: number;
  /** Pedidos recusados pelo servidor (4xx): já removidos da fila, para mostrar ao utilizador. */
  falhas: FalhaFila[];
  /** Porque parou antes do fim: rede, sessão expirada (401), erro do servidor (5xx) ou nada. */
  paragem: 'rede' | 'sessao' | 'servidor' | null;
  /** Resposta do último pedido confirmado. */
  ultimo?: R;
}

export interface ArmazenamentoFila {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
  removeItem(chave: string): void;
}

function lerFila(armazenamento: ArmazenamentoFila): PedidoFila[] {
  try {
    const bruto = armazenamento.getItem(CHAVE_FILA_OFFLINE);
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

  const guardar = (lista: PedidoFila[]): boolean => {
    try {
      if (lista.length === 0) armazenamento.removeItem(CHAVE_FILA_OFFLINE);
      else armazenamento.setItem(CHAVE_FILA_OFFLINE, JSON.stringify(lista));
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

    limpar(): void {
      guardar([]);
    },

    /** Há um reenvio em curso (ver `reenviarFila`). */
    get ocupada(): boolean {
      return emCurso;
    },

    /**
     * Reenvia por ordem (FIFO) os pedidos de `utilizadorId`; os de outros utilizadores ficam intocados.
     * Confirmado → sai da fila. 4xx (exceto 401) → sai da fila e vai em `falhas`. Erro de rede, 401 e 5xx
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
        for (const pedido of lerFila(armazenamento).filter((p) => p.utilizadorId === utilizadorId)) {
          const remover = () =>
            guardar(lerFila(armazenamento).filter((p) => p.idComando !== pedido.idComando));
          try {
            resultado.ultimo = await executar(pedido);
            remover();
            resultado.enviados += 1;
          } catch (e) {
            if (!(e instanceof ErroApi) || e.codigo === 'rede') {
              resultado.paragem = 'rede';
              break;
            }
            if (e.estado === 401) {
              resultado.paragem = 'sessao';
              break;
            }
            if (e.estado >= 500 || e.codigo === 'erro_http') {
              resultado.paragem = 'servidor';
              break;
            }
            remover();
            resultado.falhados += 1;
            resultado.falhas.push({ pedido, estado: e.estado, codigo: e.codigo, mensagem: e.mensagem });
          }
        }
      } finally {
        emCurso = false;
      }
      return resultado;
    },
  };
}

export type FilaOffline = ReturnType<typeof criarFilaOffline>;
