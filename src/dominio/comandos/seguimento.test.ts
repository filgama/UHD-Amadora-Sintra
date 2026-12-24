import test from 'node:test';
import assert from 'node:assert/strict';
import type { EstadoDominio } from '../../../shared/estado';
import { naRota } from '../../engine/rota';
import type { EpisodioUHD, RoleUtilizador } from '../../types/uhd';
import { construirEstadoSeed } from '../estadoInicial';
import { COMANDOS } from './index';
import { ctxTeste } from './testeUtil';

const seed = (over: Partial<EpisodioUHD> = {}) => {
  const s = construirEstadoSeed();
  const id = s.episodios[0].id;
  const base = { estado: 'ativo' as const, diaInternamento: 5, checkInAt: undefined, checkOutAt: undefined, visitaConcluidaHoje: false };
  return { id, s: { ...s, episodios: s.episodios.map((e, i) => (i === 0 ? { ...e, ...base, ...over } : e)) } as EstadoDominio };
};
const correr = (s: EstadoDominio, nome: string, entrada: unknown, role: RoleUtilizador = 'enfermeiro_uhd') => {
  const def = COMANDOS[nome];
  const ctx = ctxTeste(role);
  assert.ok(def.permitido(ctx.perfil, ctx));
  return def.executar(s, def.entrada.parse(entrada), ctx).estado;
};
const ep = (s: EstadoDominio, id: string) => s.episodios.find((e) => e.id === id)!;
const agora = ctxTeste('enfermeiro_uhd').agora.getTime();
const ha = (min: number) => new Date(agora - min * 60_000).toISOString();

test('ida à urgência: sai da rota, não se regista duas vezes e a volta a casa repõe a situação', () => {
  const { s, id } = seed();
  const ida = { episodioId: id, em: ha(30), causa: 'Falta de ar' };
  assert.throws(() => correr(s, 'registarIdaSU', { ...ida, em: ha(-60) }), /futura/);
  assert.throws(() => correr(s, 'registarIdaSU', { ...ida, em: ha(6 * 24 * 60) }), /anterior à admissão/);
  assert.throws(() => correr(s, 'registarVoltaCasa', { episodioId: id }), /não está registado/);
  const foi = correr(s, 'registarIdaSU', ida);
  assert.deepEqual([ep(foi, id).estado, ep(foi, id).riscoPrioridade, naRota(ep(foi, id))], ['alerta_su', 1, false]);
  assert.match(ep(foi, id).alertaSuDetalhe!, /Falta de ar/);
  assert.throws(() => correr(foi, 'registarIdaSU', ida), /Já está registado/);
  const voltou = ep(correr(foi, 'registarVoltaCasa', { episodioId: id }), id);
  assert.notEqual(voltou.estado, 'alerta_su');
  assert.ok(voltou.idaSu?.voltouEm && naRota(voltou) && voltou.alertaSuDetalhe === undefined);
});

test('com a equipa ainda em casa, o doente que vai para o hospital fica no Modo Terreno até à saída', () => {
  const { s, id } = seed({ checkInAt: '09:00' });
  const e = ep(correr(s, 'registarIdaSU', { episodioId: id, em: ha(1), causa: 'x' }), id);
  assert.ok(naRota(e));
  assert.equal(naRota({ ...e, checkOutAt: '09:40' }), false);
});

test('anular a alta de quem foi para o hospital e não voltou deixa-o como estava', () => {
  const { s, id } = seed();
  const foi = correr(s, 'registarIdaSU', { episodioId: id, em: ha(30), causa: 'x' });
  const hoje = new Date(agora).toISOString().slice(0, 10);
  const alta = correr(foi, 'registarAlta', { episodioId: id, data: hoje, tipoFecho: 'transferencia_hospitalar' });
  const reaberto = ep(correr(alta, 'anularAlta', { episodioId: id }), id);
  assert.equal(reaberto.estado, 'alerta_su');
  assert.ok(reaberto.alertaSuDetalhe);
});

test('rastreio nutricional: quem não viu o do colega é avisado', () => {
  const { s, id } = seed();
  const r = correr(s, 'registarRastreioNutricional', { episodioId: id, emRisco: true, rastreioAnteriorId: null });
  assert.equal(ep(r, id).rastreioNutricional?.emRisco, true);
  assert.throws(() => correr(r, 'registarRastreioNutricional', { episodioId: id, emRisco: false, rastreioAnteriorId: null }), /colega/);
});

test('satisfação: a resposta não leva doente, autor nem dia', () => {
  const { s } = seed();
  const { respostasSatisfacao: r } = correr(s, 'registarSatisfacao', { respondente: 'cuidador', nota: 4 });
  assert.deepEqual(Object.keys(r[0]).sort(), ['id', 'mes', 'nota', 'respondente']);
  assert.match(r[0].mes, /-01$/);
  assert.throws(() => correr(s, 'registarSatisfacao', { respondente: 'cuidador', nota: 6 }));
});
