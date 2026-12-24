import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import { sql } from 'drizzle-orm';
import { COMANDOS } from '../../src/dominio/comandos';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

const PIN = '4821';
const ERRADO = '9137';
const ENFERMEIRA = '41820';
const MEDICO = '30914';

describe('bloqueio do ecrã e PIN', () => {
  let s: ServidorTeste;
  let agoraMs = Date.parse('2026-07-21T09:00:00Z');
  before(async () => {
    s = await iniciarServidorTeste({}, { agora: () => new Date(agoraMs) });
  });
  after(async () => {
    await s.terminar();
  });

  /** Lê o corpo até ao fim: o express-session só grava antes do último byte. */
  const pedir = async (caminho: string, init?: Parameters<ServidorTeste['pedir']>[1]) => {
    const r = await s.pedir(caminho, init);
    const texto = await r.text();
    return { status: r.status, texto, corpo: texto && r.headers.get('content-type')?.includes('json') ? JSON.parse(texto) : undefined };
  };
  const post = (caminho: string, json: unknown = {}) => pedir(caminho, { method: 'POST', json });
  const entrar = (identificador = ENFERMEIRA) => post('/api/sessao', { identificador, palavraPasse: 'abcd' });
  const definirPin = (pin = PIN) => post('/api/sessao/pin', { pin });
  const bloquear = () => post('/api/sessao/bloquear');
  const desbloquear = (pin: string) => post('/api/sessao/desbloquear', { pin });

  beforeEach(async () => {
    await pedir('/api/sessao', { method: 'DELETE' });
    assert.equal((await entrar()).status, 200);
  });

  it('bloqueada: todos os endpoints de dados e comandos respondem 423 e nada se executa', async () => {
    assert.equal((await bloquear()).status, 204);
    const caminhos = ['/api/estado', '/api/metricas?ano=2026&mes=7', '/api/metricas.xlsx?ano=2026&mes=7', '/api/episodios/x/sinais-vitais', '/api/nao-existe'];
    for (const caminho of caminhos) {
      const r = await pedir(caminho);
      assert.equal(r.status, 423, caminho);
      assert.deepEqual(r.corpo, { erro: 'sessao_bloqueada' });
    }
    const antes = await s.base.db.execute(sql`select count(*)::int as n from comandos_processados`);
    for (const nome of Object.keys(COMANDOS)) {
      const r = await post(`/api/comandos/${nome}`, { idComando: randomUUID(), entrada: {} });
      assert.equal(r.status, 423, nome);
    }
    assert.equal((await definirPin()).status, 423);
    const depois = await s.base.db.execute(sql`select count(*)::int as n from comandos_processados`);
    assert.deepEqual(depois.rows, antes.rows);
  });

  it('GET /api/sessao diz que está bloqueada (sem renovar a atividade)', async () => {
    await definirPin();
    await bloquear();
    const r = await pedir('/api/sessao');
    assert.equal(r.status, 200);
    assert.equal(r.corpo.bloqueada, true);
    assert.equal(r.corpo.temPin, true);
    assert.equal(r.corpo.pinEsgotado, false);
  });

  it('PIN certo desbloqueia; errado não', async () => {
    assert.equal((await definirPin()).status, 204);
    await bloquear();
    const mau = await desbloquear(ERRADO);
    assert.equal(mau.status, 403);
    assert.deepEqual(mau.corpo, { erro: 'pin_errado', detalhes: { tentativasRestantes: 4 } });
    assert.equal((await pedir('/api/estado')).status, 423);
    assert.equal((await desbloquear(PIN)).status, 204);
    assert.equal((await pedir('/api/estado')).status, 200);
  });

  it('sem PIN definido não há desbloqueio por PIN', async () => {
    await bloquear();
    const r = await desbloquear(PIN);
    assert.equal(r.status, 409);
    assert.deepEqual(r.corpo, { erro: 'sem_pin' });
    assert.equal((await pedir('/api/estado')).status, 423);
  });

  it('5 tentativas falhadas: nem o PIN certo desbloqueia; só a palavra-passe, que mantém o PIN', async () => {
    await definirPin();
    await bloquear();
    for (let i = 0; i < 4; i++) assert.equal((await desbloquear(ERRADO)).corpo.erro, 'pin_errado');
    assert.equal((await desbloquear(ERRADO)).corpo.erro, 'pin_esgotado');
    assert.equal((await desbloquear(PIN)).corpo.erro, 'pin_esgotado');
    assert.equal((await pedir('/api/estado')).status, 423);
    assert.equal((await pedir('/api/sessao')).corpo.pinEsgotado, true); // resiste a recarregar

    const r = await entrar();
    assert.equal(r.status, 200);
    assert.equal(r.corpo.temPin, true);
    assert.equal((await pedir('/api/estado')).status, 200);
    await bloquear();
    assert.equal((await desbloquear(PIN)).status, 204);
  });

  it('tentativas em paralelo não passam do máximo', async () => {
    await definirPin();
    await bloquear();
    const respostas = await Promise.all(Array.from({ length: 20 }, () => desbloquear(ERRADO)));
    assert.equal(respostas.filter((r) => r.corpo.erro === 'pin_errado').length, 4);
    assert.equal(respostas.filter((r) => r.corpo.erro === 'pin_esgotado').length, 16);
  });

  it('um acerto repõe as tentativas', async () => {
    await definirPin();
    await bloquear();
    for (let i = 0; i < 4; i++) await desbloquear(ERRADO);
    assert.equal((await desbloquear(PIN)).status, 204);
    await bloquear();
    assert.deepEqual((await desbloquear(ERRADO)).corpo.detalhes, { tentativasRestantes: 4 });
  });

  it('o dispositivo pode dizer que o PIN se esgotou sem rede', async () => {
    await definirPin();
    assert.equal((await post('/api/sessao/bloquear', { semPin: true })).status, 204);
    assert.equal((await desbloquear(PIN)).corpo.erro, 'pin_esgotado');
  });

  it('um pedido em curso que grava a sessão não apaga o bloqueio', async () => {
    await definirPin();
    await bloquear();
    // O connect-pg-simple reescreve `sess` inteiro; o bloqueio vive em colunas à parte.
    await s.base.db.execute(sql`update sessoes set sess = sess`);
    await pedir('/api/sessao');
    assert.equal((await pedir('/api/estado')).status, 423);
  });

  it('a sessão bloqueada expira por inatividade, mesmo com pedidos entretanto', async () => {
    await definirPin();
    await bloquear();
    for (let i = 0; i < 5; i++) {
      agoraMs += 7 * 60_000;
      const r = await pedir('/api/sessao');
      if (r.status === 401) break;
      await pedir('/api/estado');
    }
    assert.equal((await pedir('/api/estado')).status, 401);
    assert.equal((await desbloquear(PIN)).status, 401);
  });

  it('outra pessoa não retoma um ecrã bloqueado', async () => {
    await definirPin();
    await bloquear();
    const r = await entrar(MEDICO);
    assert.equal(r.status, 423);
    assert.deepEqual(r.corpo, { erro: 'sessao_de_outro_profissional' });
    assert.equal((await pedir('/api/estado')).status, 423);
    assert.equal((await pedir('/api/sessao')).corpo.perfil.numeroMecanografico, ENFERMEIRA);

    // Depois de terminar a sessão, entra normalmente e sem o PIN de quem saiu.
    await pedir('/api/sessao', { method: 'DELETE' });
    const nova = await entrar(MEDICO);
    assert.equal(nova.status, 200);
    assert.equal(nova.corpo.temPin, false);
  });

  it('recusa PIN óbvios ou mal formados', async () => {
    for (const pin of ['2026', '1111', '1234', '654321', '12', 'abcd', 1234, undefined]) {
      const r = await post('/api/sessao/pin', { pin });
      assert.equal(r.status, 400, String(pin));
    }
    assert.equal((await pedir('/api/sessao')).corpo.temPin, false);
  });

  it('o PIN nunca é devolvido, registado nem guardado em claro', async () => {
    const pin = '590371';
    const respostas = [await definirPin(pin), await bloquear(), await desbloquear('204867'), await pedir('/api/sessao'), await desbloquear(pin)];
    for (const r of respostas) assert.doesNotMatch(r.texto, /590371|204867|:[0-9a-f]{64}/);
    const sessoes = await s.base.db.execute(sql`select sess::text as sess, pin_hash from sessoes`);
    assert.match(String(sessoes.rows[0]!.pin_hash), /^[0-9a-f]{32}:[0-9a-f]{64}$/);
    const auditoria = await s.base.db.execute(sql`select * from auditoria_acessos`);
    assert.doesNotMatch(JSON.stringify([sessoes.rows, auditoria.rows, s.motivos]), /590371|204867/);
  });

  it('sessão anterior sem os campos novos continua a funcionar', async () => {
    const r = await s.base.db.execute(sql`select bloqueada, pin_hash, pin_falhas from sessoes`);
    assert.deepEqual(r.rows, [{ bloqueada: false, pin_hash: null, pin_falhas: 0 }]);
    assert.equal((await pedir('/api/estado')).status, 200);
  });

  it('sem sessão: bloquear, desbloquear e definir PIN respondem 401', async () => {
    await pedir('/api/sessao', { method: 'DELETE' });
    assert.equal((await bloquear()).status, 401);
    assert.equal((await desbloquear(PIN)).status, 401);
    assert.equal((await definirPin()).status, 401);
  });
});
