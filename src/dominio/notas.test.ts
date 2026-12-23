import test from 'node:test';
import assert from 'node:assert/strict';
import { ctxTeste } from './comandos/testeUtil';
import { cabecalhoNota, criarNota } from './notas';

test('criarNota: autor, perfil e hora vêm do contexto', () => {
  const ctx = ctxTeste('medico_uhd');
  assert.deepEqual(criarNota('Estável', ctx), {
    texto: 'Estável',
    autorId: ctx.perfil.id,
    autorNome: ctx.perfil.nome,
    perfil: 'medico',
    criadaEm: ctx.agora.toISOString(),
  });
});

test('criarNota: perfil da nota segue o role', () => {
  assert.equal(criarNota('x', ctxTeste('enfermeiro_uhd')).perfil, 'enfermeiro');
  assert.equal(criarNota('x', ctxTeste('direcao_clinica')).perfil, 'outro');
});

test('cabecalhoNota: hora de Lisboa, autor e área', () => {
  const med = ctxTeste('medico_uhd');
  const enf = ctxTeste('enfermeiro_uhd');
  const dir = ctxTeste('direcao_clinica');
  assert.equal(cabecalhoNota(criarNota('x', med)), `11/12/2026 09:00 · ${med.perfil.nome} (Medicina)`);
  assert.equal(cabecalhoNota(criarNota('x', enf)), `11/12/2026 09:00 · ${enf.perfil.nome} (Enfermagem)`);
  assert.equal(cabecalhoNota(criarNota('x', dir)), `11/12/2026 09:00 · ${dir.perfil.nome}`);
  // hora de verão: Lisboa = UTC+1
  const verao = criarNota('x', ctxTeste('medico_uhd', { agora: new Date('2026-07-10T23:30:00Z') }));
  assert.equal(cabecalhoNota(verao), `11/07/2026 00:30 · ${med.perfil.nome} (Medicina)`);
});

test('cabecalhoNota: nota sem autor', () => {
  assert.equal(cabecalhoNota({ texto: 'antiga' }), 'Sem autor');
});
