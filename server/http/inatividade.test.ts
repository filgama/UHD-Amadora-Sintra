import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { eq } from 'drizzle-orm';
import { auditoriaAcessos } from '../db/esquema';
import { lerConfigIT } from '../auth/autenticador';
import { AGORA_TESTE } from '../estado/testeUtil';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

const MINUTO = 60_000;
const AUTO = { 'X-UHD-Atualizacao': 'auto' };

describe('timeout de inatividade da sessão no servidor', () => {
  let s: ServidorTeste;
  let agoraMs = AGORA_TESTE.getTime();
  let limiteMs = 0;

  before(async () => {
    s = await iniciarServidorTeste({}, { agora: () => new Date(agoraMs) });
    limiteMs = (await lerConfigIT(s.base.db)).timeoutClinicoMinutos * MINUTO;
  });
  after(async () => {
    await s.terminar();
  });

  /**
   * Estado HTTP depois de ler o corpo: o express-session só grava a sessão antes do último byte, por isso o
   * pedido seguinte tem de esperar pelo fim da resposta.
   */
  const estadoDe = async (caminho: string, init?: Parameters<ServidorTeste['pedir']>[1]) => {
    const r = await s.pedir(caminho, init);
    await r.text();
    return r.status;
  };

  const entrar = async () => {
    assert.equal(
      await estadoDe('/api/sessao', { method: 'POST', json: { identificador: 'sofia.antunes@ulsas.min-saude.pt', palavraPasse: 'abcd' } }),
      200,
    );
  };

  it('só leituras automáticas: depois do timeout do perfil → 401 sessao_expirada e a sessão é destruída', async () => {
    await entrar();
    agoraMs += limiteMs - MINUTO;
    assert.equal(await estadoDe('/api/estado', { headers: AUTO }), 200);
    agoraMs += 2 * MINUTO; // limite + 1 min desde o login; a leitura auto anterior não conta como atividade
    const r = await s.pedir('/api/estado', { headers: AUTO });
    assert.equal(r.status, 401);
    assert.deepEqual(await r.json(), { erro: 'sessao_expirada' });
    // destruída: nem um pedido normal a recupera
    assert.equal(await estadoDe('/api/sessao'), 401);
  });

  it('um pedido normal renova a atividade; as leituras automáticas não', async () => {
    await entrar();
    agoraMs += limiteMs - MINUTO;
    assert.equal(await estadoDe('/api/estado'), 200); // atividade do utilizador
    agoraMs += limiteMs - MINUTO;
    assert.equal(await estadoDe('/api/estado', { headers: AUTO }), 200);
    agoraMs += 2 * MINUTO; // limite + 1 min desde o último pedido normal
    assert.equal(await estadoDe('/api/estado', { headers: AUTO }), 401);
  });

  it('um comando conta como atividade', async () => {
    await entrar();
    agoraMs += limiteMs - MINUTO;
    const estado = await estadoDe('/api/comandos/toggleEquipaAtiva', {
      method: 'POST',
      json: { idComando: crypto.randomUUID(), entrada: { equipaId: 'eq-a', ativa: false } },
    });
    assert.equal(estado, 200);
    agoraMs += limiteMs - MINUTO;
    assert.equal(await estadoDe('/api/estado', { headers: AUTO }), 200);
  });

  it('auditoria: leitura automática fica como leitura_estado_auto, a normal como leitura_estado', async () => {
    await entrar();
    const contar = async (acao: string) =>
      (await s.base.db.select().from(auditoriaAcessos).where(eq(auditoriaAcessos.acao, acao))).length;
    const [autoAntes, normalAntes] = [await contar('leitura_estado_auto'), await contar('leitura_estado')];
    assert.equal(await estadoDe('/api/estado', { headers: AUTO }), 200);
    assert.equal(await estadoDe('/api/estado'), 200);
    assert.equal(await contar('leitura_estado_auto'), autoAntes + 1);
    assert.equal(await contar('leitura_estado'), normalAntes + 1);
  });
});
