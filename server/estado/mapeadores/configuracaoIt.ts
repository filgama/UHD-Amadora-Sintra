import { and, eq, sql } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import { configuracaoIt } from '../../db/esquema';
import type { ConfiguracaoIntegracaoIT } from '../../../src/types/uhd';
import { ConflitoVersaoError, type ContextoGravacao } from '../erros';

type Linha = typeof configuracaoIt.$inferSelect;
const ID_UNICO = 1;

function paraLinha(c: ConfiguracaoIntegracaoIT) {
  return {
    dominioAd: c.dominioAD,
    endpointAd: c.endpointAD,
    grupoAdDirecaoClinica: c.grupoADDirecaoClinica,
    grupoAdInformaticaIt: c.grupoADInformaticaIT,
    endpointMirthMllp: c.endpointMirthMLLP,
    endpointMotorRotas: c.endpointMotorRotas,
    endpointGeocoderPhoton: c.endpointGeocoderPhoton,
    raioGeofenceMetros: c.raioGeofenceMetros,
    retencaoCacheHoras: c.retencaoCacheHoras,
    timeoutClinicoMinutos: c.timeoutClinicoMinutos,
    timeoutBackofficeItMinutos: c.timeoutBackofficeITMinutos,
    timeoutTerrenoPinMinutos: c.timeoutTerrenoPinMinutos,
    avisoPreTimeoutSegundos: c.avisoPreTimeoutSegundos,
    endpointHealthRedeHff: c.endpointHealthRedeHFF,
    raioGeofenceHospitalMetros: c.raioGeofenceHospitalMetros,
    intervaloCheckRedeSegundos: c.intervaloCheckRedeSegundos,
    sincronizacaoAutomaticaRedeHff: c.sincronizacaoAutomaticaRedeHFF,
    telefoneCoordenacao: c.telefoneCoordenacao,
    atualizadoPorRotulo: c.atualizadoPor,
    atualizadoEmRotulo: c.atualizadoEm,
  };
}

function paraDominio(l: Linha): ConfiguracaoIntegracaoIT {
  return {
    versao: l.versao,
    dominioAD: l.dominioAd,
    endpointAD: l.endpointAd,
    grupoADDirecaoClinica: l.grupoAdDirecaoClinica,
    grupoADInformaticaIT: l.grupoAdInformaticaIt,
    endpointMirthMLLP: l.endpointMirthMllp,
    endpointMotorRotas: l.endpointMotorRotas,
    endpointGeocoderPhoton: l.endpointGeocoderPhoton,
    raioGeofenceMetros: l.raioGeofenceMetros,
    retencaoCacheHoras: l.retencaoCacheHoras,
    timeoutClinicoMinutos: l.timeoutClinicoMinutos,
    timeoutBackofficeITMinutos: l.timeoutBackofficeItMinutos,
    timeoutTerrenoPinMinutos: l.timeoutTerrenoPinMinutos,
    avisoPreTimeoutSegundos: l.avisoPreTimeoutSegundos,
    endpointHealthRedeHFF: l.endpointHealthRedeHff,
    raioGeofenceHospitalMetros: l.raioGeofenceHospitalMetros,
    intervaloCheckRedeSegundos: l.intervaloCheckRedeSegundos,
    sincronizacaoAutomaticaRedeHFF: l.sincronizacaoAutomaticaRedeHff,
    telefoneCoordenacao: l.telefoneCoordenacao,
    atualizadoPor: l.atualizadoPorRotulo,
    atualizadoEm: l.atualizadoEmRotulo,
  };
}

/** Devolve a configuração (com `versao`) ou `null` se ainda não foi gravada. */
export async function carregarConfiguracaoIT(tx: Tx): Promise<ConfiguracaoIntegracaoIT | null> {
  const [linha] = await tx.select().from(configuracaoIt).where(eq(configuracaoIt.id, ID_UNICO));
  return linha ? paraDominio(linha) : null;
}

export async function gravarConfiguracaoIT(
  tx: Tx,
  antes: ConfiguracaoIntegracaoIT | undefined,
  depois: ConfiguracaoIntegracaoIT | undefined,
  ctx: ContextoGravacao
): Promise<void> {
  if (!depois) {
    if (antes) await tx.delete(configuracaoIt).where(eq(configuracaoIt.id, ID_UNICO));
    return;
  }
  if (!antes) {
    await tx.insert(configuracaoIt).values({
      id: ID_UNICO,
      ...paraLinha(depois),
      criadoEm: ctx.agora,
      atualizadoEm: ctx.agora,
      criadoPor: ctx.utilizadorId,
      atualizadoPor: ctx.utilizadorId,
    });
    return;
  }
  if (antes.versao === undefined) {
    throw new Error('gravarConfiguracaoIT: `antes` tem de incluir `versao`.');
  }
  const atualizadas = await tx
    .update(configuracaoIt)
    .set({
      ...paraLinha(depois),
      versao: sql`${configuracaoIt.versao} + 1`,
      atualizadoEm: ctx.agora,
      atualizadoPor: ctx.utilizadorId,
    })
    .where(and(eq(configuracaoIt.id, ID_UNICO), eq(configuracaoIt.versao, antes.versao)))
    .returning({ id: configuracaoIt.id });
  if (atualizadas.length === 0) {
    throw new ConflitoVersaoError('configuracao_it', String(ID_UNICO));
  }
}
