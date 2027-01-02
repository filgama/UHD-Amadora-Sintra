import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerVitais, quandoMedido, vitaisErrados, vitaisPorPreencher } from './vitaisUi';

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
    erro: 'Falta preencher: SpO2, Temp.',
  });
});

test('lerVitais: os limites são os da base de dados', () => {
  assert.equal(lerVitais({ ...CAMPOS, fc: '10' }).erro, 'Valor inválido: FC (20 a 250).');
  assert.equal(lerVitais({ ...CAMPOS, spo2: '101' }).erro, 'Valor inválido: SpO2 (50 a 100).');
  assert.equal(lerVitais({ ...CAMPOS, temp: '366' }).erro, 'Valor inválido: Temp (30 a 45).');
  assert.equal(lerVitais({ ...CAMPOS, pas: 'abc' }).erro, 'Valor inválido: PAS (40 a 300).');
  assert.equal(lerVitais({ ...CAMPOS, pad: '19', fc: '' }).erro, 'Falta preencher: FC. Valor inválido: PAD (20 a 200).');
  assert.equal(lerVitais({ pas: 40, pad: 20, fc: 20, spo2: 50, temp: 30 }).erro, null);
  assert.equal(lerVitais({ pas: 300, pad: 200, fc: 250, spo2: 100, temp: 45 }).erro, null);
});

test('lerVitais: só a temperatura aceita casas decimais', () => {
  assert.equal(lerVitais({ ...CAMPOS, pas: '120.5' }).erro, 'Valor inválido: PAS (sem casas decimais).');
});

test('vitaisPorPreencher: só quando nada foi escrito', () => {
  assert.equal(vitaisPorPreencher({ pas: '', pad: '', fc: ' ', spo2: '', temp: '' }), true);
  assert.equal(vitaisPorPreencher({ pas: '', pad: '', fc: '80', spo2: '', temp: '' }), false);
});

test('quandoMedido: hora de Lisboa, com a data quando não é de hoje', () => {
  const agora = new Date('2026-07-10T12:00:00Z');
  const sv = { pas: 1, pad: 1, fc: 1, spo2: 1, temp: 1, registadoEm: '08:12' };
  assert.equal(quandoMedido({ ...sv, medidoEm: '2026-07-10T08:05:00Z' }, agora), 'hoje às 09:05');
  assert.equal(quandoMedido({ ...sv, medidoEm: '2026-07-09T08:05:00Z' }, agora), '09/07 às 09:05');
  assert.equal(quandoMedido(sv, agora), '08:12');
});

test('a temperatura aceita vírgula ou ponto; outros formatos são recusados', () => {
  const base = { pas: '120', pad: '70', fc: '80', spo2: '97' };
  assert.equal(lerVitais({ ...base, temp: '36,6' }).valores?.temp, 36.6);
  assert.equal(lerVitais({ ...base, temp: '36.6' }).valores?.temp, 36.6);
  for (const temp of ['3.6e1', '36,6,1', '0x25', '36 6']) assert.equal(lerVitais({ ...base, temp }).valores, null, temp);
});

test('PAS e PAD trocadas ou iguais são recusadas e os dois campos ficam marcados', () => {
  const trocadas = { ...CAMPOS, pas: '80', pad: '120' };
  assert.match(lerVitais(trocadas).erro!, /PAS tem de ser maior do que a PAD/);
  assert.equal(lerVitais({ ...CAMPOS, pas: '90', pad: '90' }).valores, null);
  assert.deepEqual(vitaisErrados(trocadas), ['pas', 'pad']);
});

test('vitaisErrados: só os campos escritos com valor impossível', () => {
  assert.deepEqual(vitaisErrados({ pas: '', pad: '80', fc: '999', spo2: '', temp: '36,6' }), ['fc']);
  assert.deepEqual(vitaisErrados({ ...CAMPOS, pas: '120.5' }), ['pas']);
  assert.deepEqual(vitaisErrados(CAMPOS), []);
});
