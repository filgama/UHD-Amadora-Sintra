import type { EstadoDominio } from '../../shared/estado';
import type { Db } from '../db/cliente';
import { carregarEstado } from './repositorio';

export interface LeituraEstado {
  estado: EstadoDominio;
  /** O mesmo estado em JSON: escreve-se uma vez para todos os que o pediram. */
  json: string;
}

/**
 * Junta pedidos iguais: no máximo um `ler` a decorrer e outro à espera. Quem chega durante uma leitura recebe a
 * SEGUINTE, nunca a que já começou, para ver tudo o que estava gravado quando pediu. Não guarda nada entre pedidos.
 */
export function partilharLeitura<T>(ler: () => Promise<T>): () => Promise<T> {
  let emCurso: Promise<T> | null = null;
  let seguinte: Promise<T> | null = null;
  const iniciar = (): Promise<T> => {
    const esta = ler().finally(() => {
      if (emCurso === esta) emCurso = null;
    });
    emCurso = esta;
    return esta;
  };
  return () => {
    if (!emCurso) return iniciar();
    seguinte ??= emCurso
      .catch(() => undefined)
      .then(() => {
        seguinte = null;
        return iniciar();
      });
    return seguinte;
  };
}

export type LerEstado = () => Promise<LeituraEstado>;

/** Estado atual, lido de um só momento da base (REPEATABLE READ): nunca apanha uma gravação a meio. */
export function criarLeitorEstado(db: Db, agora: () => Date): LerEstado {
  return partilharLeitura(async () => {
    const estado = await db.transaction((tx) => carregarEstado(tx, agora()), {
      isolationLevel: 'repeatable read',
      accessMode: 'read only',
    });
    return { estado, json: JSON.stringify(estado) };
  });
}

/** Um de cada vez, pela ordem de chegada. */
export function criarFila(): <T>(fazer: () => Promise<T>) => Promise<T> {
  let ultimo: Promise<unknown> = Promise.resolve();
  return (fazer) => {
    const este = ultimo.then(fazer);
    ultimo = este.catch(() => undefined);
    return este;
  };
}
