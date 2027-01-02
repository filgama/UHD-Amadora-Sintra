import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CandidatoSU } from '../types/uhd';
import { candidatoAberto, textoPorGravar } from './rascunhosAvaliacao';

const c = (id: string) => ({ id }) as CandidatoSU;

test('candidatoAberto: o escolhido mantém-se depois de sair da lista; sem escolha, o primeiro visível', () => {
  const todos = [c('a'), c('b')];
  assert.equal(candidatoAberto(todos, 'a', [c('b')])?.id, 'a');
  assert.equal(candidatoAberto(todos, '', [c('b')])?.id, 'b');
  assert.equal(candidatoAberto(todos, 'desapareceu', [c('b')])?.id, 'b');
  assert.equal(candidatoAberto([], '', []), null);
});

test('textoPorGravar: diz onde está o que se perde', () => {
  assert.equal(textoPorGravar(0, 0), null);
  assert.equal(textoPorGravar(2, 0), 'Há texto ou valores por gravar no Modo Terreno (2 doente(s)).');
  assert.equal(
    textoPorGravar(1, 3),
    'Há texto ou valores por gravar no Modo Terreno (1 doente(s)) e em Avaliações UHD (3).',
  );
});
