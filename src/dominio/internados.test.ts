import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { EpisodioUHD } from '../types/uhd';
import { construirEstadoSeed } from './estadoInicial';
import {
  equipaPorContactar,
  ordenarInternados,
  precisaAtencao,
  reavaliacaoEmAtraso,
  textoPrevisaoAlta,
  textoReavaliacao,
} from './internados';

const AGORA = new Date('2026-12-22T10:00:00Z');
const { loneWorkerOverdue: _l, reavaliacaoAte: _r, ...modelo } = construirEstadoSeed().episodios[0]!;
const ep = (nome: string, extra: Partial<EpisodioUHD> = {}): EpisodioUHD => ({
  ...modelo, id: nome, nome, estado: 'ativo', riscoPrioridade: 3, previsaoAltaDias: 3, atrasoAcumuladoMin: 0,
  visitaNaoProgramadaPendente: false, tempoPrevistoMin: 30, ...extra,
});
const medido = (iso: string) => ({ ...modelo.sinaisVitaisAtuais, medidoEm: iso });
const nomes = (eps: EpisodioUHD[]) => ordenarInternados(eps, AGORA).map((e) => e.nome);

test('o alerta clínico vem antes da reavaliação, mesmo com o mesmo risco', () => {
  assert.deepEqual(
    nomes([
      ep('Estável'),
      ep('António', { estado: 'reavaliacao_60m', riscoPrioridade: 1, sinaisVitaisAtuais: medido('2026-12-22T09:30:00Z') }),
      ep('Bento', { estado: 'reavaliacao_60m', riscoPrioridade: 1, sinaisVitaisAtuais: medido('2026-12-22T08:30:00Z') }),
      ep('Domingos', { estado: 'alerta_clinico', riscoPrioridade: 1 }),
      ep('Carla', { estado: 'alerta_su' }),
      ep('Não programada', { visitaNaoProgramadaPendente: true }),
      ep('Com alta', { estado: 'alta_concluida' }),
    ]),
    ['Carla', 'Domingos', 'Bento', 'António', 'Não programada', 'Estável'],
  );
});

test('entre doentes estáveis: risco, depois previsão de alta, depois nome', () => {
  assert.deepEqual(
    nomes([ep('Zé', { previsaoAltaDias: 1 }), ep('Ana'), ep('Álvaro'), ep('Rui', { riscoPrioridade: 2 })]),
    ['Rui', 'Zé', 'Álvaro', 'Ana'],
  );
});

test('reavaliação em atraso: 60 minutos depois da medição, também no dia seguinte', () => {
  const r = (iso: string) => ep('A', { estado: 'reavaliacao_60m', reavaliacaoAte: '10:30', sinaisVitaisAtuais: medido(iso) });
  assert.equal(reavaliacaoEmAtraso(r('2026-12-22T09:30:00Z'), AGORA), false);
  assert.equal(textoReavaliacao(r('2026-12-22T09:30:00Z'), AGORA), 'Reavaliar às 10:30');
  assert.equal(reavaliacaoEmAtraso(r('2026-12-22T08:20:00Z'), AGORA), true);
  assert.equal(textoReavaliacao(r('2026-12-22T08:20:00Z'), AGORA), 'Reavaliação em atraso desde as 09:20');
  // Ontem às 23:30, a reavaliar às 00:30 de hoje; e anteontem.
  assert.equal(reavaliacaoEmAtraso(r('2026-12-21T09:30:00Z'), AGORA), true);
  assert.equal(textoReavaliacao(r('2026-12-21T09:30:00Z'), AGORA), 'Reavaliação em atraso desde 21/12 às 10:30');
  assert.equal(reavaliacaoEmAtraso(ep('A', { sinaisVitaisAtuais: medido('2026-12-21T09:30:00Z') }), AGORA), false);
});

test('reavaliação em atraso sem hora de medição: usa a hora marcada', () => {
  const { medidoEm: _m, ...sem } = medido('');
  const r = ep('A', { estado: 'reavaliacao_60m', reavaliacaoAte: '09:20', sinaisVitaisAtuais: sem });
  assert.equal(reavaliacaoEmAtraso(r, AGORA), true);
  assert.equal(textoReavaliacao(r, AGORA), 'Reavaliação em atraso desde as 09:20');
});

test('equipa por contactar: visita aberta há mais do dobro do previsto, até alguém confirmar', () => {
  assert.equal(equipaPorContactar(ep('A', { checkInAt: '08:59' }), AGORA), true);
  assert.equal(equipaPorContactar(ep('A', { checkInAt: '09:00' }), AGORA), false);
  assert.equal(equipaPorContactar(ep('A', { checkInAt: '08:00', checkOutAt: '08:40' }), AGORA), false);
  assert.equal(equipaPorContactar(ep('A', { checkInAt: '08:00', loneWorkerOverdue: false }), AGORA), false);
  assert.equal(equipaPorContactar(ep('A', { loneWorkerOverdue: true }), AGORA), true);
  assert.equal(equipaPorContactar(ep('A'), AGORA), false);
  assert.equal(precisaAtencao(ep('A', { checkInAt: '08:00' }), AGORA), true);
  assert.equal(precisaAtencao(ep('A'), AGORA), false);
});

test('previsão de alta por extenso', () => {
  assert.deepEqual([3, 1, 0, -1, -4].map(textoPrevisaoAlta), [
    'Alta em 3 dias', 'Alta amanhã', 'Alta hoje', 'Previsão ultrapassada há 1 dia', 'Previsão ultrapassada há 4 dias',
  ]);
});
