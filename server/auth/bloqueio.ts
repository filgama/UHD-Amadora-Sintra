import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { and, eq, isNotNull, lt, sql } from 'drizzle-orm';
import { MAX_TENTATIVAS_PIN } from '../../shared/pin';
import type { Db } from '../db/cliente';
import { sessoes } from '../db/esquema';

export interface BloqueioSessao {
  bloqueada: boolean;
  pinHash: string | null;
  pinFalhas: number;
}

export type ResultadoPin =
  | { estado: 'certo' }
  | { estado: 'errado'; tentativasRestantes: number }
  | { estado: 'esgotado' }
  | { estado: 'sem_pin' };

const derivar = (pin: string, sal: Buffer): Promise<Buffer> =>
  new Promise((ok, ko) => scrypt(pin, sal, 32, (e, chave) => (e ? ko(e) : ok(chave))));

/** `sal:hash` em hexadecimal. */
export async function cifrarPin(pin: string): Promise<string> {
  const sal = randomBytes(16);
  return `${sal.toString('hex')}:${(await derivar(pin, sal)).toString('hex')}`;
}

async function pinConfere(pin: string, guardado: string): Promise<boolean> {
  const [sal, hash] = guardado.split(':');
  if (!sal || !hash) return false;
  const esperado = Buffer.from(hash, 'hex');
  const obtido = await derivar(pin, Buffer.from(sal, 'hex'));
  return esperado.length === obtido.length && timingSafeEqual(esperado, obtido);
}

export async function lerBloqueio(db: Db, sid: string): Promise<BloqueioSessao | null> {
  const [linha] = await db
    .select({ bloqueada: sessoes.bloqueada, pinHash: sessoes.pinHash, pinFalhas: sessoes.pinFalhas })
    .from(sessoes)
    .where(eq(sessoes.sid, sid));
  return linha ?? null;
}

export async function bloquearSessao(db: Db, sid: string, esgotarPin: boolean): Promise<void> {
  await db
    .update(sessoes)
    .set({ bloqueada: true, ...(esgotarPin && { pinFalhas: MAX_TENTATIVAS_PIN }) })
    .where(eq(sessoes.sid, sid));
}

/** Guarda o PIN (já cifrado) e repõe as tentativas. */
export async function definirPinSessao(db: Db, sid: string, pinHash: string): Promise<void> {
  await db.update(sessoes).set({ pinHash, pinFalhas: 0 }).where(eq(sessoes.sid, sid));
}

export async function desbloquearComPin(db: Db, sid: string, pin: string): Promise<ResultadoPin> {
  // A tentativa conta-se antes de verificar, numa só instrução: pedidos em paralelo não passam do máximo.
  const [tentativa] = await db
    .update(sessoes)
    .set({ pinFalhas: sql`${sessoes.pinFalhas} + 1` })
    .where(and(eq(sessoes.sid, sid), isNotNull(sessoes.pinHash), lt(sessoes.pinFalhas, MAX_TENTATIVAS_PIN)))
    .returning({ pinHash: sessoes.pinHash, pinFalhas: sessoes.pinFalhas });
  if (!tentativa) return (await lerBloqueio(db, sid))?.pinHash ? { estado: 'esgotado' } : { estado: 'sem_pin' };
  if (!(await pinConfere(pin, tentativa.pinHash!))) {
    const tentativasRestantes = MAX_TENTATIVAS_PIN - tentativa.pinFalhas;
    return tentativasRestantes > 0 ? { estado: 'errado', tentativasRestantes } : { estado: 'esgotado' };
  }
  await db.update(sessoes).set({ bloqueada: false, pinFalhas: 0 }).where(eq(sessoes.sid, sid));
  return { estado: 'certo' };
}
