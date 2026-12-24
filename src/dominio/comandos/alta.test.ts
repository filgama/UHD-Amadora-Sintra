import test from 'node:test';
import assert from 'node:assert/strict';
import { ErroComando, type ContextoComando, type EstadoDominio } from '../../../shared/estado';
import { dataLisboa, somarDias } from '../../../shared/datas';
import type { EpisodioUHD, PedidoVisitaNaoProgramada } from '../../types/uhd';
import { construirEstadoSeed } from '../estadoInicial';
import { podeAnularAlta, type RegistoAlta } from '../../../shared/alta';
import { anularAlta, registarAlta } from './alta';
import { COMANDOS } from './index';
import { AGORA_COMANDOS_TESTE, ctxTeste } from './testeUtil';

const enf = ctxTeste('enfermeiro_uhd');
const HOJE = dataLisboa(AGORA_COMANDOS_TESTE); // 2026-12-11
const ONTEM = somarDias(HOJE, -1);

const erro = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof ErroComando, String(e));
    return { codigo: e.codigo, mensagem: e.message };
  }
  return { codigo: 'sem_erro', mensagem: '' };
};

function base(): { estado: EstadoDominio; ep: EpisodioUHD } {
  const s = construirEstadoSeed();
  const ep = { ...s.episodios[0], diaInternamento: 4, estado: 'ativo' as const };
  return { estado: { ...s, episodios: [ep, ...s.episodios.slice(1)] }, ep };
}

const entrada = (episodioId: string, over: Record<string, unknown> = {}) =>
  registarAlta.entrada.parse({ episodioId, data: ONTEM, tipoFecho: 'alta_clinica', destino: 'csp', ...over });

const registar = (s: EstadoDominio, id: string, over: Record<string, unknown> = {}, ctx: ContextoComando = enf) =>
  registarAlta.executar(s, entrada(id, over), ctx);

const pedido = (id: string, episodioId: string, estado: PedidoVisitaNaoProgramada['estado']) =>
  ({ id, episodioId, estado }) as PedidoVisitaNaoProgramada;

/** Dias depois do registo, no contexto do comando. */
const depois = (dias: number) =>
  ctxTeste('medico_uhd', { agora: new Date(AGORA_COMANDOS_TESTE.getTime() + dias * 86_400_000) });

test('registarAlta: grava o estado e o registo completo', () => {
  const { estado, ep } = base();
  const r = registar(estado, ep.id, { observacao: 'Sem intercorrências.' });
  const novo = r.estado.episodios[0];
  assert.equal(novo.estado, 'alta_concluida');
  assert.deepEqual(novo.alta, {
    data: ONTEM,
    tipoFecho: 'alta_clinica',
    destino: 'csp',
    observacao: 'Sem intercorrências.',
    origem: 'manual',
    registadaPorId: enf.perfil.id,
    registadaPor: enf.perfil.nome,
    registadaEm: AGORA_COMANDOS_TESTE.toISOString(),
  });
  assert.deepEqual(r.estado.episodios.slice(1), estado.episodios.slice(1));
});

test('registarAlta: sem destino nem observação, o registo não tem esses campos', () => {
  const { estado, ep } = base();
  const r = registar(estado, ep.id, { tipoFecho: 'obito', destino: undefined, observacao: '   ' });
  const alta = r.estado.episodios[0].alta!;
  assert.equal('destino' in alta, false);
  assert.equal('observacao' in alta, false);
});

test('registarAlta: aceita hoje e o dia da admissão', () => {
  const { estado, ep } = base();
  for (const data of [HOJE, somarDias(HOJE, -3)]) {
    assert.equal(registar(estado, ep.id, { data }).estado.episodios[0].alta!.data, data);
  }
});

test('registarAlta: entradas inválidas', () => {
  const { estado, ep } = base();
  const casos: Record<string, unknown>[] = [
    { data: somarDias(HOJE, 1) },
    { data: somarDias(HOJE, -4) },
    { data: '2026-02-30' },
    { destino: undefined },
    { tipoFecho: 'obito', destino: 'csp' },
  ];
  for (const over of casos) {
    assert.equal(erro(() => registar(estado, ep.id, over)).codigo, 'invalido', JSON.stringify(over));
  }
  assert.throws(() => entrada(ep.id, { observacao: 'x'.repeat(301) }));
  assert.doesNotThrow(() => entrada(ep.id, { observacao: 'x'.repeat(300) }));
  assert.throws(() => entrada(ep.id, { data: '11/12/2026' }));
  assert.throws(() => entrada(ep.id, { tipoFecho: 'fuga' }));
});

test('registarAlta: episódio inexistente e segunda alta', () => {
  const { estado, ep } = base();
  assert.equal(erro(() => registar(estado, 'nope')).codigo, 'nao_encontrado');
  const r = registar(estado, ep.id);
  assert.deepEqual(erro(() => registar(r.estado, ep.id)), { codigo: 'conflito', mensagem: 'Este episódio já teve alta.' });
});

test('registarAlta: fecha os pedidos do episódio e só esses', () => {
  const { estado, ep } = base();
  const outro = estado.episodios[1];
  const com: EstadoDominio = {
    ...estado,
    episodios: [{ ...ep, visitaNaoProgramadaPendente: true }, ...estado.episodios.slice(1)],
    pedidosNaoProgramados: [
      pedido('p1', ep.id, 'pendente'),
      pedido('p2', ep.id, 'agendada_rota'),
      pedido('p3', outro.id, 'pendente'),
      pedido('p4', outro.id, 'agendada_rota'),
    ],
  };
  const r = registar(com, ep.id);
  assert.deepEqual(r.estado.pedidosNaoProgramados.map((p) => p.estado), ['resolvida', 'resolvida', 'pendente', 'agendada_rota']);
  assert.equal(r.estado.episodios[0].visitaNaoProgramadaPendente, false);
});

test('registarAlta e anularAlta: clínicos sim, informática não', () => {
  for (const c of [registarAlta, anularAlta]) {
    for (const role of ['enfermeiro_uhd', 'medico_uhd', 'direcao_clinica'] as const) {
      assert.equal(c.permitido(ctxTeste(role).perfil, ctxTeste(role)), true, `${c.nome} ${role}`);
    }
    assert.equal(c.permitido(ctxTeste('informatica_it').perfil, ctxTeste('informatica_it')), false, c.nome);
  }
});

function comAlta() {
  const { estado, ep } = base();
  const preparado: EstadoDominio = {
    ...estado,
    episodios: [{ ...ep, alertaSuDetalhe: 'No SU', reavaliacaoAte: '10:00' }, ...estado.episodios.slice(1)],
    pedidosNaoProgramados: [pedido('p1', ep.id, 'pendente')],
  };
  return { estado: registar(preparado, ep.id).estado, ep };
}

test('anularAlta: no próprio dia e no dia seguinte reabre o episódio; os pedidos não reabrem', () => {
  const { estado, ep } = comAlta();
  for (const dias of [0, 1]) {
    const r = anularAlta.executar(estado, { episodioId: ep.id }, depois(dias));
    const novo = r.estado.episodios[0];
    // Volta à situação dos últimos sinais vitais (aqui, um desvio ligeiro), não a «Estável».
    assert.equal(novo.estado, 'reavaliacao_60m');
    assert.equal(novo.riscoPrioridade, 2);
    assert.equal('alta' in novo, false);
    assert.equal('alertaSuDetalhe' in novo, false);
    assert.equal('reavaliacaoAte' in novo, false);
    assert.equal(r.estado.pedidosNaoProgramados[0].estado, 'resolvida');
  }
});

test('anularAlta: recusas', () => {
  const { estado, ep } = comAlta();
  const anular = (s: EstadoDominio, ctx = depois(0), id = ep.id) => erro(() => anularAlta.executar(s, { episodioId: id }, ctx)).codigo;
  const trocar = (over: Partial<EpisodioUHD>): EstadoDominio => ({
    ...estado,
    episodios: [{ ...estado.episodios[0], ...over }, ...estado.episodios.slice(1)],
  });
  assert.equal(anular(estado, depois(0), 'nope'), 'nao_encontrado');
  assert.equal(anular(estado, depois(2)), 'conflito');
  assert.deepEqual(
    erro(() => anularAlta.executar(trocar({ alta: undefined }), { episodioId: ep.id }, depois(0))),
    { codigo: 'conflito', mensagem: 'Esta alta é anterior ao registo de altas e não pode ser anulada na app.' },
  );
  assert.equal(anular(trocar({ alta: { ...estado.episodios[0].alta!, origem: 'hospital' } })), 'conflito');
  assert.equal(anular(base().estado), 'conflito', 'episódio ativo');
  const outroAtivo: EstadoDominio = {
    ...estado,
    episodios: [...estado.episodios, { ...ep, id: 'ep-novo', estado: 'ativo' }],
  };
  assert.equal(anular(outroAtivo), 'conflito', 'mesmo doente já internado');
});

// 23:30 UTC no verão: em Lisboa já é o dia seguinte.
const QUASE_MEIA_NOITE_UTC = new Date('2026-07-10T23:30:00.000Z');

test('registarAlta: «hoje» é o dia de Lisboa, mesmo quando em UTC ainda é ontem', () => {
  const { estado, ep } = base();
  const ctx = ctxTeste('enfermeiro_uhd', { agora: QUASE_MEIA_NOITE_UTC });
  const r = registar(estado, ep.id, { data: '2026-07-11' }, ctx);
  assert.equal(r.estado.episodios[0].alta!.data, '2026-07-11');
  assert.equal(erro(() => registar(estado, ep.id, { data: '2026-07-12' }, ctx)).codigo, 'invalido');
});

test('podeAnularAlta: os dias contam-se em Lisboa', () => {
  const alta: RegistoAlta = {
    data: '2026-07-11',
    tipoFecho: 'obito',
    origem: 'manual',
    registadaPor: enf.perfil.nome,
    registadaEm: QUASE_MEIA_NOITE_UTC.toISOString(), // 11 de julho em Lisboa
  };
  assert.equal(podeAnularAlta(alta, new Date('2026-07-12T22:30:00.000Z')), true); // ainda 12 de julho
  assert.equal(podeAnularAlta(alta, new Date('2026-07-12T23:30:00.000Z')), false); // já 13 de julho
});

test('COMANDOS: registarAlta e anularAlta substituem cancelarVisitaDoenteSU', () => {
  assert.equal(COMANDOS.registarAlta, registarAlta);
  assert.equal(COMANDOS.anularAlta, anularAlta);
  assert.equal(COMANDOS.cancelarVisitaDoenteSU, undefined);
});
