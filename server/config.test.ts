import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { avisosConfig, lerConfig } from './config';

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

  it('em produção não deixa pôr doentes inventados fora do treino e avisa do que não serve para dados reais', () => {
    const prod = { DATABASE_URL: 'postgres://uhd:uhd@db/uhd', NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(32) };
    assert.throws(() => lerConfig({ ...prod, AUTH_MODO: 'ad', SEED_DEMO: 'true' }), /doentes inventados/);
    assert.equal(avisosConfig(lerConfig({ ...prod, MODO_DEMO: 'true', TRUST_PROXY: 'true' })).length, 3);
    const boa = { ...prod, DATABASE_URL: 'postgres://uhd:forte@db/uhd', MODO_DEMO: 'true', COOKIE_SECURE: 'true', TRUST_PROXY: '1' };
    assert.deepEqual(avisosConfig(lerConfig(boa)), []);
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
