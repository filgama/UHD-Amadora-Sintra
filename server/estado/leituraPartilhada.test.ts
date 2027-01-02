import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarFila, partilharLeitura } from './leituraPartilhada';

const adiado = () => {
  let ok!: () => void;
  const promessa = new Promise<void>((r) => (ok = r));
  return { promessa, ok };
};

test('partilharLeitura: quem chega durante uma leitura recebe a seguinte, uma só para todos', async () => {
  let valor = 'antes';
  let leituras = 0;
  const portas = [adiado(), adiado()];
  const ler = partilharLeitura(async () => {
    const visto = valor;
    await portas[leituras++]!.promessa;
    return visto;
  });
  const primeira = ler();
  valor = 'depois';
  const outras = [ler(), ler(), ler()];
  portas[0]!.ok();
  assert.equal(await primeira, 'antes');
  portas[1]!.ok();
  assert.deepEqual(await Promise.all(outras), ['depois', 'depois', 'depois']);
  assert.equal(leituras, 2);
});

test('partilharLeitura: uma leitura que falha não estraga a seguinte', async () => {
  let n = 0;
  const ler = partilharLeitura(async () => {
    if (++n === 1) throw new Error('base em baixo');
    return n;
  });
  const primeira = ler();
  const segunda = ler();
  await assert.rejects(primeira, /base em baixo/);
  assert.equal(await segunda, 2);
  assert.equal(await ler(), 3);
});

test('criarFila: um de cada vez, por ordem, mesmo quando um falha', async () => {
  const fila = criarFila();
  const passos: string[] = [];
  let dentro = 0;
  const fazer = (nome: string, falha = false) =>
    fila(async () => {
      assert.equal(++dentro, 1);
      await new Promise((r) => setTimeout(r, 2));
      dentro--;
      passos.push(nome);
      if (falha) throw new Error(nome);
    });
  const r = await Promise.allSettled([fazer('a'), fazer('b', true), fazer('c')]);
  assert.deepEqual(r.map((x) => x.status), ['fulfilled', 'rejected', 'fulfilled']);
  assert.deepEqual(passos, ['a', 'b', 'c']);
});
