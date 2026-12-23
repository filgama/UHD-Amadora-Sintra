import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { and, eq } from 'drizzle-orm';
import type { ResultadoMetricas } from '../../shared/metricas';
import { auditoriaAcessos } from '../db/esquema';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

type Pedir = (caminho: string, init?: RequestInit & { json?: unknown }) => Promise<Response>;

async function cliente(s: ServidorTeste, identificador: string): Promise<Pedir> {
  let cookie = '';
  const pedir: Pedir = async (caminho, { json, ...init } = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    if (json !== undefined) headers.set('content-type', 'application/json');
    const r = await fetch(s.url + caminho, { ...init, headers, body: json !== undefined ? JSON.stringify(json) : init.body });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0]!;
    return r;
  };
  const r = await pedir('/api/sessao', { method: 'POST', json: { identificador, palavraPasse: 'abcd' } });
  assert.equal(r.status, 200);
  return pedir;
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

describe('GET /api/metricas', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste();
  });
  after(async () => {
    await s.terminar();
  });

  for (const [papel, id] of [['enfermeiro', '41820'], ['médico', '30914'], ['direção', '21405']] as const) {
    it(`${papel} recebe 200 com 3 secções e 2 formulários`, async () => {
      const pedir = await cliente(s, id);
      const r = await pedir('/api/metricas?ano=2026&mes=4');
      assert.equal(r.status, 200);
      const m = (await r.json()) as ResultadoMetricas;
      assert.equal(m.ano, 2026);
      assert.equal(m.mes, 4);
      assert.equal(m.seccoes.length, 3);
      assert.equal(m.formularios.length, 2);
    });
  }

  it('IT recebe 403 proibido', async () => {
    const pedir = await cliente(s, '50211');
    const antes = (await s.base.pool.query('select count(*)::int n from auditoria_acessos')).rows[0].n as number;
    for (const c of ['/api/metricas?ano=2026&mes=4', '/api/metricas.xlsx?ano=2026&mes=4']) {
      const r = await pedir(c);
      assert.equal(r.status, 403);
      assert.deepEqual(await r.json(), { erro: 'proibido' });
    }
    const depois = (await s.base.pool.query('select count(*)::int n from auditoria_acessos')).rows[0].n as number;
    assert.equal(depois, antes, 'IT não escreve linhas de auditoria de métricas');
  });

  it('POST /api/metricas cai no 404', async () => {
    const pedir = await cliente(s, '41820');
    const r = await pedir('/api/metricas?ano=2026&mes=4', { method: 'POST', json: {} });
    assert.equal(r.status, 404);
  });

  it('sem sessão recebe 401', async () => {
    assert.equal((await fetch(s.url + '/api/metricas?ano=2026&mes=4')).status, 401);
    assert.equal((await fetch(s.url + '/api/metricas.xlsx?ano=2026&mes=4')).status, 401);
  });

  it('parâmetros inválidos dão 400', async () => {
    const pedir = await cliente(s, '41820');
    for (const q of ['ano=2026&mes=13', 'ano=2026&mes=0', 'ano=1999&mes=1', 'ano=2101&mes=1', 'ano=abc&mes=1', 'ano=2026', 'ano=2026.5&mes=1', 'ano=0x7E8&mes=4', 'ano=2.026e3&mes=4', 'ano=2026&mes=%2B4', 'ano=2026&mes=4&mes=5', '']) {
      for (const base of ['/api/metricas', '/api/metricas.xlsx']) {
        const r = await pedir(`${base}?${q}`);
        assert.equal(r.status, 400, `${base}?${q}`);
        assert.deepEqual(await r.json(), { erro: 'pedido_invalido' });
      }
    }
  });

  it('GET regista leitura_metricas', async () => {
    const pedir = await cliente(s, '41820');
    await pedir('/api/metricas?ano=2026&mes=4');
    const linhas = await s.base.db.select().from(auditoriaAcessos).where(and(eq(auditoriaAcessos.acao, 'leitura_metricas'), eq(auditoriaAcessos.entidadeId, '2026-04')));
    assert.ok(linhas.length >= 1);
    assert.equal(linhas[0]!.entidade, 'metricas');
  });

  it('xlsx: 200, content-type xlsx, regista exportar_metricas com entidadeId 2026-04', async () => {
    const pedir = await cliente(s, '21405');
    const r = await pedir('/api/metricas.xlsx?ano=2026&mes=4');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), XLSX);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.match(r.headers.get('content-disposition') ?? '', /attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''/);
    const corpo = Buffer.from(await r.arrayBuffer());
    assert.equal(corpo.subarray(0, 2).toString(), 'PK');
    const linhas = await s.base.db.select().from(auditoriaAcessos).where(eq(auditoriaAcessos.acao, 'exportar_metricas'));
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0]!.entidadeId, '2026-04');
  });
});
