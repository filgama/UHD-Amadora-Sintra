import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afastarMarcadores, type PontoEcra } from './marcadoresMapa';

const menorDistancia = (p: PontoEcra[]) =>
  Math.min(...p.flatMap((a, i) => p.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));

test('marcadores longe uns dos outros ficam no sítio', () => {
  const p = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }];
  assert.deepEqual(afastarMarcadores(p, 32), p);
});

test('marcadores juntos, ou na mesma morada, deixam de se tapar e o hospital não se mexe', () => {
  const p = [{ x: 50, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 50 }, { x: 55, y: 52 }, { x: 60, y: 60 }, { x: 60, y: 60 }];
  const r = afastarMarcadores(p, 32);
  assert.ok(menorDistancia(r) >= 31, `distância ${menorDistancia(r)}`);
  assert.deepEqual(r[0], p[0]);
  assert.deepEqual(p[1], { x: 50, y: 50 }, 'não altera os pontos recebidos');
});

test('sem marcadores não falha', () => {
  assert.deepEqual(afastarMarcadores([], 32), []);
});
