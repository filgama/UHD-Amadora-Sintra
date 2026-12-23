import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hojeLisboa, limitesDoMes } from './periodo';

test('fevereiro de 2028 vai até ao dia 29', () => {
  assert.deepEqual(limitesDoMes(2028, 2, '2030-01-01'), { inicio: '2028-02-01', fim: '2028-02-29' });
  assert.deepEqual(limitesDoMes(2027, 2, '2030-01-01'), { inicio: '2027-02-01', fim: '2027-02-28' });
});

test('o mês em curso é cortado em hoje', () => {
  assert.deepEqual(limitesDoMes(2026, 12, '2026-12-12'), { inicio: '2026-12-01', fim: '2026-12-12' });
  assert.deepEqual(limitesDoMes(2026, 12, '2026-12-01'), { inicio: '2026-12-01', fim: '2026-12-01' });
});

test('um mês futuro devolve null', () => {
  assert.equal(limitesDoMes(2027, 1, '2026-12-31'), null);
  assert.equal(limitesDoMes(2026, 12, '2026-11-30'), null);
});

test('hojeLisboa usa o fuso de Lisboa', () => {
  assert.equal(hojeLisboa(new Date('2026-03-31T23:30:00Z')), '2026-04-01');
  assert.equal(hojeLisboa(new Date('2026-01-31T23:30:00Z')), '2026-01-31');
});
