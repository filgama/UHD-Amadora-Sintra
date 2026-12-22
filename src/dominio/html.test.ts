import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escaparHtml } from './html';

test('escaparHtml: o texto não chega a ser interpretado como HTML', () => {
  assert.equal(escaparHtml(`<img src=x onerror="a('b')">`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;');
  assert.equal(escaparHtml('Rua A & B, 3.º Esq'), 'Rua A &amp; B, 3.º Esq');
});
