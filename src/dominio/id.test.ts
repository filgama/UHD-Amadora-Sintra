import test from 'node:test';
import assert from 'node:assert/strict';
import { construirEstadoSeed } from './estadoInicial';
import { registarSinaisVitais } from './comandos/terreno';
import { ctxTeste } from './comandos/testeUtil';
import { novoId } from './id';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Simula um contexto não seguro (http://servidor:3000): `crypto.randomUUID` não existe. */
function semRandomUUID(fn: () => void): void {
  const original = globalThis.crypto.randomUUID;
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    fn();
  } finally {
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: original, configurable: true });
  }
}

test('novoId: uuid v4, com e sem crypto.randomUUID', () => {
  assert.match(novoId(), UUID_V4);
  semRandomUUID(() => {
    const a = novoId();
    assert.match(a, UUID_V4);
    assert.notEqual(a, novoId());
  });
});

test('comando de terreno executa em contexto não seguro e gera id de evento com uuid válido', () => {
  semRandomUUID(() => {
    const s = construirEstadoSeed();
    const entrada = registarSinaisVitais.entrada.parse({
      registadoEm: '2026-12-11T08:30:00Z', estadoRede: '4g_rua', modoAviao: false, episodioId: 'ep-1',
      vitais: { pas: 120, pad: 70, fc: 80, spo2: 97, temp: 36.8, registadoEm: 'Agora' },
    });
    const r = registarSinaisVitais.executar(s, entrada, ctxTeste('enfermeiro_uhd'));
    const novos = r.estado.eventosLog.filter((e) => !s.eventosLog.some((x) => x.id === e.id));
    assert.equal(novos.length, 1);
    assert.match(novos[0]!.id.replace(/^ev-/, ''), UUID_V4);
  });
});
