import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { LABELS_PROCEDIMENTO } from '../../../src/engine/clinicalOps';
import { CONFIG_INTEGRACAO_IT_BASE } from '../../../src/engine/policyPermissions';
import {
  LABELS_MOTIVO_INCUMPRIMENTO_HFF,
  ORDEM_MOTIVOS_INCUMPRIMENTO_HFF,
} from '../../../src/engine/uhdAssessment';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE, semVersao } from '../testeUtil';
import { carregarConfiguracaoIT, gravarConfiguracaoIT } from './configuracaoIt';

const ctx = { utilizadorId: null, agora: AGORA_TESTE };

async function inserirDireto(
  bd: Awaited<ReturnType<typeof criarBaseTeste>>,
  id: number,
  raio: number
) {
  const c = CONFIG_INTEGRACAO_IT_BASE;
  await bd.pool.query(
    `insert into configuracao_it (id, dominio_ad, endpoint_ad, grupo_ad_direcao_clinica, grupo_ad_informatica_it,
       endpoint_mirth_mllp, endpoint_motor_rotas, endpoint_geocoder_photon, raio_geofence_metros, retencao_cache_horas,
       timeout_clinico_minutos, timeout_backoffice_it_minutos, timeout_terreno_pin_minutos, aviso_pre_timeout_segundos,
       endpoint_health_rede_hff, raio_geofence_hospital_metros, intervalo_check_rede_segundos,
       sincronizacao_automatica_rede_hff, atualizado_por_rotulo, atualizado_em_rotulo)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
    [id, c.dominioAD, c.endpointAD, c.grupoADDirecaoClinica, c.grupoADInformaticaIT, c.endpointMirthMLLP,
     c.endpointMotorRotas, c.endpointGeocoderPhoton, raio, c.retencaoCacheHoras, c.timeoutClinicoMinutos,
     c.timeoutBackofficeITMinutos, c.timeoutTerrenoPinMinutos, c.avisoPreTimeoutSegundos, c.endpointHealthRedeHFF,
     c.raioGeofenceHospitalMetros, c.intervaloCheckRedeSegundos, c.sincronizacaoAutomaticaRedeHFF,
     c.atualizadoPor, c.atualizadoEm]
  );
}

test('configuracaoIt: seed grava e carrega sem perdas', async () => {
  const bd = await criarBaseTeste();
  try {
    assert.equal(await carregarConfiguracaoIT(bd.db), null);
    await gravarConfiguracaoIT(bd.db, undefined, CONFIG_INTEGRACAO_IT_BASE, ctx);
    const carregada = await carregarConfiguracaoIT(bd.db);
    assert.equal(carregada?.versao, 1);
    assert.deepEqual(semVersao(carregada), CONFIG_INTEGRACAO_IT_BASE);
  } finally {
    await bd.terminar();
  }
});

test('configuracaoIt: update incrementa a versão; versão antiga lança ConflitoVersaoError', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarConfiguracaoIT(bd.db, undefined, CONFIG_INTEGRACAO_IT_BASE, ctx);
    const v1 = (await carregarConfiguracaoIT(bd.db))!;
    await gravarConfiguracaoIT(bd.db, v1, { ...v1, raioGeofenceMetros: 200 }, ctx);
    const v2 = (await carregarConfiguracaoIT(bd.db))!;
    assert.equal(v2.versao, 2);
    assert.equal(v2.raioGeofenceMetros, 200);
    await assert.rejects(
      gravarConfiguracaoIT(bd.db, v1, { ...v1, raioGeofenceMetros: 210 }, ctx),
      ConflitoVersaoError
    );
    assert.equal((await carregarConfiguracaoIT(bd.db))!.raioGeofenceMetros, 200);
  } finally {
    await bd.terminar();
  }
});

test('configuracaoIt: CHECK rejeita raio_geofence_metros fora dos limites (23514)', async () => {
  const bd = await criarBaseTeste();
  try {
    for (const raio of [49, 501]) {
      await assert.rejects(inserirDireto(bd, 1, raio), (e: { code?: string }) => e.code === '23514');
    }
    await inserirDireto(bd, 1, 50);
  } finally {
    await bd.terminar();
  }
});

test('configuracaoIt: segunda linha falha (23514)', async () => {
  const bd = await criarBaseTeste();
  try {
    await inserirDireto(bd, 1, 180);
    await assert.rejects(inserirDireto(bd, 2, 180), (e: { code?: string }) => e.code === '23514');
  } finally {
    await bd.terminar();
  }
});

test('catálogos: motivos de incumprimento e tipos de procedimento vêm da migração', async () => {
  const bd = await criarBaseTeste();
  try {
    const m = await bd.db.execute(sql`select codigo, descricao, ordem from motivos_incumprimento order by ordem`);
    assert.deepEqual(
      m.rows.map((r) => [r.codigo, r.descricao, r.ordem]),
      ORDEM_MOTIVOS_INCUMPRIMENTO_HFF.map((c, i) => [c, LABELS_MOTIVO_INCUMPRIMENTO_HFF[c], i + 1])
    );
    const p = await bd.db.execute(sql`select codigo, descricao from tipos_procedimento order by codigo collate "C"`);
    assert.deepEqual(
      p.rows.map((r) => [r.codigo, r.descricao]),
      Object.entries(LABELS_PROCEDIMENTO).sort(([a], [b]) => (a < b ? -1 : 1))
    );
  } finally {
    await bd.terminar();
  }
});
