import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ErroApi,
  executarComando,
  gerarIdComando,
  iniciarSessao,
  obterEstado,
  obterSessao,
  terminarSessao,
} from './cliente';

interface Chamada {
  url: string;
  init: RequestInit;
}

const fetchOriginal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

function respostaJson(status: number, corpo: unknown): Response {
  return new Response(corpo === undefined ? null : JSON.stringify(corpo), {
    status,
    headers: corpo === undefined ? {} : { 'Content-Type': 'application/json' },
  });
}

function simularFetch(...respostas: Array<Response | Error>): Chamada[] {
  const chamadas: Chamada[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: String(url), init: init ?? {} });
    const r = respostas.shift();
    if (!r) throw new Error('fetch inesperado');
    if (r instanceof Error) throw r;
    return r;
  }) as typeof fetch;
  return chamadas;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('cliente da API', () => {
  it('executarComando: sucesso envia idComando uuid + entrada e devolve {estado, mensagem, dados}', async () => {
    const chamadas = simularFetch(respostaJson(200, { estado: { candidatos: [] }, mensagem: 'ok', dados: { n: 1 } }));
    const r = await executarComando<{ n: number }>('toggleEquipaAtiva', { equipaId: 'eq-a' });
    assert.deepEqual(r, { estado: { candidatos: [] }, mensagem: 'ok', dados: { n: 1 } });
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].url, '/api/comandos/toggleEquipaAtiva');
    assert.equal(chamadas[0].init.method, 'POST');
    assert.equal(chamadas[0].init.credentials, 'same-origin');
    assert.equal(new Headers(chamadas[0].init.headers).get('Content-Type'), 'application/json');
    const corpo = JSON.parse(String(chamadas[0].init.body));
    assert.match(corpo.idComando, UUID_RE);
    assert.deepEqual(corpo.entrada, { equipaId: 'eq-a' });
  });

  it('executarComando: reutiliza o idComando recebido (repetição após desbloqueio)', async () => {
    const chamadas = simularFetch(respostaJson(200, { estado: {} }));
    const id = gerarIdComando();
    await executarComando('gerarHL7', {}, id);
    assert.equal(JSON.parse(String(chamadas[0].init.body)).idComando, id);
  });

  it('executarComando: 409 → ErroApi com codigo do servidor', async () => {
    simularFetch(respostaJson(409, { erro: 'conflito_versao' }));
    await assert.rejects(executarComando('atualizarCandidato', { id: 'c1', versao: 1 }), (e: unknown) => {
      assert.ok(e instanceof ErroApi);
      assert.equal(e.estado, 409);
      assert.equal(e.codigo, 'conflito_versao');
      return true;
    });
  });

  it('executarComando: 400 → ErroApi com mensagem e detalhes', async () => {
    simularFetch(respostaJson(400, { erro: 'invalido', mensagem: 'Campo obrigatório.', detalhes: [{ path: ['x'] }] }));
    await assert.rejects(executarComando('submeterAvaliacaoUHD', {}), (e: unknown) => {
      assert.ok(e instanceof ErroApi);
      assert.equal(e.estado, 400);
      assert.equal(e.codigo, 'invalido');
      assert.equal(e.mensagem, 'Campo obrigatório.');
      assert.deepEqual(e.detalhes, [{ path: ['x'] }]);
      return true;
    });
  });

  it('executarComando: 401 → ErroApi 401 sessao_expirada', async () => {
    simularFetch(respostaJson(401, { erro: 'sessao_expirada' }));
    await assert.rejects(executarComando('gerarHL7', {}), (e: unknown) => {
      assert.ok(e instanceof ErroApi);
      assert.equal(e.estado, 401);
      assert.equal(e.codigo, 'sessao_expirada');
      return true;
    });
  });

  it('falha de rede → ErroApi codigo "rede" (estado 0)', async () => {
    simularFetch(new TypeError('Failed to fetch'));
    await assert.rejects(executarComando('gerarHL7', {}), (e: unknown) => {
      assert.ok(e instanceof ErroApi);
      assert.equal(e.codigo, 'rede');
      assert.equal(e.estado, 0);
      return true;
    });
  });

  it('gateway indisponível (502/503/504) também é "rede"', async () => {
    simularFetch(new Response('Bad Gateway', { status: 502 }));
    await assert.rejects(obterEstado(), (e: unknown) => e instanceof ErroApi && e.codigo === 'rede' && e.estado === 502);
  });

  it('resposta de erro sem JSON → ErroApi codigo "erro_http"', async () => {
    simularFetch(new Response('<html>oops</html>', { status: 500 }));
    await assert.rejects(obterEstado(), (e: unknown) => e instanceof ErroApi && e.codigo === 'erro_http' && e.estado === 500);
  });

  it('obterEstado: GET /api/estado', async () => {
    const chamadas = simularFetch(respostaJson(200, { candidatos: [1] }));
    assert.deepEqual(await obterEstado(), { candidatos: [1] });
    assert.equal(chamadas[0].url, '/api/estado');
    assert.equal(chamadas[0].init.method, 'GET');
    assert.equal(chamadas[0].init.credentials, 'same-origin');
  });

  it('obterEstado({auto:true}) marca a leitura automática; a leitura normal não', async () => {
    const chamadas = simularFetch(respostaJson(200, {}), respostaJson(200, {}));
    await obterEstado({ auto: true });
    await obterEstado();
    assert.equal(new Headers(chamadas[0].init.headers).get('X-UHD-Atualizacao'), 'auto');
    assert.equal(new Headers(chamadas[1].init.headers).get('X-UHD-Atualizacao'), null);
  });

  it('iniciarSessao: POST /api/sessao com credenciais; 401 → ErroApi com o erro do servidor', async () => {
    const chamadas = simularFetch(
      respostaJson(200, { perfil: { id: 'usr-enf' } }),
      respostaJson(401, { erro: 'Credenciais inválidas ou sem autorização.' }),
    );
    assert.deepEqual(await iniciarSessao('sofia', 'abcd'), { perfil: { id: 'usr-enf' } });
    assert.equal(chamadas[0].url, '/api/sessao');
    assert.equal(chamadas[0].init.method, 'POST');
    assert.deepEqual(JSON.parse(String(chamadas[0].init.body)), { identificador: 'sofia', palavraPasse: 'abcd' });
    await assert.rejects(iniciarSessao('x', 'yyyy'), (e: unknown) => {
      assert.ok(e instanceof ErroApi);
      assert.equal(e.estado, 401);
      assert.equal(e.codigo, 'Credenciais inválidas ou sem autorização.');
      return true;
    });
  });

  it('obterSessao: 401 → null; 200 → sessão', async () => {
    simularFetch(respostaJson(401, { erro: 'sessao_expirada' }), respostaJson(200, { perfil: { id: 'u' } }));
    assert.equal(await obterSessao(), null);
    assert.deepEqual(await obterSessao(), { perfil: { id: 'u' } });
  });

  it('terminarSessao: DELETE /api/sessao (204 sem corpo)', async () => {
    const chamadas = simularFetch(respostaJson(204, undefined));
    await terminarSessao();
    assert.equal(chamadas[0].url, '/api/sessao');
    assert.equal(chamadas[0].init.method, 'DELETE');
  });

  it('gerarIdComando: uuid v4 mesmo sem crypto.randomUUID (contexto não seguro)', () => {
    const original = globalThis.crypto.randomUUID;
    try {
      Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
      const id = gerarIdComando();
      assert.match(id, UUID_RE);
      assert.notEqual(id, gerarIdComando());
    } finally {
      Object.defineProperty(globalThis.crypto, 'randomUUID', { value: original, configurable: true });
    }
  });
});
