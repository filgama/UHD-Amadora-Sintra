import type { ModoBloqueio } from '../types/uhd';
import { validarPinTerreno } from '../engine/sessionTimeout';
import { ErroApi, pedido } from './cliente';

/**
 * Bloqueio de ecrã. Quem manda é o servidor; a marca no dispositivo serve para o ecrã continuar bloqueado ao
 * recarregar quando o bloqueio foi feito sem rede e o servidor não chegou a saber.
 */
export const CHAVE_BLOQUEIO = 'uhd_bloqueio_v1';

type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Bloqueio por abrir neste dispositivo, se for deste utilizador. */
export function lerMarcaBloqueio(utilizadorId: string, armazenamento: Armazenamento = window.localStorage): ModoBloqueio | null {
  try {
    const marca = JSON.parse(armazenamento.getItem(CHAVE_BLOQUEIO) ?? 'null') as { utilizadorId?: unknown; modo?: unknown } | null;
    if (!marca || marca.utilizadorId !== utilizadorId) return null;
    return marca.modo === 'terreno' ? 'terreno' : 'clinico';
  } catch {
    return null;
  }
}

export function apagarMarcaBloqueio(armazenamento: Armazenamento = window.localStorage): void {
  try {
    armazenamento.removeItem(CHAVE_BLOQUEIO);
  } catch {
    // Sem armazenamento no dispositivo também não há marca.
  }
}

/** Pedido de bloqueio em curso: o desbloqueio espera por ele, para não chegar primeiro ao servidor. */
let emCurso: Promise<void> = Promise.resolve();

export function bloquearSessao(
  utilizadorId: string,
  modo: ModoBloqueio,
  armazenamento: Armazenamento = window.localStorage,
): Promise<void> {
  try {
    armazenamento.setItem(CHAVE_BLOQUEIO, JSON.stringify({ utilizadorId, modo }));
  } catch {
    // O servidor guarda o bloqueio.
  }
  emCurso = pedido<void>('POST', '/sessao/bloqueio', { modo }, {}, AbortSignal.timeout(5_000)).catch(() => {
    // Sem rede fica a marca; com a sessão expirada já não há nada para bloquear.
  });
  return emCurso;
}

export const esperarBloqueio = (): Promise<void> => emCurso;

export type ResultadoPin = { ok: true } | { ok: false; erro: string; exigePalavraPasse: boolean };

/** Desbloqueio do Modo Terreno. Sem rede, o PIN é verificado no dispositivo. */
export async function desbloquearComPin(pin: string): Promise<ResultadoPin> {
  const local = validarPinTerreno(pin);
  const recusa = { ok: false, erro: local.erro ?? 'PIN inválido.', exigePalavraPasse: false } as const;
  if (!/^\d{4,6}$/.test(pin.trim())) return recusa;
  await emCurso;
  try {
    await pedido<void>('POST', '/sessao/desbloqueio', { pin: pin.trim() });
    return { ok: true };
  } catch (e) {
    const erro = e instanceof ErroApi ? e : new ErroApi(0, 'desconhecido');
    if (erro.codigo === 'rede') return local.ok ? { ok: true } : recusa;
    if (erro.codigo === 'pin_incorreto') return recusa;
    if (erro.estado === 401) {
      return { ok: false, erro: 'A sessão expirou. Introduza a palavra-passe.', exigePalavraPasse: true };
    }
    if (erro.codigo === 'exige_palavra_passe') {
      return { ok: false, erro: 'Já não é possível usar o PIN. Introduza a palavra-passe.', exigePalavraPasse: true };
    }
    return { ok: false, erro: 'Não foi possível desbloquear. Tente novamente.', exigePalavraPasse: false };
  }
}
