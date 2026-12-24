import { cofreCifrado, cofreSimples, migrar, type Cofre } from './cofre';
import { criarFilaOffline, type FilaOffline } from './filaOffline';

const CANAL = 'uhd_dispositivo';

/** Fila e rascunhos deste dispositivo. Fica pronta em `iniciarDispositivo`, antes de a aplicação aparecer. */
export let filaOffline: FilaOffline = criarFilaOffline(cofreSimples({ getItem: () => null, setItem: () => { throw new Error('sem armazenamento'); }, removeItem: () => undefined }));

/** Avisa os outros separadores depois de gravar, para não mostrarem uma fila antiga. */
function comAviso(cofre: Cofre, canal: BroadcastChannel | null): Cofre {
  return {
    ...cofre,
    gravar: async (ops) => {
      await cofre.gravar(ops);
      if (ops.some((o) => o.gaveta !== 'rascunhos')) canal?.postMessage('mudou');
    },
  };
}

/** Há registos cifrados neste dispositivo que agora não se conseguiram abrir. Continuam guardados. */
export let cofreIndisponivel = false;

export async function iniciarDispositivo(): Promise<void> {
  let cofre: Cofre;
  try {
    if (!window.crypto?.subtle || !window.indexedDB) throw new Error('sem cifra');
    cofre = await comPrazo(cofreCifrado(window.indexedDB, window.crypto), 5000);
    await migrar(window.localStorage, cofre);
    // Pede ao sistema para não apagar o que está por enviar. Pode recusar; no iPhone só com a app instalada.
    void navigator.storage?.persist?.().catch(() => false);
  } catch {
    cofreIndisponivel = Boolean(window.crypto?.subtle && window.indexedDB);
    // Sem HTTPS ou sem base de dados: a fila fica como antes, no localStorage (regra 7).
    try {
      cofre = cofreSimples(window.localStorage);
    } catch {
      return;
    }
  }
  const canal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CANAL);
  const fila = criarFilaOffline(comAviso(cofre, canal));
  await fila.recarregar();
  void fila.limparRascunhos();
  if (canal) canal.onmessage = () => void fila.recarregar().catch(() => undefined);
  filaOffline = fila;
}

function comPrazo<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, falha) => setTimeout(() => falha(new Error('demorou')), ms))]);
}

// ------------------------------------------------------------------ telefone da Coordenação

const CHAVE_TELEFONE = 'uhd_telefone_coordenacao';

/** Não é um dado de doente: guarda-se para haver a quem ligar quando a aplicação abre sem rede. */
export function guardarTelefoneCoordenacao(telefone: string): void {
  try {
    window.localStorage.setItem(CHAVE_TELEFONE, telefone);
  } catch {
    // Sem armazenamento, só se vê com rede.
  }
}
export function telefoneCoordenacao(): string {
  try {
    return window.localStorage.getItem(CHAVE_TELEFONE) ?? '';
  } catch {
    return '';
  }
}
