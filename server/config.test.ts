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
    assert.throws(() => lerConfig({ ...base, NODE_ENV: 'production', SESSION_SECRET: 'curto' }), /SESSION_SECRET/);
    assert.equal(lerConfig({ ...base, NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(32) }).sessionSecret, 'x'.repeat(32));
  });
});
