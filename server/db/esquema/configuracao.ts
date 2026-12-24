import { boolean, check, integer, pgTable, text } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { utilizadores } from './acesso';
import { colunasAuditoria } from './comum';

// Limites espelham LIMITES_TIMEOUT_SEGUROS / LIMITES_SYNC_HOSPITALAR e validarConfiguracaoIT (src/engine).
export const configuracaoIt = pgTable(
  'configuracao_it',
  {
    id: integer('id').primaryKey(),
    dominioAd: text('dominio_ad').notNull(),
    endpointAd: text('endpoint_ad').notNull(),
    grupoAdDirecaoClinica: text('grupo_ad_direcao_clinica').notNull(),
    grupoAdInformaticaIt: text('grupo_ad_informatica_it').notNull(),
    endpointMirthMllp: text('endpoint_mirth_mllp').notNull(),
    endpointMotorRotas: text('endpoint_motor_rotas').notNull(),
    endpointGeocoderPhoton: text('endpoint_geocoder_photon').notNull(),
    raioGeofenceMetros: integer('raio_geofence_metros').notNull(),
    retencaoCacheHoras: integer('retencao_cache_horas').notNull(),
    timeoutClinicoMinutos: integer('timeout_clinico_minutos').notNull(),
    timeoutBackofficeItMinutos: integer('timeout_backoffice_it_minutos').notNull(),
    timeoutTerrenoPinMinutos: integer('timeout_terreno_pin_minutos').notNull(),
    avisoPreTimeoutSegundos: integer('aviso_pre_timeout_segundos').notNull(),
    endpointHealthRedeHff: text('endpoint_health_rede_hff').notNull(),
    raioGeofenceHospitalMetros: integer('raio_geofence_hospital_metros').notNull(),
    intervaloCheckRedeSegundos: integer('intervalo_check_rede_segundos').notNull(),
    sincronizacaoAutomaticaRedeHff: boolean('sincronizacao_automatica_rede_hff').notNull(),
    telefoneCoordenacao: text('telefone_coordenacao').notNull().default(''),
    // Rótulos de apresentação do domínio (`atualizadoPor`/`atualizadoEm` são texto livre);
    // distintos das colunas de auditoria `atualizado_por` (FK) e `atualizado_em` (instante).
    atualizadoPorRotulo: text('atualizado_por_rotulo').notNull(),
    atualizadoEmRotulo: text('atualizado_em_rotulo').notNull(),
    ...colunasAuditoria(() => utilizadores.id),
  },
  (t) => [
    check('configuracao_it_linha_unica', sql`${t.id} = 1`),
    check('configuracao_it_dominio_ad', sql`length(trim(${t.dominioAd})) > 0`),
    check('configuracao_it_endpoint_ad', sql`length(trim(${t.endpointAd})) > 0`),
    check('configuracao_it_endpoint_mirth', sql`length(trim(${t.endpointMirthMllp})) > 0`),
    check('configuracao_it_endpoint_rotas', sql`length(trim(${t.endpointMotorRotas})) > 0`),
    check('configuracao_it_endpoint_health', sql`length(trim(${t.endpointHealthRedeHff})) > 0`),
    check('configuracao_it_raio_geofence', sql`${t.raioGeofenceMetros} between 50 and 500`),
    check('configuracao_it_retencao_cache', sql`${t.retencaoCacheHoras} between 1 and 72`),
    check('configuracao_it_timeout_clinico', sql`${t.timeoutClinicoMinutos} between 5 and 120`),
    check('configuracao_it_timeout_backoffice', sql`${t.timeoutBackofficeItMinutos} between 5 and 60`),
    check('configuracao_it_timeout_terreno', sql`${t.timeoutTerrenoPinMinutos} between 5 and 60`),
    check('configuracao_it_aviso_timeout', sql`${t.avisoPreTimeoutSegundos} between 15 and 180`),
    check('configuracao_it_raio_hospital', sql`${t.raioGeofenceHospitalMetros} between 100 and 1000`),
    check('configuracao_it_intervalo_rede', sql`${t.intervaloCheckRedeSegundos} between 10 and 300`),
  ]
);
