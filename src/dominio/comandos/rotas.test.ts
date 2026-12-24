import test from 'node:test';
import assert from 'node:assert/strict';
import { ErroComando } from '../../../shared/estado';
import type { EstadoDominio } from '../../../shared/estado';
import { chaveItemMala, gerarMalaEquipa } from '../../engine/clinicalOps';
import { construirEstadoSeed } from '../estadoInicial';
import { COMANDOS } from './index';
import { AGORA_COMANDOS_TESTE, ctxTeste } from './testeUtil';
import { horaHHMM } from './tempo';
import {
  avancarEstadoEquipamento,
  entregarAmostraLab,
  otimizarRotas,
  reordenarParagem,
  resolverLoneWorker,
  toggleEquipaAtiva,
  toggleItemMala,
  transferirDoenteEquipa,
} from './rotas';

const ctx = ctxTeste('enfermeiro_uhd');
const HORA = horaHHMM(AGORA_COMANDOS_TESTE);
const parse = <I>(c: { entrada: { parse(v: unknown): I } }, v: unknown) => c.entrada.parse(v);
const ep = (s: EstadoDominio, id: string) => s.episodios.find((e) => e.id === id)!;
const codigo = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof ErroComando, String(e));
    return e.codigo;
  }
  return 'sem_erro';
};

test('comandos de rotas registados em COMANDOS', () => {
  for (const n of ['toggleEquipaAtiva', 'otimizarRotas', 'reordenarParagem', 'transferirDoenteEquipa',
    'resolverLoneWorker', 'toggleItemMala', 'entregarAmostraLab', 'avancarEstadoEquipamento']) assert.ok(COMANDOS[n], n);
});

test('toggleEquipaAtiva: inverte só a equipa indicada e mantém a ordem', () => {
  const s = construirEstadoSeed();
  const r = toggleEquipaAtiva.executar(s, parse(toggleEquipaAtiva, { equipaId: 'eq-c' }), ctx);
  assert.deepEqual(r.estado.equipas.map((e) => e.id), s.equipas.map((e) => e.id));
  assert.equal(r.estado.equipas.find((e) => e.id === 'eq-c')!.ativa, true);
  assert.equal(r.estado.equipas.find((e) => e.id === 'eq-a')!.ativa, s.equipas.find((e) => e.id === 'eq-a')!.ativa);
  // Com doentes por visitar, só com confirmação explícita.
  assert.equal(codigo(() => toggleEquipaAtiva.executar(r.estado, { equipaId: 'eq-a' }, ctx)), 'conflito');
  const r2 = toggleEquipaAtiva.executar(r.estado, { equipaId: 'eq-a', confirmarSemEquipa: true }, ctx);
  assert.match(r2.mensagem!, /sem equipa/);
  assert.equal(r2.estado.equipas.find((e) => e.id === 'eq-a')!.ativa, false);
});

test('toggleEquipaAtiva: equipa inexistente -> nao_encontrado; id grande recusado; perfil sem papel clínico proibido', () => {
  const s = construirEstadoSeed();
  assert.equal(codigo(() => toggleEquipaAtiva.executar(s, { equipaId: 'nope' }, ctx)), 'nao_encontrado');
  assert.throws(() => toggleEquipaAtiva.entrada.parse({ equipaId: 'x'.repeat(101) }));
  assert.equal(toggleEquipaAtiva.permitido(ctx.perfil, ctx), true);
  const ti = ctxTeste('informatica_it');
  assert.equal(toggleEquipaAtiva.permitido(ti.perfil, ti), false);
});

test('otimizarRotas: soma kmPoupadosHoje (1 casa decimal), usa fator 1.1 por omissão e devolve a mensagem', () => {
  const s = construirEstadoSeed();
  const r = otimizarRotas.executar(s, parse(otimizarRotas, {}), ctx);
  assert.equal(r.estado.kmPoupadosHoje, Number((s.kmPoupadosHoje + r.dados!.kmPoupados).toFixed(1)));
  assert.equal(r.estado.episodios.length, s.episodios.length);
  assert.match(r.mensagem!, /^Rotas otimizadas \(\d+ equipas ativas · -/);
  const r2 = otimizarRotas.executar(s, parse(otimizarRotas, { fatorTransito: 1.1 }), ctx);
  assert.deepEqual(r2.estado, r.estado);
});

test('otimizarRotas: fatorTransito fora de limites é recusado', () => {
  assert.throws(() => otimizarRotas.entrada.parse({ fatorTransito: 0 }));
  assert.throws(() => otimizarRotas.entrada.parse({ fatorTransito: 10 }));
  assert.throws(() => otimizarRotas.entrada.parse({ fatorTransito: Number.NaN }));
});

test('reordenarParagem: troca com a vizinha e renumera', () => {
  const s = construirEstadoSeed();
  // eq-a: ep-2 (1), ep-1 (2), ep-3 (3)
  const r = reordenarParagem.executar(s, parse(reordenarParagem, { episodioId: 'ep-1', direcao: 'up' }), ctx);
  assert.equal(ep(r.estado, 'ep-1').ordemNaRota, 1);
  assert.equal(ep(r.estado, 'ep-2').ordemNaRota, 2);
  assert.equal(ep(r.estado, 'ep-3').ordemNaRota, 3);
  assert.equal(ep(r.estado, 'ep-4').ordemNaRota, ep(s, 'ep-4').ordemNaRota);
  const r2 = reordenarParagem.executar(s, { episodioId: 'ep-1', direcao: 'down' }, ctx);
  assert.equal(ep(r2.estado, 'ep-1').ordemNaRota, 3);
  assert.equal(ep(r2.estado, 'ep-3').ordemNaRota, 2);
});

test('reordenarParagem: fora dos limites -> invalido; episódio inexistente -> nao_encontrado; direção inválida recusada', () => {
  const s = construirEstadoSeed();
  assert.equal(codigo(() => reordenarParagem.executar(s, { episodioId: 'ep-2', direcao: 'up' }, ctx)), 'invalido');
  assert.equal(codigo(() => reordenarParagem.executar(s, { episodioId: 'ep-3', direcao: 'down' }, ctx)), 'invalido');
  assert.equal(codigo(() => reordenarParagem.executar(s, { episodioId: 'nope', direcao: 'up' }, ctx)), 'nao_encontrado');
  assert.throws(() => reordenarParagem.entrada.parse({ episodioId: 'ep-1', direcao: 'left' }));
});

test('reordenarParagem: paragem já concluída/alerta SU não é reordenável (invalido)', () => {
  const s = construirEstadoSeed();
  const alta: EstadoDominio = { ...s, episodios: s.episodios.map((e) => (e.id === 'ep-1' ? { ...e, estado: 'alta_concluida' } : e)) };
  assert.equal(codigo(() => reordenarParagem.executar(alta, { episodioId: 'ep-1', direcao: 'up' }, ctx)), 'invalido');
});

test('transferirDoenteEquipa: muda de equipa para o fim da rota de destino', () => {
  const s = construirEstadoSeed();
  const maxB = Math.max(...s.episodios.filter((e) => e.equipaId === 'eq-b').map((e) => e.ordemNaRota));
  const r = transferirDoenteEquipa.executar(s, parse(transferirDoenteEquipa, { episodioId: 'ep-1', novaEquipaId: 'eq-b' }), ctx);
  assert.equal(ep(r.estado, 'ep-1').equipaId, 'eq-b');
  assert.equal(ep(r.estado, 'ep-1').ordemNaRota, maxB + 1);
  assert.equal(ep(r.estado, 'ep-2').equipaId, 'eq-a');
  assert.match(r.mensagem!, /^Doente transferido de viatura/);
});

test('transferirDoenteEquipa: equipa destino inexistente ou inativa, episódio inexistente', () => {
  const s = construirEstadoSeed();
  assert.equal(codigo(() => transferirDoenteEquipa.executar(s, { episodioId: 'ep-1', novaEquipaId: 'nope' }, ctx)), 'nao_encontrado');
  assert.equal(codigo(() => transferirDoenteEquipa.executar(s, { episodioId: 'ep-1', novaEquipaId: 'eq-c' }, ctx)), 'invalido');
  assert.equal(codigo(() => transferirDoenteEquipa.executar(s, { episodioId: 'nope', novaEquipaId: 'eq-b' }, ctx)), 'nao_encontrado');
});

test('resolverLoneWorker: limpa loneWorkerOverdue e devolve mensagem', () => {
  const s = construirEstadoSeed();
  assert.equal(ep(s, 'ep-5').loneWorkerOverdue, true);
  const r = resolverLoneWorker.executar(s, parse(resolverLoneWorker, { episodioId: 'ep-5' }), ctx);
  assert.equal(ep(r.estado, 'ep-5').loneWorkerOverdue, false);
  assert.equal(r.mensagem, 'Contacto com a equipa confirmado.');
  assert.equal(codigo(() => resolverLoneWorker.executar(s, { episodioId: 'nope' }, ctx)), 'nao_encontrado');
});

test('toggleItemMala: alterna malaCheckedIds para um item existente da mala', () => {
  const s = construirEstadoSeed();
  const item = gerarMalaEquipa('eq-a', s.episodios)[0];
  const itemId = chaveItemMala('eq-a', item);
  const r = toggleItemMala.executar(s, parse(toggleItemMala, { itemId }), ctx);
  assert.equal(r.estado.malaCheckedIds[itemId], true);
  const r2 = toggleItemMala.executar(r.estado, { itemId }, ctx);
  assert.equal(r2.estado.malaCheckedIds[itemId], false);
});

test('toggleItemMala: equipa ou item inexistente -> nao_encontrado; formato inválido -> invalido', () => {
  const s = construirEstadoSeed();
  assert.equal(codigo(() => toggleItemMala.executar(s, { itemId: 'nope::Seringa' }, ctx)), 'nao_encontrado');
  assert.equal(codigo(() => toggleItemMala.executar(s, { itemId: 'eq-a::item que nao existe' }, ctx)), 'nao_encontrado');
  assert.equal(codigo(() => toggleItemMala.executar(s, { itemId: 'sem-separador' }, ctx)), 'invalido');
  assert.throws(() => toggleItemMala.entrada.parse({ itemId: 'x'.repeat(201) }));
});

test('entregarAmostraLab: marca entregue com hora Lisboa do contexto', () => {
  const s = construirEstadoSeed();
  const r = entregarAmostraLab.executar(s, parse(entregarAmostraLab, { amostraId: 'amo-1' }), ctx);
  const a = r.estado.amostras.find((x) => x.id === 'amo-1')!;
  assert.equal(a.estado, 'entregue_laboratorio');
  assert.equal(a.entregueEm, HORA);
  assert.equal(r.estado.amostras.find((x) => x.id === 'amo-2')!.estado, 'em_transporte');
  assert.match(r.mensagem!, /laboratório HFF/);
  assert.equal(codigo(() => entregarAmostraLab.executar(s, { amostraId: 'nope' }, ctx)), 'nao_encontrado');
});

test('avancarEstadoEquipamento: percorre a máquina de estados e limpa o doente em "pronto"', () => {
  const s = construirEstadoSeed();
  const r1 = avancarEstadoEquipamento.executar(s, parse(avancarEstadoEquipamento, { equipamentoId: 'eqp-1' }), ctx);
  const e1 = r1.estado.equipamentos.find((x) => x.id === 'eqp-1')!;
  assert.equal(e1.estado, 'recolhido');
  assert.equal(e1.episodioId, 'ep-2');
  assert.equal(e1.ultimaAtualizacao, `11/12 ${HORA}`);
  assert.deepEqual(r1.estado.equipamentos.map((x) => x.id), s.equipamentos.map((x) => x.id));
  const r2 = avancarEstadoEquipamento.executar(r1.estado, { equipamentoId: 'eqp-1' }, ctx);
  assert.equal(r2.estado.equipamentos.find((x) => x.id === 'eqp-1')!.estado, 'higienizacao_qa');
  const r3 = avancarEstadoEquipamento.executar(r2.estado, { equipamentoId: 'eqp-1' }, ctx);
  const e3 = r3.estado.equipamentos.find((x) => x.id === 'eqp-1')!;
  assert.equal(e3.estado, 'pronto');
  assert.equal(e3.episodioId, undefined);
  assert.equal(e3.nomeDoente, undefined);
});

test('avancarEstadoEquipamento: já pronto -> invalido; inexistente -> nao_encontrado', () => {
  const s = construirEstadoSeed();
  assert.equal(codigo(() => avancarEstadoEquipamento.executar(s, { equipamentoId: 'eqp-5' }, ctx)), 'invalido');
  assert.equal(codigo(() => avancarEstadoEquipamento.executar(s, { equipamentoId: 'nope' }, ctx)), 'nao_encontrado');
});

test('otimizarRotas: as visitas já feitas ficam na mesma equipa', () => {
  const s = construirEstadoSeed();
  s.episodios = s.episodios.map((e) => (e.id === 'ep-1' ? { ...e, visitaConcluidaHoje: true, checkInAt: '08:10', checkOutAt: '08:40' } : e));
  const r = otimizarRotas.executar(s, {}, ctx);
  assert.equal(ep(r.estado, 'ep-1').equipaId, ep(s, 'ep-1').equipaId);
  assert.equal(ep(r.estado, 'ep-1').ordemNaRota, 1);
});
