import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { lerConfigIT } from '../auth/autenticador';
import { AGORA_TESTE } from '../estado/testeUtil';
import { PIN_TURNO_PILOTO } from '../../src/engine/sessionTimeout';
import { MAX_TENTATIVAS_PIN } from './sessao';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

describe('bloqueio de ecrã no servidor', () => {
  let s: ServidorTeste;
  let agoraMs = AGORA_TESTE.getTime();

  const pedir = async (caminho: string, json?: unknown) => {
    const r = await s.pedir(caminho, json === undefined ? {} : { method: 'POST', json });
    const texto = await r.text();
    return { estado: r.status, corpo: texto ? JSON.parse(texto) : null };
  };
  const entrar = () => pedir('/api/sessao', { identificador: '41820', palavraPasse: 'abcd' });
  const bloquear = (modo: string) => pedir('/api/sessao/bloqueio', { modo });
  const abrir = (pin: string) => pedir('/api/sessao/desbloqueio', { pin });

  before(async () => {
    s = await iniciarServidorTeste({}, { agora: () => new Date(agoraMs) });
  });
  after(async () => {
    await s.terminar();
  });
  beforeEach(async () => {
    assert.equal((await entrar()).estado, 200);
  });

  it('bloqueada: nenhum dado sai (423) e a sessão continua a dizer que está bloqueada', async () => {
    assert.equal((await pedir('/api/sessao')).corpo.bloqueio, undefined);
    assert.equal((await bloquear('clinico')).estado, 204);
    for (const caminho of ['/api/estado', '/api/metricas?ano=2026&mes=12', '/api/episodios/ep-1/sinais-vitais']) {
      assert.deepEqual(await pedir(caminho), { estado: 423, corpo: { erro: 'sessao_bloqueada' } }, caminho);
    }
    const comando = await pedir('/api/comandos/toggleEquipaAtiva', { idComando: crypto.randomUUID(), entrada: { equipaId: 'eq-a', ativa: false } });
    assert.equal(comando.estado, 423);
    assert.equal((await pedir('/api/sessao')).corpo.bloqueio, 'clinico');
  });

  it('um pedido já em curso quando se bloqueia não apaga o bloqueio', async () => {
    await Promise.all([...Array.from({ length: 8 }, () => pedir('/api/estado')), bloquear('clinico')]);
    assert.equal((await pedir('/api/estado')).estado, 423);
  });

  it('clínico: o PIN não abre, nem pedindo depois o modo terreno; a palavra-passe abre', async () => {
    await bloquear('clinico');
    await bloquear('terreno');
    assert.deepEqual(await abrir(PIN_TURNO_PILOTO), { estado: 403, corpo: { erro: 'exige_palavra_passe' } });
    assert.equal((await pedir('/api/estado')).estado, 423);
    await entrar();
    assert.equal((await pedir('/api/estado')).estado, 200);
  });

  it('terreno: o PIN certo abre; o errado não', async () => {
    await bloquear('terreno');
    assert.deepEqual(await abrir('1111'), { estado: 403, corpo: { erro: 'pin_incorreto' } });
    assert.equal((await pedir('/api/estado')).estado, 423);
    assert.equal((await abrir(PIN_TURNO_PILOTO)).estado, 204);
    assert.equal((await pedir('/api/estado')).estado, 200);
  });

  it('terreno: esgotadas as tentativas, nem o PIN certo abre', async () => {
    await bloquear('terreno');
    for (let i = 1; i < MAX_TENTATIVAS_PIN; i++) assert.equal((await abrir('1111')).corpo.erro, 'pin_incorreto');
    assert.equal((await abrir('1111')).corpo.erro, 'exige_palavra_passe');
    assert.equal((await abrir(PIN_TURNO_PILOTO)).corpo.erro, 'exige_palavra_passe');
    assert.equal((await pedir('/api/estado')).estado, 423);
  });

  it('com o ecrã bloqueado, consultar a sessão não a mantém viva', async () => {
    const limite = (await lerConfigIT(s.base.db)).timeoutClinicoMinutos * 60_000;
    await bloquear('terreno');
    agoraMs += limite - 60_000;
    assert.equal((await pedir('/api/sessao')).estado, 200);
    agoraMs += 120_000;
    assert.equal((await pedir('/api/sessao')).estado, 401);
  });

  it('modo desconhecido ou PIN em falta: 400; sem sessão: 401', async () => {
    assert.equal((await bloquear('outro')).estado, 400);
    assert.equal((await pedir('/api/sessao/desbloqueio', {})).estado, 400);
    const r = await fetch(`${s.url}/api/sessao/bloqueio`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"modo":"clinico"}',
    });
    assert.equal(r.status, 401);
  });
});
