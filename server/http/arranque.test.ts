import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { EstadoDominio } from '../../shared/estado';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

describe('arranque com SEED_DEMO=false numa base vazia', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste({ seedDemo: false });
  });
  after(async () => {
    await s.terminar();
  });

  it('login funciona, estado sem dados clínicos, configuração IT gravável', async () => {
    const login = await s.pedir('/api/sessao', { method: 'POST', json: { identificador: '50211', palavraPasse: 'abcd' } });
    assert.equal(login.status, 200);
    const estado = (await (await s.pedir('/api/estado')).json()) as EstadoDominio;
    assert.equal(estado.episodios.length, 0);
    assert.equal(estado.candidatos.length, 0);
    assert.ok(estado.politicaElegibilidade.policyId);
    const r = await s.pedir('/api/comandos/guardarConfiguracaoIT', {
      method: 'POST',
      json: { idComando: randomUUID(), entrada: { ...estado.configuracaoIT, raioGeofenceMetros: 150 } },
    });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).estado.configuracaoIT.raioGeofenceMetros, 150);
  });
});
