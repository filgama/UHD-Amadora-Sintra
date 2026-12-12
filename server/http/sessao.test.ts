import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { sessoes } from '../db/esquema';
import { carregarConfiguracaoIT } from '../estado/mapeadores/configuracaoIt';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

describe('API de sessão', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste();
  });
  after(async () => {
    await s.terminar();
  });

  it('login com nº mecanográfico devolve SessaoAD com o role correto', async () => {
    const r = await s.pedir('/api/sessao', { method: 'POST', json: { identificador: '30914', palavraPasse: 'qualquer' } });
    assert.equal(r.status, 200);
    const corpo = await r.json();
    assert.equal(corpo.perfil.role, 'medico_uhd');
    assert.equal(corpo.metodoAuth, 'AD_CREDENCIAL_DOMINIO');
    assert.equal(typeof corpo.autenticadoEm, 'string');
    assert.equal(corpo.perfil.podeAcederBackoffice, false);
    assert.equal(corpo.modoDemo, false);
    const cookie = r.headers.get('set-cookie')!;
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.doesNotMatch(cookie, /Secure/i);
  });

  it('GET /api/sessao reconstrói a sessão a partir da base', async () => {
    const r = await s.pedir('/api/sessao');
    assert.equal(r.status, 200);
    const corpo = await r.json();
    assert.equal(corpo.perfil.numeroMecanografico, '30914');
    assert.equal(corpo.modoDemo, false);
  });

  it('modoDemo reflete MODO_DEMO=true no login e em GET /api/sessao', async () => {
    const demo = await iniciarServidorTeste({ modoDemo: true });
    try {
      const r = await demo.pedir('/api/sessao', { method: 'POST', json: { identificador: '30914', palavraPasse: 'abcd' } });
      assert.equal((await r.json()).modoDemo, true);
      assert.equal((await (await demo.pedir('/api/sessao')).json()).modoDemo, true);
    } finally {
      await demo.terminar();
    }
  });

  it('palavra-passe curta falha com 401', async () => {
    const r = await fetch(`${s.url}/api/sessao`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identificador: '30914', palavraPasse: 'abc' }),
    });
    assert.equal(r.status, 401);
    assert.ok((await r.json()).erro);
  });

  it('identificador desconhecido falha com 401 e corpo inválido com 400', async () => {
    const mau = await fetch(`${s.url}/api/sessao`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identificador: 'nao.existe', palavraPasse: 'abcd' }),
    });
    assert.equal(mau.status, 401);
    const inv = await fetch(`${s.url}/api/sessao`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identificador: 5 }),
    });
    assert.equal(inv.status, 400);
  });

  it('GET /api/sessao sem cookie falha com 401', async () => {
    const r = await fetch(`${s.url}/api/sessao`);
    assert.equal(r.status, 401);
    assert.deepEqual(await r.json(), { erro: 'sessao_expirada' });
  });

  it('o maxAge vem de configuracao_it conforme o role', async () => {
    const config = await carregarConfiguracaoIT(s.base.db);
    assert.ok(config);
    assert.notEqual(config.timeoutClinicoMinutos, config.timeoutBackofficeITMinutos);
    const minutosDaSessao = async (identificador: string) => {
      await s.base.db.delete(sessoes);
      const antes = Date.now();
      const r = await fetch(`${s.url}/api/sessao`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ identificador, palavraPasse: 'abcd' }),
      });
      assert.equal(r.status, 200);
      const [linha] = await s.base.db.select().from(sessoes);
      return Math.round((linha!.expire.getTime() - antes) / 60000);
    };
    assert.equal(await minutosDaSessao('41820'), config.timeoutClinicoMinutos);
    assert.equal(await minutosDaSessao('50211'), config.timeoutBackofficeITMinutos);
  });

  it('DELETE /api/sessao devolve 204 e invalida a sessão', async () => {
    await s.pedir('/api/sessao', { method: 'POST', json: { identificador: '30914', palavraPasse: 'abcd' } });
    const r = await s.pedir('/api/sessao', { method: 'DELETE' });
    assert.equal(r.status, 204);
    assert.equal((await s.pedir('/api/sessao')).status, 401);
  });

  it('rotas /api desconhecidas devolvem 404 JSON a quem tem sessão', async () => {
    await s.pedir('/api/sessao', { method: 'POST', json: { identificador: '30914', palavraPasse: 'abcd' } });
    const r = await s.pedir('/api/nao-existe');
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { erro: 'nao_encontrado' });
  });
});
