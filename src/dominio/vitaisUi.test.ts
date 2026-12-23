import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerVitais } from './vitaisUi';

const CAMPOS = { pas: '131', pad: '77', fc: '81', spo2: '97', temp: '36.6' };

test('lerVitais: devolve os valores escritos', () => {
  assert.deepEqual(lerVitais(CAMPOS), {
    valores: { pas: 131, pad: 77, fc: 81, spo2: 97, temp: 36.6 },
    erro: null,
  });
});

test('lerVitais: um campo vazio é recusado, não preenchido com um valor normal', () => {
  assert.deepEqual(lerVitais({ ...CAMPOS, spo2: '', temp: ' ' }), {
    valores: null,
    erro: 'Preencha com um valor válido: SpO2, Temp.',
  });
});

test('lerVitais: zero e valores fora dos limites do servidor são recusados', () => {
  assert.equal(lerVitais({ ...CAMPOS, fc: '0' }).erro, 'Preencha com um valor válido: FC.');
  assert.equal(lerVitais({ ...CAMPOS, spo2: '101' }).erro, 'Preencha com um valor válido: SpO2.');
  assert.equal(lerVitais({ ...CAMPOS, temp: '366' }).erro, 'Preencha com um valor válido: Temp.');
});
