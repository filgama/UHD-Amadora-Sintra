import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ErroComando, type EstadoDominio } from '../../../shared/estado';
import { construirEstadoSeed } from '../estadoInicial';
import { adicionarNota, alterarPrevisaoAlta } from './ficha';
import { COMANDOS } from './index';
import { AGORA_COMANDOS_TESTE, ctxTeste } from './testeUtil';

const ctx = ctxTeste('medico_uhd');
const it = ctxTeste('informatica_it');
const ep = (s: EstadoDominio, id: string) => s.episodios.find((e) => e.id === id)!;
const codigo = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof ErroComando) return e.codigo;
    throw e;
  }
  return null;
};
const comAlta = (s: EstadoDominio): EstadoDominio => ({
  ...s,
  episodios: s.episodios.map((e) => (e.id === 'ep-3' ? { ...e, estado: 'alta_concluida' as const } : e)),
});

test('comandos da ficha registados, só para perfis clínicos', () => {
  for (const c of [adicionarNota, alterarPrevisaoAlta]) {
    assert.equal(COMANDOS[c.nome], c);
    assert.equal(c.permitido(ctx.perfil, ctx), true);
    assert.equal(c.permitido(it.perfil, it), false);
  }
});

test('adicionarNota: fica em primeiro, com autor e hora, sem mexer no resto', () => {
  const s = construirEstadoSeed();
  const entrada = adicionarNota.entrada.parse({ episodioId: 'ep-3', texto: '  Dormiu bem.\nSem febre. ' });
  const r = adicionarNota.executar(s, entrada, ctx);
  assert.deepEqual(ep(r.estado, 'ep-3').notasEvolucao, [
    { texto: 'Dormiu bem.\nSem febre.', autorId: ctx.perfil.id, autorNome: ctx.perfil.nome, perfil: 'medico', criadaEm: AGORA_COMANDOS_TESTE.toISOString() },
    ...ep(s, 'ep-3').notasEvolucao,
  ]);
  assert.deepEqual({ ...ep(r.estado, 'ep-3'), notasEvolucao: [] }, { ...ep(s, 'ep-3'), notasEvolucao: [] });
});

test('adicionarNota: vazia, longa de mais, episódio com alta ou inexistente', () => {
  const s = construirEstadoSeed();
  assert.throws(() => adicionarNota.entrada.parse({ episodioId: 'ep-3', texto: '  \n ' }));
  assert.throws(() => adicionarNota.entrada.parse({ episodioId: 'ep-3', texto: 'x'.repeat(2001) }));
  assert.equal(codigo(() => adicionarNota.executar(comAlta(s), { episodioId: 'ep-3', texto: 'a' }, ctx)), 'conflito');
  assert.equal(codigo(() => adicionarNota.executar(s, { episodioId: 'nope', texto: 'a' }, ctx)), 'nao_encontrado');
});

test('alterarPrevisaoAlta: dias a partir de hoje; no próprio dia passa a alta prevista', () => {
  const s = construirEstadoSeed(); // hoje = 2026-12-11
  const r = alterarPrevisaoAlta.executar(s, { episodioId: 'ep-3', data: '2026-12-16' }, ctx);
  assert.equal(ep(r.estado, 'ep-3').previsaoAltaDias, 5);
  assert.equal(ep(r.estado, 'ep-3').altaHoje, false);
  assert.match(r.mensagem!, /16\/12\/2026/);
  const hoje = alterarPrevisaoAlta.executar(r.estado, { episodioId: 'ep-3', data: '2026-12-11' }, ctx);
  assert.equal(ep(hoje.estado, 'ep-3').altaHoje, true);
  assert.equal(ep(hoje.estado, 'ep-3').estado, 'alta_prevista');
  const depois = alterarPrevisaoAlta.executar(hoje.estado, { episodioId: 'ep-3', data: '2026-12-12' }, ctx);
  assert.equal(ep(depois.estado, 'ep-3').estado, 'ativo');
});

test('alterarPrevisaoAlta: não apaga um alerta clínico', () => {
  const r = alterarPrevisaoAlta.executar(construirEstadoSeed(), { episodioId: 'ep-5', data: '2026-12-11' }, ctx);
  assert.equal(ep(r.estado, 'ep-5').estado, 'alerta_clinico');
});

test('alterarPrevisaoAlta: datas passadas, impossíveis ou demasiado longe; episódio com alta', () => {
  const s = construirEstadoSeed();
  for (const data of ['2026-12-10', '2027-02-30', '2027-03-12']) {
    assert.equal(codigo(() => alterarPrevisaoAlta.executar(s, { episodioId: 'ep-3', data }, ctx)), 'invalido', data);
  }
  assert.equal(codigo(() => alterarPrevisaoAlta.executar(comAlta(s), { episodioId: 'ep-3', data: '2026-12-16' }, ctx)), 'conflito');
});
