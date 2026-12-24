import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerVitais, rotuloMedicao } from './vitaisUi';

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
    erro: 'Falta medir: SpO2, Temp.',
  });
});

test('lerVitais: zero e valores fora dos limites do servidor são recusados', () => {
  assert.equal(lerVitais({ ...CAMPOS, fc: '0' }).erro, 'Valor não aceite: FC (30 a 200, sem casas decimais). Repita a medição; se se confirmar, ligue à Coordenação UHD.');
  assert.equal(lerVitais({ ...CAMPOS, spo2: '101' }).erro, 'Valor não aceite: SpO2 (1 a 100, sem casas decimais). Repita a medição; se se confirmar, ligue à Coordenação UHD.');
  assert.equal(lerVitais({ ...CAMPOS, temp: '366' }).erro, 'Valor não aceite: Temp (30 a 42). Repita a medição; se se confirmar, ligue à Coordenação UHD.');
});

test('lerVitais: aceita os extremos que se podem registar e recusa casas decimais no pulso', () => {
  assert.deepEqual(lerVitais({ pas: '220', pad: '30', fc: '200', spo2: '48', temp: '30' }).valores, {
    pas: 220, pad: 30, fc: 200, spo2: 48, temp: 30,
  });
  assert.match(lerVitais({ ...CAMPOS, fc: '80.5' }).erro!, /FC/);
});

test('rotuloMedicao: dia e hora de Lisboa, ou o texto original sem hora própria', () => {
  assert.equal(rotuloMedicao({ registadoEm: '08:12' }), '08:12');
  assert.match(rotuloMedicao({ registadoEm: '08:12', medidoEm: '2026-07-11T23:30:00.000Z' }), /12\/07.*00:30/);
});
