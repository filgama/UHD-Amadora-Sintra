import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { versaoBasePrescricaoTerreno } from './versaoPrescricaoTerreno';

describe('versaoBasePrescricaoTerreno', () => {
  it('fora do modo demo usa sempre a versão atual da prescrição (sem conflitos simulados)', () => {
    for (const rede of ['rede_hospital_hff', '4g_rua', 'offline'] as const) {
      assert.equal(versaoBasePrescricaoTerreno(3, rede, false), 3, rede);
    }
  });

  it('em modo demo, fora da rede HFF, simula a versão em cache (versão − 1, mínimo 1)', () => {
    assert.equal(versaoBasePrescricaoTerreno(3, '4g_rua', true), 2);
    assert.equal(versaoBasePrescricaoTerreno(1, '4g_rua', true), 1);
    assert.equal(versaoBasePrescricaoTerreno(3, 'rede_hospital_hff', true), 3);
  });
});
