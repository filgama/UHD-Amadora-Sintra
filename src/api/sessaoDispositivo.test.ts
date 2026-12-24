import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { SessaoAD } from '../types/uhd';
import { definirAoBloquear, obterEstado } from './cliente';
import { CHAVE_BLOQUEIO_PENDENTE, CHAVE_FIM_PENDENTE, criarSessaoDispositivo } from './sessaoDispositivo';

const fetchOriginal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchOriginal;
  definirAoBloquear(null);
});

type Resposta = { status: number; corpo?: unknown } | 'rede';

/** Servidor simulado: `responder` escolhe a resposta de cada pedido; fica a lista do que chegou. */
function simular(responder: (pedido: string) => Resposta = () => ({ status: 204 })) {
  const pedidos: string[] = [];
  const corpos: string[] = [];
  const estado = { responder };
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const pedido = `${init?.method} ${String(url)}`;
    const r = estado.responder(pedido);
    if (r === 'rede') throw new TypeError('sem rede');
    pedidos.push(pedido);
    corpos.push(String(init?.body ?? ''));
    return new Response(r.corpo === undefined ? null : JSON.stringify(r.corpo), { status: r.status });
  }) as typeof fetch;
  return { pedidos, corpos, estado };
}

function armazenamento() {
  const dados = new Map<string, string>();
  return {
    dados,
    getItem: (c: string) => dados.get(c) ?? null,
    setItem: (c: string, v: string) => void dados.set(c, v),
    removeItem: (c: string) => void dados.delete(c),
  };
}

const sessao = { perfil: { id: 'u1' } } as SessaoAD;
const semRede = () => 'rede' as const;

describe('sessão no dispositivo', () => {
  it('bloquear sem rede deixa uma marca, repetida depois (também após recarregar)', async () => {
    const a = armazenamento();
    const srv = simular(semRede);
    assert.equal(await criarSessaoDispositivo(a).bloquear(), 'pendente');
    assert.deepEqual([...a.dados], [[CHAVE_BLOQUEIO_PENDENTE, 'sim']]);

    const recarregado = criarSessaoDispositivo(a);
    assert.equal(recarregado.bloqueioPendente(), true);
    srv.estado.responder = () => ({ status: 204 });
    assert.equal(await recarregado.sincronizar(), 'ok');
    assert.deepEqual(srv.pedidos, ['POST /api/sessao/bloquear']);
    assert.equal(a.dados.size, 0);
  });

  it('desbloqueio sem rede com o PIN em memória; o servidor recebe o PIN quando a rede volta', async () => {
    const a = armazenamento();
    const srv = simular();
    const d = criarSessaoDispositivo(a);
    await d.definirPin('u1', '4821');
    srv.estado.responder = semRede;
    await d.bloquear();
    assert.deepEqual(await d.desbloquearComPin('u1', '9137'), { ok: false, motivo: 'errado', tentativasRestantes: 4 });
    assert.deepEqual(await d.desbloquearComPin('u1', '4821'), { ok: true, semRede: true });
    assert.equal(a.dados.size, 0, 'nada de PIN nem derivado no armazenamento');
    assert.equal(d.porSincronizar(), true);
    assert.equal(await d.sincronizar(), 'pendente');

    srv.estado.responder = () => ({ status: 204 });
    srv.pedidos.length = 0;
    assert.equal(await d.sincronizar(), 'ok');
    assert.deepEqual(srv.pedidos, ['POST /api/sessao/desbloquear']);
    assert.equal(srv.corpos.at(-1), JSON.stringify({ pin: '4821' }));
    assert.equal(d.porSincronizar(), false);
  });

  it('se o servidor recusar o desbloqueio feito sem rede, o ecrã tem de voltar a bloquear', async () => {
    const srv = simular();
    const d = criarSessaoDispositivo(armazenamento());
    await d.definirPin('u1', '4821');
    srv.estado.responder = semRede;
    await d.bloquear();
    await d.desbloquearComPin('u1', '4821');
    srv.estado.responder = () => ({ status: 403, corpo: { erro: 'pin_esgotado' } });
    assert.equal(await d.sincronizar(), 'recusado');
    assert.equal(d.porSincronizar(), false);
  });

  it('5 PIN errados sem rede: já nem o certo serve, e o servidor é informado', async () => {
    const a = armazenamento();
    const srv = simular();
    const d = criarSessaoDispositivo(a);
    await d.definirPin('u1', '4821');
    srv.estado.responder = semRede;
    await d.bloquear();
    for (let i = 0; i < 4; i++) await d.desbloquearComPin('u1', '9137');
    assert.deepEqual(await d.desbloquearComPin('u1', '9137'), { ok: false, motivo: 'esgotado' });
    assert.deepEqual(await d.desbloquearComPin('u1', '4821'), { ok: false, motivo: 'esgotado' });
    assert.equal(a.dados.get(CHAVE_BLOQUEIO_PENDENTE), 'sem_pin');
    srv.estado.responder = () => ({ status: 204 });
    await d.sincronizar();
    assert.equal(srv.corpos.at(-1), JSON.stringify({ semPin: true }));
  });

  it('sem PIN em memória (página recarregada), de outra pessoa ou sem crypto.subtle: pede ligação', async () => {
    simular();
    const d = criarSessaoDispositivo(armazenamento());
    await d.definirPin('u1', '4821');
    const inseguro = criarSessaoDispositivo(armazenamento(), null as unknown as undefined);
    await inseguro.definirPin('u1', '4821');
    simular(semRede);
    assert.deepEqual(await criarSessaoDispositivo(armazenamento()).desbloquearComPin('u1', '4821'), { ok: false, motivo: 'sem_rede' });
    assert.deepEqual(await d.desbloquearComPin('u2', '4821'), { ok: false, motivo: 'sem_rede' });
    assert.deepEqual(await inseguro.desbloquearComPin('u1', '4821'), { ok: false, motivo: 'sem_rede' });
  });

  it('PIN errado confirmado pelo servidor não é verificado localmente', async () => {
    const srv = simular();
    const d = criarSessaoDispositivo(armazenamento());
    await d.definirPin('u1', '4821');
    srv.estado.responder = () => ({ status: 403, corpo: { erro: 'pin_errado', detalhes: { tentativasRestantes: 2 } } });
    assert.deepEqual(await d.desbloquearComPin('u1', '4821'), { ok: false, motivo: 'errado', tentativasRestantes: 2 });
  });

  it('terminar sem rede: fica a marca até o servidor confirmar', async () => {
    const a = armazenamento();
    const srv = simular(semRede);
    assert.equal(await criarSessaoDispositivo(a).terminar(), false);
    assert.deepEqual([...a.dados], [[CHAVE_FIM_PENDENTE, 'sim']]);

    const recarregado = criarSessaoDispositivo(a);
    srv.estado.responder = () => ({ status: 500, corpo: { erro: 'erro_interno' } });
    assert.equal(await recarregado.concluirFim(), false);
    assert.equal(recarregado.fimPendente(), true);
    srv.estado.responder = () => ({ status: 204 });
    assert.equal(await recarregado.concluirFim(), true);
    assert.equal(a.dados.size, 0);
  });

  it('401 no DELETE conta como terminado', async () => {
    simular(() => ({ status: 401, corpo: { erro: 'sessao_expirada' } }));
    const d = criarSessaoDispositivo(armazenamento());
    assert.equal(await d.terminar(), true);
    assert.equal(d.fimPendente(), false);
  });

  it('login novo: tenta o DELETE antes, limpa a marca e não o repete depois sobre a sessão nova', async () => {
    const a = armazenamento();
    const srv = simular(semRede);
    const d = criarSessaoDispositivo(a);
    await d.terminar();
    await assert.rejects(d.entrar(() => Promise.reject(new Error('sem rede'))));
    assert.equal(d.fimPendente(), true, 'login falhado não limpa');

    // O DELETE continua a falhar mas o login passa: nada de o repetir a meio, sobre a sessão nova.
    srv.estado.responder = () => ({ status: 500, corpo: { erro: 'erro_interno' } });
    const ordem: string[] = [];
    await d.entrar(async () => {
      ordem.push(...srv.pedidos);
      assert.equal(await d.concluirFim(), false);
      return sessao;
    });
    assert.deepEqual(ordem, ['DELETE /api/sessao']);
    assert.equal(d.fimPendente(), false);
    await d.concluirFim();
    assert.deepEqual(srv.pedidos, ['DELETE /api/sessao']);
  });

  it('um 423 de qualquer pedido avisa quem bloqueia o ecrã', async () => {
    simular(() => ({ status: 423, corpo: { erro: 'sessao_bloqueada' } }));
    let avisos = 0;
    definirAoBloquear(() => (avisos += 1));
    await assert.rejects(obterEstado(), { estado: 423, codigo: 'sessao_bloqueada' });
    assert.equal(avisos, 1);
  });
});
