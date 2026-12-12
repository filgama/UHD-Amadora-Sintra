import test from 'node:test';
import assert from 'node:assert/strict';
import {
  anosDisponiveis, formatarValor, lerEscolha, mesAtualLisboa, notasDistintas, nomeFicheiroDeContentDisposition,
} from './metricasUi';

const atual = { ano: 2026, mes: 12 };

test('mesAtualLisboa usa o fuso de Lisboa', () => {
  assert.deepEqual(mesAtualLisboa(new Date('2026-12-31T23:30:00Z')), { ano: 2026, mes: 12 });
  assert.deepEqual(mesAtualLisboa(new Date('2026-06-30T23:30:00Z')), { ano: 2026, mes: 7 });
});

test('anosDisponiveis: atual e 5 anteriores', () => {
  assert.deepEqual(anosDisponiveis(2026), [2026, 2025, 2024, 2023, 2022, 2021]);
});

test('lerEscolha valida', () => {
  assert.deepEqual(lerEscolha('{"ano":2025,"mes":3}', atual), { ano: 2025, mes: 3 });
  assert.deepEqual(lerEscolha(null, atual), atual);
  assert.deepEqual(lerEscolha('lixo', atual), atual);
  assert.deepEqual(lerEscolha('{"ano":2025,"mes":13}', atual), atual);
  assert.deepEqual(lerEscolha('{"ano":2020,"mes":3}', atual), atual);
  assert.deepEqual(lerEscolha('{"ano":2027,"mes":1}', atual), atual);
  assert.deepEqual(lerEscolha('{"ano":"2025","mes":3}', atual), atual);
  assert.deepEqual(lerEscolha('null', atual), atual);
});

test('formatarValor', () => {
  assert.equal(formatarValor(null, 'n'), '—');
  assert.equal(formatarValor(12, 'n'), '12');
  assert.equal(formatarValor(85.5, '%'), '85,5 %');
  assert.equal(formatarValor(3, 'dias'), '3 dias');
  assert.equal(formatarValor(12.5, 'km'), '12,5 km');
  assert.equal(formatarValor(0, 'n'), '0');
});

test('nomeFicheiroDeContentDisposition', () => {
  assert.equal(
    nomeFicheiroDeContentDisposition(`attachment; filename="metricas_2026-03.xlsx"; filename*=UTF-8''m%C3%A9tricas_2026-03.xlsx`, 'x.xlsx'),
    'métricas_2026-03.xlsx',
  );
  assert.equal(nomeFicheiroDeContentDisposition('attachment; filename="a.xlsx"', 'x.xlsx'), 'a.xlsx');
  assert.equal(nomeFicheiroDeContentDisposition(null, 'x.xlsx'), 'x.xlsx');
  assert.equal(nomeFicheiroDeContentDisposition(`attachment; filename*=UTF-8''%E0%A4%A; filename="b.xlsx"`, 'x.xlsx'), 'b.xlsx');
});

test('notasDistintas deduplica mantendo a ordem', () => {
  assert.deepEqual(
    notasDistintas([{ nota: 'b' }, {}, { nota: 'a' }, { nota: 'b' }, { nota: '' }]),
    ['b', 'a'],
  );
  assert.deepEqual(notasDistintas([]), []);
});
