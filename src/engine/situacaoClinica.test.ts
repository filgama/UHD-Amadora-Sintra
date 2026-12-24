import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEED_EPISODIOS_UHD } from '../data/seedAmadoraSintra';
import { dataHoraDeLisboa, quandoLisboa } from '../../shared/datas';
import type { EpisodioUHD } from '../types/uhd';
import { comSituacaoClinica, ordemClinica, prioridadeClinica, reavaliacaoPendente, segurancaEquipaPorConfirmar } from './situacaoClinica';

const NORMAIS = { pas: 125, pad: 75, fc: 80, spo2: 97, temp: 36.6, registadoEm: 'x' };
const { loneWorkerOverdue: _l, reavaliacaoAte: _r, checkInAt: _c, checkOutAt: _o, visitaNaoProgramadaPendente: _v, ...limpo } =
  SEED_EPISODIOS_UHD[0];
const base = { ...limpo, estado: 'ativo' as const, altaHoje: false, sinaisVitaisAtuais: NORMAIS };

test('estado e prioridade seguem os sinais vitais atuais, e baixam quando o doente melhora', () => {
  const critico = comSituacaoClinica({ ...base, sinaisVitaisAtuais: { ...NORMAIS, pas: 84 } });
  assert.deepEqual([critico.estado, critico.riscoPrioridade], ['alerta_clinico', 1]);
  const ligeiro = comSituacaoClinica({ ...base, sinaisVitaisAtuais: { ...NORMAIS, spo2: 92 } });
  assert.deepEqual([ligeiro.estado, ligeiro.riscoPrioridade], ['reavaliacao_60m', 2]);
  const melhor = comSituacaoClinica({ ...critico, sinaisVitaisAtuais: NORMAIS });
  assert.deepEqual([melhor.estado, melhor.riscoPrioridade], ['ativo', 3]);
  assert.equal(comSituacaoClinica({ ...base, estado: 'alerta_su' }).estado, 'alerta_su');
  assert.equal(prioridadeClinica({ estado: 'ativo', visitaNaoProgramadaPendente: true }), 1);
});

test('reavaliação: em prazo, em atraso (também no dia seguinte) e sem hora conhecida', () => {
  const e = { estado: 'reavaliacao_60m' as const, sinaisVitaisAtuais: { ...NORMAIS, medidoEm: '2026-12-14T14:30:00Z' } };
  assert.equal(reavaliacaoPendente(e, new Date('2026-12-14T15:30:00Z'))?.atrasada, false);
  assert.equal(reavaliacaoPendente(e, new Date('2026-12-14T15:30:01Z'))?.atrasada, true);
  assert.equal(reavaliacaoPendente(e, new Date('2026-12-15T08:00:00Z'))?.atrasada, true);
  assert.deepEqual(reavaliacaoPendente({ ...e, sinaisVitaisAtuais: NORMAIS }, new Date()), { prazo: null, atrasada: false });
  assert.equal(reavaliacaoPendente({ ...e, estado: 'ativo' }, new Date()), null);
});

test('segurança da equipa: avisa ao fim do dobro do tempo; confirmar adia mas não desliga', () => {
  const e = { ...base, checkInAt: '10:00', tempoPrevistoMin: 30 };
  const as = (h: string) => dataHoraDeLisboa(new Date('2026-07-14T12:00:00Z'), h);
  assert.equal(segurancaEquipaPorConfirmar(e, as('11:00')), false);
  assert.equal(segurancaEquipaPorConfirmar(e, as('11:01')), true);
  assert.equal(segurancaEquipaPorConfirmar({ ...e, checkOutAt: '10:40' }, as('13:00')), false);
  assert.equal(segurancaEquipaPorConfirmar({ ...e, checkOutAt: '09:00' }, as('13:00')), true);
  const confirmada = { ...e, equipaSeguraEm: as('11:10').toISOString() };
  assert.equal(segurancaEquipaPorConfirmar(confirmada, as('11:40')), false);
  assert.equal(segurancaEquipaPorConfirmar(confirmada, as('11:41')), true);
  assert.equal(segurancaEquipaPorConfirmar({ ...e, equipaSeguraEm: as('09:30').toISOString() }, as('11:01')), true);
  assert.equal(segurancaEquipaPorConfirmar(base, as('13:00')), false);
});

test('datas de Lisboa: hora de verão, de inverno e rótulo do dia', () => {
  assert.equal(dataHoraDeLisboa(new Date('2026-07-14T12:00:00Z'), '10:00').toISOString(), '2026-07-14T09:00:00.000Z');
  assert.equal(dataHoraDeLisboa(new Date('2026-12-14T12:00:00Z'), '10:00').toISOString(), '2026-12-14T10:00:00.000Z');
  const agora = new Date('2026-12-14T12:00:00Z');
  assert.equal(quandoLisboa(new Date('2026-12-14T09:05:00Z'), agora), 'hoje às 09:05');
  assert.equal(quandoLisboa(new Date('2026-12-13T09:05:00Z'), agora), 'ontem às 09:05');
  assert.equal(quandoLisboa(new Date('2026-12-10T09:05:00Z'), agora), '10/12 às 09:05');
});

test('ordem das listas: na mesma prioridade, o doente em alerta vem antes', () => {
  const d = (nome: string, estado: EpisodioUHD['estado'], riscoPrioridade: 1 | 2 | 3) => ({ nome, estado, riscoPrioridade });
  const ordem = [d('Bento', 'ativo', 3), d('Ana', 'reavaliacao_60m', 1), d('Zita', 'alerta_clinico', 1)].sort(ordemClinica);
  assert.deepEqual(ordem.map((x) => x.nome), ['Zita', 'Ana', 'Bento']);
});
