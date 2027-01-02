import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { PIN_TURNO_PILOTO } from '../engine/sessionTimeout';
import { apagarMarcaBloqueio, bloquearSessao, CHAVE_BLOQUEIO, desbloquearComPin, lerMarcaBloqueio } from './bloqueio';

const fetchOriginal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

function memoria() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}
const responder = (estado: number, erro?: string) => {
  globalThis.fetch = (async () =>
    new Response(erro ? JSON.stringify({ erro }) : null, { status: estado })) as typeof fetch;
};
const semRede = () => {
  globalThis.fetch = (async () => {
    throw new TypeError('Failed to fetch');
  }) as typeof fetch;
};

test('bloquear sem rede deixa a marca no dispositivo, só para esse utilizador', async () => {
  const m = memoria();
  semRede();
  await bloquearSessao('usr-a', 'terreno', m);
  assert.equal(lerMarcaBloqueio('usr-a', m), 'terreno');
  assert.equal(lerMarcaBloqueio('usr-b', m), null);
  apagarMarcaBloqueio(m);
  assert.equal(lerMarcaBloqueio('usr-a', m), null);
});

test('marca estragada: inválida é ignorada; modo desconhecido exige a palavra-passe', () => {
  const m = memoria();
  m.setItem(CHAVE_BLOQUEIO, '{');
  assert.equal(lerMarcaBloqueio('usr-a', m), null);
  m.setItem(CHAVE_BLOQUEIO, '{"utilizadorId":"usr-a"}');
  assert.equal(lerMarcaBloqueio('usr-a', m), 'clinico');
});

test('PIN: decide o servidor; sem rede, o dispositivo', async () => {
  responder(204);
  assert.deepEqual(await desbloquearComPin(PIN_TURNO_PILOTO), { ok: true });
  responder(403, 'pin_incorreto');
  assert.deepEqual({ ...(await desbloquearComPin('1111')), erro: '' }, { ok: false, erro: '', exigePalavraPasse: false });
  semRede();
  assert.deepEqual(await desbloquearComPin(PIN_TURNO_PILOTO), { ok: true });
  assert.equal((await desbloquearComPin('1111')).ok, false);
});

test('PIN certo mas o servidor pede a palavra-passe, ou a sessão expirou', async () => {
  for (const [estado, erro] of [[403, 'exige_palavra_passe'], [401, 'sessao_expirada']] as const) {
    responder(estado, erro);
    const r = await desbloquearComPin(PIN_TURNO_PILOTO);
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.exigePalavraPasse, true);
  }
});
