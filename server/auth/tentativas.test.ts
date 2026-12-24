import test from 'node:test';
import assert from 'node:assert/strict';
import { criarLimiteTentativas } from './tentativas';

const MIN = 60_000;

test('à 10.ª falha a conta espera, só nesse endereço, e volta a poder tentar passados 15 minutos', () => {
  const l = criarLimiteTentativas();
  for (let i = 0; i < 10; i++) {
    assert.equal(l.espera('ana', 'A', i * 1000), 0);
    l.contar('ana', 'A', i * 1000);
  }
  assert.equal(l.espera(' ANA ', 'A', 10_000), 15);
  assert.equal(l.espera('ana', 'B', 10_000), 0);
  assert.equal(l.espera('rui', 'A', 10_000), 0);
  assert.equal(l.espera('ana', 'A', 15 * MIN), 0);
});

test('uma entrada certa recomeça a conta e não gasta o limite do endereço', () => {
  const l = criarLimiteTentativas();
  for (let i = 0; i < 200; i++) {
    l.contar('ana', 'A', i);
    l.acertou('ana', 'A');
  }
  assert.equal(l.espera('ana', 'A', 200), 0);
});

test('experimentar muitas contas do mesmo endereço também para', () => {
  const l = criarLimiteTentativas();
  for (let i = 0; i < 100; i++) l.contar(`conta${i}`, 'A', i);
  assert.ok(l.espera('outra', 'A', 200) > 0);
});
