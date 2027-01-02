import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EpisodioUHD } from '../types/uhd';
import { construirEstadoSeed } from './estadoInicial';
import { alterarRascunhos, doentesPorGravar, escreverVital, rascunhoVisita as novoRascunho, vitaisEscritosHaMuito, escolhaInicial, rascunhoVisita, visitaAtiva, visitasDaEquipa } from './visitaAtiva';

const base = construirEstadoSeed().episodios[0]!;
const ep = (id: string, equipaId: string, ordemNaRota: number, extra: Partial<EpisodioUHD> = {}): EpisodioUHD => ({
  ...base,
  id,
  equipaId,
  ordemNaRota,
  estado: 'ativo',
  ...extra,
});
const rota = [ep('a', 'eq-a', 1), ep('b', 'eq-a', 2), ep('c', 'eq-b', 1)];
const alterar = (id: string, extra: Partial<EpisodioUHD>) => rota.map((e) => (e.id === id ? { ...e, ...extra } : e));

test('a rota da equipa vem por ordem e sem altas nem doentes a caminho do hospital', () => {
  const lista = [ep('x', 'eq-a', 2), ep('y', 'eq-a', 1), ep('z', 'eq-a', 3, { estado: 'alta_concluida' }), ep('w', 'eq-a', 4, { estado: 'alerta_su' }), rota[2]!];
  assert.deepEqual(visitasDaEquipa(lista, 'eq-a').map((e) => e.id), ['y', 'x']);
});

test('sem escolha, a primeira visita da equipa', () => {
  assert.equal(visitaAtiva(rota, 'eq-a', '')?.id, 'a');
});

test('doente com alta continua no ecrã', () => {
  assert.equal(visitaAtiva(alterar('a', { estado: 'alta_concluida' }), 'eq-a', 'a')?.id, 'a');
});

test('rota reordenada não muda o doente mostrado', () => {
  assert.equal(visitaAtiva(alterar('a', { ordemNaRota: 3 }), 'eq-a', 'a')?.id, 'a');
});

test('doente mudado de equipa continua no ecrã', () => {
  assert.equal(visitaAtiva(alterar('a', { equipaId: 'eq-b' }), 'eq-a', 'a')?.id, 'a');
});

test('sem visitas não há doente; um escolhido que já não existe dá lugar à primeira visita', () => {
  assert.equal(visitaAtiva(rota, 'eq-z', ''), null);
  assert.equal(visitaAtiva([], 'eq-a', 'a'), null);
  assert.equal(visitaAtiva(rota, 'eq-a', 'apagado')?.id, 'a');
});

test('abertura a partir de Internados UHD: equipa e doente escolhidos', () => {
  assert.deepEqual(escolhaInicial(rota, 'eq-a', 'c'), { equipaId: 'eq-b', visitaId: 'c' });
});

test('abertura sem escolha, ou com um doente que entretanto teve alta: primeira visita da equipa', () => {
  assert.deepEqual(escolhaInicial(rota, 'eq-a', null), { equipaId: 'eq-a', visitaId: 'a' });
  assert.deepEqual(escolhaInicial(alterar('c', { estado: 'alta_concluida' }), 'eq-a', 'c'), { equipaId: 'eq-a', visitaId: 'a' });
  assert.deepEqual(escolhaInicial([], 'eq-a', 'c'), { equipaId: 'eq-a', visitaId: '' });
});

test('o rascunho de um doente começa vazio, sem os sinais da última leitura', () => {
  const sinais = { pas: 101, pad: 61, fc: 91, spo2: 93, temp: 37.4, registadoEm: '08:00' };
  assert.deepEqual(rascunhoVisita(ep('a', 'eq-a', 1, { sinaisVitaisAtuais: sinais })), {
    episodioId: 'a',
    pas: '',
    pad: '',
    fc: '',
    spo2: '',
    temp: '', vitaisDesde: null, colheita: { analises: [], outra: '', refrigerada: null },
    notaEvolucao: '',
    decisaoEquipAlta: '',
    feedback: null,
    avisoVitais: null,
    abaMonitorizacao: 'formulario',
  });
  assert.equal(rascunhoVisita(null).episodioId, '');
  assert.equal(rascunhoVisita(null).notaEvolucao, '');
});

test('cada doente tem o seu rascunho: escrever num não mexe no outro', () => {
  const um = alterarRascunhos({}, 'a', () => ({ notaEvolucao: 'Nota A', pas: '120' }));
  const dois = alterarRascunhos(um, 'b', () => ({ notaEvolucao: 'Nota B' }));
  const tres = alterarRascunhos(dois, 'a', (r) => ({ notaEvolucao: `${r.notaEvolucao}!` }));
  assert.deepEqual([tres.a.notaEvolucao, tres.a.pas, tres.b.notaEvolucao, tres.b.pas], ['Nota A!', '120', 'Nota B', '']);
  assert.equal(tres.b.episodioId, 'b');
  assert.equal(um.a.notaEvolucao, 'Nota A');
});

test('sinais vitais escritos há mais de uma hora têm de ser confirmados', () => {
  const inicio = new Date('2026-12-11T09:00:00Z');
  let r = { ...novoRascunho(null), episodioId: 'a' };
  r = { ...r, ...escreverVital(r, 'pas', '120', inicio) };
  r = { ...r, ...escreverVital(r, 'pad', '70', new Date('2026-12-11T09:30:00Z')) };
  assert.equal(r.vitaisDesde, inicio.toISOString());
  assert.equal(vitaisEscritosHaMuito(r, new Date('2026-12-11T09:59:00Z')), false);
  assert.equal(vitaisEscritosHaMuito(r, new Date('2026-12-11T10:01:00Z')), true);
  assert.equal(vitaisEscritosHaMuito(novoRascunho(null), new Date()), false);
});

test('doentesPorGravar conta cada doente uma vez e ignora rascunhos vazios', () => {
  const r = alterarRascunhos(alterarRascunhos({}, 'a', () => ({ notaEvolucao: 'x' })), 'b', () => ({ feedback: 'ok' }));
  assert.equal(doentesPorGravar(r, new Map()), 1);
  assert.equal(doentesPorGravar(r, new Map([['a|2026-12-11', {} as never], ['c|2026-12-11', {} as never]])), 2);
});
