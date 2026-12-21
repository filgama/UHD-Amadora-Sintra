import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { and, eq } from 'drizzle-orm';
import type { RegistoSinais } from '../../shared/sinaisVitais';
import { auditoriaAcessos, episodiosUhd, sinaisVitais } from '../db/esquema';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

const caminho = (id: string) => `/api/episodios/${id}/sinais-vitais`;
const MINUTO = 60_000;
const INICIO = Date.parse('2026-12-01T08:00:00Z');

describe('GET /api/episodios/:id/sinais-vitais', () => {
  let s: ServidorTeste;
  let episodio: { id: string; doenteId: string };
  let outro: { id: string; doenteId: string };
  let vazio: { id: string; doenteId: string };

  const entrar = async (identificador: string) => {
    const r = await s.pedir('/api/sessao', { method: 'POST', json: { identificador, palavraPasse: 'abcd' } });
    assert.equal(r.status, 200);
  };
  const linha = (dono: { id: string; doenteId: string }, minuto: number, fc: number) => ({
    doenteId: dono.doenteId,
    episodioId: dono.id,
    pas: 120,
    pad: 70,
    fc,
    spo2: 97,
    temp: 36.5,
    registadoEmRotulo: 'x',
    registadoEm: new Date(INICIO + minuto * MINUTO),
  });
  const auditorias = (id: string) =>
    s.base.db
      .select()
      .from(auditoriaAcessos)
      .where(and(eq(auditoriaAcessos.acao, 'leitura_sinais_vitais'), eq(auditoriaAcessos.entidadeId, id)));

  before(async () => {
    s = await iniciarServidorTeste();
    const eps = await s.base.db.select({ id: episodiosUhd.id, doenteId: episodiosUhd.doenteId }).from(episodiosUhd).limit(3);
    [episodio, outro, vazio] = eps as [typeof episodio, typeof episodio, typeof episodio];
    for (const e of eps) await s.base.db.delete(sinaisVitais).where(eq(sinaisVitais.episodioId, e.id));
  });
  after(async () => {
    await s.terminar();
  });

  it('sem sessão recebe 401', async () => {
    assert.equal((await fetch(s.url + caminho(episodio.id))).status, 401);
  });

  it('IT recebe 403 e não fica auditoria de leitura', async () => {
    await entrar('50211');
    const r = await s.pedir(caminho(episodio.id));
    assert.equal(r.status, 403);
    assert.deepEqual(await r.json(), { erro: 'proibido' });
    assert.equal((await auditorias(episodio.id)).length, 0);
  });

  it('episódio inexistente ou id inválido recebe 404', async () => {
    await entrar('41820');
    for (const id of ['ep-nao-existe', 'ep%00']) {
      const r = await s.pedir(caminho(id));
      assert.equal(r.status, 404, id);
      assert.deepEqual(await r.json(), { erro: 'nao_encontrado' });
    }
    assert.equal((await auditorias('ep-nao-existe')).length, 0);
  });

  it('episódio sem registos devolve lista vazia', async () => {
    await entrar('30914');
    const r = await s.pedir(caminho(vazio.id));
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { registos: [] });
  });

  it('devolve por ordem cronológica, só do episódio, sem cache e com auditoria', async () => {
    await s.base.db.insert(sinaisVitais).values([
      { ...linha(episodio, 10, 82), lactato: 1.4, pcr: 12 },
      linha(episodio, 0, 80),
      linha(episodio, 10, 83), // mesmo instante: desempata a ordem de inserção
      linha(episodio, 5, 81),
    ]);
    await s.base.db.insert(sinaisVitais).values(linha(outro, 7, 99));
    await entrar('21405');
    const r = await s.pedir(caminho(episodio.id));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const { registos } = (await r.json()) as { registos: RegistoSinais[] };
    assert.deepEqual(registos.map((x) => x.fc), [80, 81, 82, 83]);
    assert.deepEqual(registos[0], { registadoEm: '2026-12-01T08:00:00.000Z', pas: 120, pad: 70, fc: 80, spo2: 97, temp: 36.5 });
    assert.equal(registos[2]!.lactato, 1.4);
    assert.equal(registos[2]!.pcr, 12);
    const a = await auditorias(episodio.id);
    assert.equal(a.length, 1);
    assert.equal(a[0]!.entidade, 'episodio');
    assert.ok(a[0]!.utilizadorId);
  });

  it('com mais de 200 registos devolve os 200 mais recentes', async () => {
    await s.base.db.delete(sinaisVitais).where(eq(sinaisVitais.episodioId, episodio.id));
    await s.base.db.insert(sinaisVitais).values(Array.from({ length: 205 }, (_, i) => linha(episodio, i, 80)));
    await entrar('41820');
    const r = await s.pedir(caminho(episodio.id));
    const { registos } = (await r.json()) as { registos: RegistoSinais[] };
    assert.equal(registos.length, 200);
    assert.equal(registos[0]!.registadoEm, new Date(INICIO + 5 * MINUTO).toISOString());
    assert.equal(registos[199]!.registadoEm, new Date(INICIO + 204 * MINUTO).toISOString());
  });
});
