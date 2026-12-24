import { useEffect, useRef } from 'react';
import { horaLisboa } from '../../shared/datas';
import { filaOffline } from '../api/dispositivo';

/** Rascunhos de uma pessoa: apagam-se quando ela termina a sessão. */
export const prefixoRascunhos = (perfilId: string) => `${perfilId}:`;

export function lerRascunhoGuardado<T>(id: string): { valor: T; aviso: string } | undefined {
  const r = filaOffline.rascunho<T>(id);
  return (
    r && {
      valor: r.valor,
      aviso: `Recuperado o que ficou por gravar às ${horaLisboa(new Date(r.guardadoEm))}. Confirme os valores antes de gravar.`,
    }
  );
}

/** Guarda (cifrado) o que está a ser escrito, para não se perder se a aplicação fechar. `valor` vazio apaga. */
export function useRascunhoGuardado(id: string, valor: unknown | undefined): void {
  const texto = valor === undefined ? undefined : JSON.stringify(valor);
  const primeiro = useRef(true);
  useEffect(() => {
    if (primeiro.current) {
      primeiro.current = false;
      return;
    }
    const t = window.setTimeout(() => void filaOffline.guardarRascunho(id, texto && JSON.parse(texto)), 400);
    return () => window.clearTimeout(t);
  }, [id, texto]);
}

export const apagarRascunho = (id: string): void => void filaOffline.guardarRascunho(id, undefined);
