import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contar, numeroPt } from './texto';

test('contar: só o um leva singular', () => {
  assert.equal(contar(0, 'visita', 'visitas'), '0 visitas');
  assert.equal(contar(1, 'visita', 'visitas'), '1 visita');
  assert.equal(contar(3, 'visita', 'visitas'), '3 visitas');
});

test('numeroPt: vírgula nos decimais', () => {
  assert.equal(numeroPt(54.3), '54,3');
  assert.equal(numeroPt(5), '5');
});
