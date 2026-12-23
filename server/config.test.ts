import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { lerConfig } from './config';

describe('lerConfig', () => {
  const base = { DATABASE_URL: 'postgres://x' };

  it('em desenvolvimento usa um segredo por omissão', () => {
    assert.ok(lerConfig(base).sessionSecret.length >= 32);
  });

  it('em produção exige SESSION_SECRET com pelo menos 32 caracteres', () => {
    assert.throws(() => lerConfig({ ...base, NODE_ENV: 'production' }), /SESSION_SECRET/);
    assert.throws(() => lerConfig({ ...base, NODE_ENV: 'production', MODO_DEMO: 'true', SESSION_SECRET: 'curto' }), /SESSION_SECRET/);
    assert.equal(lerConfig({ ...base, NODE_ENV: 'production', MODO_DEMO: 'true', SESSION_SECRET: 'x'.repeat(32) }).sessionSecret, 'x'.repeat(32));
  });

  it('recusa arrancar em produção com AUTH_MODO=piloto sem MODO_DEMO', () => {
    const prod = { ...base, NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(32) };
    assert.throws(() => lerConfig(prod), /MODO_DEMO/);
    assert.throws(() => lerConfig({ ...prod, AUTH_MODO: 'piloto', MODO_DEMO: 'false' }), /MODO_DEMO/);
    assert.equal(lerConfig({ ...prod, MODO_DEMO: 'true' }).authModo, 'piloto');
  });

  it('TRUST_PROXY: desligado por omissão; aceita booleano, número e texto', () => {
    assert.equal(lerConfig(base).trustProxy, false);
    assert.equal(lerConfig({ ...base, TRUST_PROXY: '' }).trustProxy, false);
    assert.equal(lerConfig({ ...base, TRUST_PROXY: 'false' }).trustProxy, false);
    assert.equal(lerConfig({ ...base, TRUST_PROXY: 'true' }).trustProxy, true);
    assert.equal(lerConfig({ ...base, TRUST_PROXY: '1' }).trustProxy, 1);
    assert.equal(lerConfig({ ...base, TRUST_PROXY: 'loopback' }).trustProxy, 'loopback');
  });
});
