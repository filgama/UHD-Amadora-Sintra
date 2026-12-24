import type { PedidoFila, PedidoRecusado } from './filaOffline';
import type { RegistoEmergencia } from '../dominio/emergencia';

/**
 * O que fica guardado neste dispositivo até o servidor confirmar: fila sem rede, registos recusados, registos de
 * emergência e o que está a meio de ser escrito. Vai cifrado para a base de dados do browser, com uma chave que o
 * código não consegue ler. Quem tiver o telemóvel desbloqueado e a sessão aberta continua a ter acesso: isto reduz
 * o risco, não o elimina.
 */
export interface ConteudoCofre {
  fila: PedidoFila[];
  recusados: PedidoRecusado[];
  emergencias: RegistoEmergencia[];
  rascunhos: { id: string; guardadoEm: string; valor: unknown }[];
}
export type Gaveta = keyof ConteudoCofre;

/** Sem `valor`, apaga. */
export interface Operacao {
  gaveta: Gaveta;
  id: string;
  valor?: unknown;
}

export interface Cofre {
  /** Falso quando fica no `localStorage`, sem cifra (página sem HTTPS ou browser sem base de dados). */
  cifrado: boolean;
  /** `ilegiveis`: registos que não se conseguiram abrir. Nunca se apagam sozinhos. */
  carregar(): Promise<ConteudoCofre & { ilegiveis: number }>;
  /** Grava tudo ou nada; rejeita se não conseguiu. */
  gravar(operacoes: Operacao[]): Promise<void>;
}

const vazio = (): ConteudoCofre => ({ fila: [], recusados: [], emergencias: [], rascunhos: [] });
export const idDe = (x: { id?: string; idComando?: string }): string => x.id ?? x.idComando ?? '';

// ------------------------------------------------------------------ localStorage (reserva e versão anterior)

export interface ArmazenamentoSimples {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
  removeItem(chave: string): void;
}

const CHAVES: Partial<Record<Gaveta, string>> = {
  fila: 'uhd_fila_offline_v1',
  recusados: 'uhd_fila_offline_recusados_v1',
  emergencias: 'uhd_emergencias_v1',
  // Os rascunhos não entram aqui: sem cifra, o que está a meio de ser escrito não fica no dispositivo.
};

function lerLista(armazenamento: ArmazenamentoSimples, chave: string): { idComando?: string; id?: string }[] {
  try {
    const lista: unknown = JSON.parse(armazenamento.getItem(chave) ?? '[]');
    return Array.isArray(lista) ? lista.filter((p) => p && typeof p === 'object' && typeof idDe(p) === 'string' && idDe(p) !== '') : [];
  } catch {
    return [];
  }
}

export function cofreSimples(armazenamento: ArmazenamentoSimples): Cofre {
  return {
    cifrado: false,
    carregar: async () => {
      const conteudo = vazio();
      for (const [gaveta, chave] of Object.entries(CHAVES)) conteudo[gaveta as Gaveta] = lerLista(armazenamento, chave) as never;
      return { ...conteudo, ilegiveis: 0 };
    },
    gravar: async (operacoes) => {
      const antes = new Map(Object.values(CHAVES).map((c) => [c, armazenamento.getItem(c)]));
      const repor = (chave: string, valor: string | null) =>
        valor === null ? armazenamento.removeItem(chave) : armazenamento.setItem(chave, valor);
      try {
        for (const op of operacoes) {
          const chave = CHAVES[op.gaveta];
          if (!chave) continue;
          const resto = lerLista(armazenamento, chave).filter((x) => idDe(x) !== op.id);
          const lista = op.valor === undefined ? resto : [...resto, op.valor];
          repor(chave, lista.length === 0 ? null : JSON.stringify(lista));
        }
      } catch (e) {
        antes.forEach((valor, chave) => repor(chave, valor));
        throw e;
      }
    },
  };
}

// ------------------------------------------------------------------ base de dados do browser, cifrada

const NOME_BD = 'uhd_dispositivo';
const LOJA = 'registos';
const LOJA_CHAVES = 'chaves';

interface Linha {
  id: string;
  gaveta: Gaveta;
  ordem: number;
  iv: Uint8Array<ArrayBuffer>;
  dados: ArrayBuffer;
}

const promessa = <T>(p: IDBRequest<T>): Promise<T> =>
  new Promise((ok, falha) => {
    p.onsuccess = () => ok(p.result);
    p.onerror = () => falha(p.error);
  });
const fim = (t: IDBTransaction): Promise<void> =>
  new Promise((ok, falha) => {
    t.oncomplete = () => ok();
    t.onerror = () => falha(t.error);
    t.onabort = () => falha(t.error ?? new Error('gravação interrompida'));
  });

async function chaveDe(bd: IDBDatabase, subtle: SubtleCrypto): Promise<CryptoKey> {
  const existente = await promessa(bd.transaction(LOJA_CHAVES).objectStore(LOJA_CHAVES).get('fila'));
  if (existente) return existente as CryptoKey;
  const nova = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  // Outro separador pode ter criado a sua entretanto: vale a que lá estiver.
  const t = bd.transaction(LOJA_CHAVES, 'readwrite');
  const loja = t.objectStore(LOJA_CHAVES);
  const chave = ((await promessa(loja.get('fila'))) as CryptoKey | undefined) ?? nova;
  if (chave === nova) loja.put(nova, 'fila');
  await fim(t);
  return chave;
}

export async function cofreCifrado(idb: IDBFactory, cripto: Crypto): Promise<Cofre> {
  const pedido = idb.open(NOME_BD, 1);
  pedido.onupgradeneeded = () => {
    pedido.result.createObjectStore(LOJA, { keyPath: 'id' });
    pedido.result.createObjectStore(LOJA_CHAVES);
  };
  const bd = await promessa(pedido);
  bd.onversionchange = () => bd.close();
  const chave = await chaveDe(bd, cripto.subtle);
  let ultimaOrdem = 0;
  return {
    cifrado: true,
    carregar: async () => {
      const linhas = (await promessa(bd.transaction(LOJA).objectStore(LOJA).getAll())) as Linha[];
      const conteudo = vazio();
      let ilegiveis = 0;
      for (const l of linhas.sort((a, b) => a.ordem - b.ordem)) {
        try {
          const claro = await cripto.subtle.decrypt({ name: 'AES-GCM', iv: l.iv }, chave, l.dados);
          conteudo[l.gaveta].push(JSON.parse(new TextDecoder().decode(claro)) as never);
        } catch {
          ilegiveis += 1;
        }
      }
      return { ...conteudo, ilegiveis };
    },
    gravar: async (operacoes) => {
      // Cifra-se antes: uma transação não espera por trabalho feito fora dela.
      const prontas = await Promise.all(
        operacoes.map(async ({ gaveta, id, valor }) => {
          const linhaId = `${gaveta}:${id}`;
          if (valor === undefined) return { linhaId };
          const iv = cripto.getRandomValues(new Uint8Array(12));
          const dados = await cripto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, new TextEncoder().encode(JSON.stringify(valor)));
          return { linhaId, linha: { id: linhaId, gaveta, iv, dados } };
        }),
      );
      const t = bd.transaction(LOJA, 'readwrite', { durability: 'strict' });
      const loja = t.objectStore(LOJA);
      for (const { linhaId, linha } of prontas) {
        if (!linha) loja.delete(linhaId);
        else {
          ultimaOrdem = Math.max(ultimaOrdem + 1, Date.now() * 1000);
          loja.put({ ...linha, ordem: ultimaOrdem } satisfies Linha);
        }
      }
      await fim(t);
    },
  };
}

/**
 * Passa para o cofre o que a versão anterior deixou no `localStorage`. Só apaga de lá depois de estar gravado; se
 * falhar a meio, repete-se no próximo arranque sem duplicar (o `id` é o mesmo).
 */
export async function migrar(armazenamento: ArmazenamentoSimples, cofre: Cofre): Promise<void> {
  const antigo = await cofreSimples(armazenamento).carregar();
  const operacoes = (Object.keys(CHAVES) as Gaveta[]).flatMap((gaveta) =>
    antigo[gaveta].map((x) => ({ gaveta, id: idDe(x), valor: x })),
  );
  if (operacoes.length === 0) return;
  await cofre.gravar(operacoes);
  Object.values(CHAVES).forEach((c) => armazenamento.removeItem(c));
}
