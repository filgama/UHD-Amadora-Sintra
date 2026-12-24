import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { eq } from 'drizzle-orm';
import { auditoriaAcessos, utilizadorGruposAd, utilizadores } from '../db/esquema';
import { ERRO_CREDENCIAIS } from '../auth/autenticador';
import { confirmarAmbiente } from '../estado/repositorio';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

describe('segurança da sessão e auditoria de autenticação', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste();
  });
  after(async () => {
    await s.terminar();
  });

  const acoes = async () => (await s.base.db.select().from(auditoriaAcessos)).map((l) => l.acao);
  const login = (identificador: string, palavraPasse = 'abcd') =>
    s.pedir('/api/sessao', { method: 'POST', json: { identificador, palavraPasse } });

  it('remover os grupos AD depois do login revoga a sessão (401, não 500)', async () => {
    const r = await login('41820');
    const { perfil } = await r.json();
    assert.equal((await s.pedir('/api/estado')).status, 200);
    await s.base.db.delete(utilizadorGruposAd).where(eq(utilizadorGruposAd.utilizadorId, perfil.id));
    for (const caminho of ['/api/estado', '/api/sessao']) {
      const rr = await s.pedir(caminho);
      assert.equal(rr.status, 401);
      assert.deepEqual(await rr.json(), { erro: 'sessao_expirada' });
    }
  });

  it('apagar o utilizador depois do login revoga a sessão (401, não 500)', async () => {
    const r = await login('30914');
    const { perfil } = await r.json();
    await s.base.db.delete(auditoriaAcessos).where(eq(auditoriaAcessos.utilizadorId, perfil.id));
    await s.base.db.delete(utilizadores).where(eq(utilizadores.id, perfil.id));
    const rr = await s.pedir('/api/estado');
    assert.equal(rr.status, 401);
    assert.deepEqual(await rr.json(), { erro: 'sessao_expirada' });
  });

  it('passadas 10 entradas falhadas responde 429 com a espera, mesmo com a palavra-passe certa', async () => {
    const outro = await iniciarServidorTeste();
    try {
      const tentar = (palavraPasse: string) => outro.pedir('/api/sessao', { method: 'POST', json: { identificador: '41820', palavraPasse } });
      for (let i = 0; i < 10; i++) assert.equal((await tentar('x')).status, 401);
      const r = await tentar('abcd');
      assert.equal(r.status, 429);
      assert.deepEqual(await r.json(), { erro: 'demasiadas_tentativas', detalhes: { minutosEspera: 15 } });
    } finally {
      await outro.terminar();
    }
  });

  it('a base de treino não arranca como real, nem a real como treino', async () => {
    const outro = await iniciarServidorTeste();
    try {
      await confirmarAmbiente(outro.base.db, false);
      await confirmarAmbiente(outro.base.db, false);
      await assert.rejects(confirmarAmbiente(outro.base.db, true), /é a real/);
    } finally {
      await outro.terminar();
    }
  });

  it('rotas /api não declaradas exigem sessão por omissão', async () => {
    const semSessao = await fetch(`${s.url}/api/qualquer-coisa`);
    assert.equal(semSessao.status, 401);
  });

  it('regista login_ok, login_falhado (com o identificador, sem palavra-passe) e logout', async () => {
    await s.base.db.delete(auditoriaAcessos);
    s.motivos.length = 0;
    assert.equal((await login('50211', 'segredo-xyz')).status, 200);
    assert.equal((await login('nao.existe', 'segredo-xyz')).status, 401);
    assert.equal((await s.pedir('/api/sessao', { method: 'DELETE' })).status, 204);
    const linhas = await s.base.db.select().from(auditoriaAcessos);
    assert.deepEqual(linhas.map((l) => l.acao).sort(), ['login_falhado', 'login_ok', 'logout']);
    const falhado = linhas.find((l) => l.acao === 'login_falhado')!;
    assert.equal(falhado.entidadeId, 'nao.existe');
    assert.equal(falhado.utilizadorId, null);
    assert.ok(!JSON.stringify(linhas).includes('segredo-xyz'));
    assert.ok(!(await acoes()).includes('leitura_estado'));
  });

  it('todas as falhas de credenciais devolvem a mesma mensagem e o motivo fica só no servidor', async () => {
    s.motivos.length = 0;
    const casos = [
      ['nao.existe', 'abcd'], // conta inexistente
      ['41820', 'abc'], // palavra-passe curta
      ['', 'abcd'], // identificador vazio
    ];
    for (const [id, pw] of casos) {
      const r = await login(id!, pw!);
      assert.equal(r.status, 401);
      assert.deepEqual(await r.json(), { erro: ERRO_CREDENCIAIS });
    }
    assert.equal(s.motivos.length, 3);
    assert.match(s.motivos[0]!, /conta_inexistente/);
    assert.match(s.motivos[1]!, /palavra_passe_curta/);
  });

  it('conta sem grupo autorizado devolve a mesma mensagem genérica', async () => {
    const [u] = await s.base.db.select().from(utilizadores).where(eq(utilizadores.numeroMecanografico, '21405'));
    await s.base.db.delete(utilizadorGruposAd).where(eq(utilizadorGruposAd.utilizadorId, u!.id));
    const r = await login('21405');
    assert.equal(r.status, 401);
    assert.deepEqual(await r.json(), { erro: ERRO_CREDENCIAIS });
    assert.ok(s.motivos.some((m) => m.includes('sem_grupo_autorizado')));
  });

  it('JSON malformado dá 400 e corpo demasiado grande dá 413', async () => {
    const mau = await fetch(`${s.url}/api/sessao`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{x' });
    assert.equal(mau.status, 400);
    const grande = await fetch(`${s.url}/api/sessao`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identificador: 'a'.repeat(1_100_000) }),
    });
    assert.equal(grande.status, 413);
    assert.deepEqual(await grande.json(), { erro: 'pedido_demasiado_grande' });
  });

  it('login falhado: identificador guardado e registado sem caracteres de controlo e truncado a 64', async () => {
    await s.base.db.delete(auditoriaAcessos);
    s.motivos.length = 0;
    const forjado = `conta\r\nlogin ok para 'admin'\u0000\t${'x'.repeat(200)}`;
    assert.equal((await login(forjado)).status, 401);
    const [falhado] = await s.base.db.select().from(auditoriaAcessos).where(eq(auditoriaAcessos.acao, 'login_falhado'));
    assert.ok(falhado);
    const guardado = falhado.entidadeId!;
    assert.ok(guardado.length <= 64, `comprimento ${guardado.length}`);
    assert.doesNotMatch(guardado, /[\u0000-\u001f\u007f]/);
    assert.ok(guardado.startsWith("conta login ok para 'admin'"));
    assert.equal(s.motivos.length, 1);
    assert.doesNotMatch(s.motivos[0]!, /[\u0000-\u001f\u007f]/);
    assert.ok(s.motivos[0]!.includes(guardado));
    assert.ok(!s.motivos[0]!.includes('x'.repeat(65)));
  });
});
