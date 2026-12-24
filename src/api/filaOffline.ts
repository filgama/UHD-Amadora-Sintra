import type { RegistoEmergencia } from '../dominio/emergencia';
import { ErroApi } from './cliente';
import { idDe, type Cofre, type ConteudoCofre, type Gaveta, type Operacao } from './cofre';

const VALIDADE_RASCUNHO_MS = 24 * 3600_000;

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

/**
 * Fila de comandos por enviar. As leituras são imediatas (cópia em memória); cada escrita só conta depois de
 * gravada no cofre do dispositivo.
 */
export function criarFilaOffline(cofre: Cofre) {
  let emCurso = false;
  let memoria: ConteudoCofre = { fila: [], recusados: [], emergencias: [], rascunhos: [] };
  let ilegiveis = 0;
  const ouvintes = new Set<() => void>();

  /** Leituras e escritas uma de cada vez: uma leitura antiga nunca apaga da memória o que se acabou de gravar. */
  let serie: Promise<unknown> = Promise.resolve();
  const emSerie = <T>(f: () => Promise<T>): Promise<T> => {
    const p = serie.then(f);
    serie = p.catch(() => undefined);
    return p;
  };

  const recarregar = () => emSerie(async () => {
    const { ilegiveis: n, ...conteudo } = await cofre.carregar();
    memoria = conteudo;
    ilegiveis = n;
    ouvintes.forEach((f) => f());
  });

  /** `false` se não ficou gravado: a memória também não muda. */
  const gravar = (operacoes: Operacao[]): Promise<boolean> => emSerie(async () => {
    if (operacoes.length === 0) return true;
    try {
      await cofre.gravar(operacoes);
    } catch {
      return false;
    }
    const nova = { ...memoria };
    for (const { gaveta, id, valor } of operacoes) {
      const resto = (nova[gaveta] as { id?: string; idComando?: string }[]).filter((x) => idDe(x) !== id);
      nova[gaveta] = (valor === undefined ? resto : [...resto, valor]) as never;
    }
    memoria = nova;
    ouvintes.forEach((f) => f());
    return true;
  });

  const doUtilizador = <T extends PedidoFila>(lista: T[], utilizadorId?: string): T[] =>
    lista.filter((p) => utilizadorId === undefined || p.utilizadorId === utilizadorId);

  return {
    recarregar,
    cifrado: cofre.cifrado,
    /** Registos guardados que não se conseguiram abrir. */
    get ilegiveis(): number {
      return ilegiveis;
    },
    aoMudar(ouvinte: () => void): () => void {
      ouvintes.add(ouvinte);
      return () => void ouvintes.delete(ouvinte);
    },

    itens: (utilizadorId?: string): PedidoFila[] => doUtilizador(memoria.fila, utilizadorId),
    tamanho: (utilizadorId?: string): number => doUtilizador(memoria.fila, utilizadorId).length,

    /** `false` se não foi possível guardar (sem espaço/indisponível): o chamador não deve dar a ação por guardada. */
    enfileirar: (pedido: PedidoFila): Promise<boolean> =>
      gravar([{ gaveta: 'fila', id: pedido.idComando, valor: pedido }]),

    /** Esvazia tudo o que está no dispositivo (limpeza RGPD). `false` se não conseguiu. */
    limpar: (): Promise<boolean> =>
      gravar(
        (Object.keys(memoria) as Gaveta[]).flatMap((gaveta) =>
          (memoria[gaveta] as { id?: string; idComando?: string }[]).map((x) => ({ gaveta, id: idDe(x) })),
        ),
      ),

    recusados: (utilizadorId?: string): PedidoRecusado[] => doUtilizador(memoria.recusados, utilizadorId),

    /** O utilizador tomou conhecimento: remove o pedido recusado. */
    dispensarRecusado: (idComando: string): Promise<boolean> => gravar([{ gaveta: 'recusados', id: idComando }]),

    emergencias: (): RegistoEmergencia[] => memoria.emergencias,
    guardarEmergencia: (r: RegistoEmergencia): Promise<boolean> =>
      gravar([{ gaveta: 'emergencias', id: r.id, valor: r }]),
    apagarEmergencia: (id: string): Promise<boolean> => gravar([{ gaveta: 'emergencias', id }]),

    /** O que está a meio de ser escrito. Só com cifra; passadas 24 h já não se mostra. */
    rascunho<T>(id: string): { valor: T; guardadoEm: string } | undefined {
      const r = memoria.rascunhos.find((x) => x.id === id);
      return r && Date.now() - Date.parse(r.guardadoEm) < VALIDADE_RASCUNHO_MS ? { valor: r.valor as T, guardadoEm: r.guardadoEm } : undefined;
    },
    guardarRascunho: async (id: string, valor: unknown | undefined): Promise<void> => {
      if (!cofre.cifrado) return;
      if (valor === undefined && !memoria.rascunhos.some((x) => x.id === id)) return;
      await gravar([
        { gaveta: 'rascunhos', id, valor: valor === undefined ? undefined : { id, guardadoEm: new Date().toISOString(), valor } },
      ]);
    },
    /** Apaga os rascunhos fora de prazo e, com `prefixo`, os dessa pessoa. */
    limparRascunhos: (prefixo?: string): Promise<boolean> =>
      gravar(
        memoria.rascunhos
          .filter((x) => (prefixo && x.id.startsWith(prefixo)) || Date.now() - Date.parse(x.guardadoEm) >= VALIDADE_RASCUNHO_MS)
          .map((x) => ({ gaveta: 'rascunhos' as const, id: x.id })),
      ),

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
        // Outro separador pode ter mexido na fila; se não se conseguir ler, vale o que está em memória.
        await recarregar().catch(() => undefined);
        // Repete enquanto houver pedidos (entraram durante o reenvio) e a última volta tiver progredido sem parar.
        const tentados = new Set<string>();
        let progresso = true;
        while (progresso && resultado.paragem === null) {
          const antes = resultado.enviados + resultado.falhados;
          const lote = memoria.fila.filter((p) => p.utilizadorId === utilizadorId && !tentados.has(p.idComando));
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
          try {
            resultado.ultimo = await executar(pedido);
            resultado.enviados += 1;
            if (!(await gravar([{ gaveta: 'fila', id: pedido.idComando }]))) {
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
            // Sai da fila e entra nos recusados na mesma gravação: um registo clínico nunca fica fora das duas listas.
            const recusado: PedidoRecusado = {
              ...pedido,
              estado: e.estado,
              codigo: e.codigo,
              mensagem: e.mensagem,
              recusadoEm: new Date().toISOString(),
            };
            const gravado = await gravar([
              { gaveta: 'recusados', id: pedido.idComando, valor: recusado },
              { gaveta: 'fila', id: pedido.idComando },
            ]);
            if (!gravado) {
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
