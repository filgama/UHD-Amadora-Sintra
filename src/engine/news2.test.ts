import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularNews2, type ParametroNews2 } from './news2';

const normal = { pas: 120, fc: 70, spo2: 98, temp: 36.8, fr: 16, oxigenio: false, consciencia: 'alerta' as const };
const pontos = (parametro: ParametroNews2, over: object) => {
  const r = calcularNews2({ ...normal, ...over }, 70);
  assert.equal(r.estado, 'completo');
  return r.estado === 'completo' ? r.parcelas.find((p) => p.parametro === parametro)!.pontos : -1;
};

test('NEWS2: todos os limites da tabela', () => {
  const casos: [ParametroNews2, [number, number][]][] = [
    ['fr', [[8, 3], [9, 1], [11, 1], [12, 0], [20, 0], [21, 2], [24, 2], [25, 3]]],
    ['spo2', [[91, 3], [92, 2], [93, 2], [94, 1], [95, 1], [96, 0]]],
    ['pas', [[90, 3], [91, 2], [100, 2], [101, 1], [110, 1], [111, 0], [219, 0], [220, 3]]],
    ['fc', [[40, 3], [41, 1], [50, 1], [51, 0], [90, 0], [91, 1], [110, 1], [111, 2], [130, 2], [131, 3]]],
    ['temp', [[35, 3], [35.1, 1], [36, 1], [36.1, 0], [38, 0], [38.1, 1], [39, 1], [39.1, 2]]],
  ];
  for (const [p, valores] of casos) for (const [v, esperado] of valores) assert.equal(pontos(p, { [p]: v }), esperado, `${p} ${v}`);
  assert.equal(pontos('oxigenio', { oxigenio: true }), 2);
  for (const c of ['confusao', 'voz', 'dor', 'sem_resposta']) assert.equal(pontos('consciencia', { consciencia: c }), 3, c);
});

test('NEWS2: escala 2 do oxigénio (alvo 88 a 92%)', () => {
  for (const [v, ar, comO2] of [[83, 3, 3], [84, 2, 2], [85, 2, 2], [86, 1, 1], [87, 1, 1], [88, 0, 0], [92, 0, 0], [93, 0, 1], [94, 0, 1], [95, 0, 2], [96, 0, 2], [97, 0, 3]]) {
    assert.equal(pontos('spo2', { spo2: v, escalaSpo2: 2 }), ar, `${v} ar`);
    assert.equal(pontos('spo2', { spo2: v, escalaSpo2: 2, oxigenio: true }), comO2, `${v} O2`);
  }
});

test('NEWS2: níveis', () => {
  const nivel = (over: object) => {
    const r = calcularNews2({ ...normal, ...over }, 70);
    return r.estado === 'completo' ? [r.total, r.nivel] : r;
  };
  assert.deepEqual(nivel({}), [0, 'baixo']);
  assert.deepEqual(nivel({ fc: 115, temp: 38.5, spo2: 95 }), [4, 'baixo']);
  assert.deepEqual(nivel({ fr: 25 }), [3, 'baixo_medio']);
  assert.deepEqual(nivel({ fr: 25, oxigenio: true }), [5, 'medio']);
  assert.deepEqual(nivel({ fr: 25, oxigenio: true, fc: 115 }), [7, 'alto']);
});

test('NEWS2: sem um valor não há pontuação, e não se usa em menores de 16 anos', () => {
  const { fr: _, ...semFr } = normal;
  assert.deepEqual(calcularNews2(semFr, 70), { estado: 'incompleto', faltam: ['a frequência respiratória'] });
  const antiga = calcularNews2({ pas: 80, fc: 140, spo2: 80, temp: 40 }, 70);
  assert.equal(antiga.estado === 'incompleto' && antiga.faltam.length, 3);
  assert.equal(calcularNews2(normal, 15).estado, 'nao_aplicavel');
  assert.equal(calcularNews2(normal, 16).estado, 'completo');
});
