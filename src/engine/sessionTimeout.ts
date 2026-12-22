import type {
  ConfiguracaoIntegracaoIT,
  EstadoBloqueioSessao,
  PerfilUtilizador,
  PoliticaTimeoutResolvida,
  SessaoAD,
} from '../types/uhd';

export const PIN_TURNO_PILOTO = '2026';

export const LIMITES_TIMEOUT_SEGUROS = {
  clinicoMin: { min: 5, max: 120 },
  backofficeITMin: { min: 5, max: 60 },
  terrenoPinMin: { min: 5, max: 60 },
  avisoSeg: { min: 15, max: 180 },
} as const;

export const DEFAULTS_TIMEOUT_HOSPITALAR = {
  timeoutClinicoMinutos: 30,
  timeoutBackofficeITMinutos: 15,
  timeoutTerrenoPinMinutos: 15,
  avisoPreTimeoutSegundos: 60,
} as const;

export function resolverPoliticaTimeoutAtiva(
  perfil: PerfilUtilizador,
  modoTerrenoAtivo: boolean,
  config: Pick<
    ConfiguracaoIntegracaoIT,
    | 'timeoutClinicoMinutos'
    | 'timeoutBackofficeITMinutos'
    | 'timeoutTerrenoPinMinutos'
    | 'avisoPreTimeoutSegundos'
  >
): PoliticaTimeoutResolvida {
  const avisoSegundos =
    config.avisoPreTimeoutSegundos ?? DEFAULTS_TIMEOUT_HOSPITALAR.avisoPreTimeoutSegundos;

  if (modoTerrenoAtivo) {
    return {
      limiteMinutos:
        config.timeoutTerrenoPinMinutos ?? DEFAULTS_TIMEOUT_HOSPITALAR.timeoutTerrenoPinMinutos,
      avisoSegundos,
      metodoDesbloqueio: 'pin_terreno',
      motivoInatividade: 'inatividade_terreno',
      contextoLabel: 'Modo Terreno · Bloqueio PIN Local',
    };
  }

  if (perfil.role === 'informatica_it') {
    return {
      limiteMinutos:
        config.timeoutBackofficeITMinutos ??
        DEFAULTS_TIMEOUT_HOSPITALAR.timeoutBackofficeITMinutos,
      avisoSegundos,
      metodoDesbloqueio: 'ad_reauth',
      motivoInatividade: 'inatividade_it',
      contextoLabel: 'Backoffice IT · Sessão Privilegiada',
    };
  }

  return {
    limiteMinutos:
      config.timeoutClinicoMinutos ?? DEFAULTS_TIMEOUT_HOSPITALAR.timeoutClinicoMinutos,
    avisoSegundos,
    metodoDesbloqueio: 'ad_reauth',
    motivoInatividade: 'inatividade_clinica',
    contextoLabel: 'Aplicação clínica',
  };
}

export function avaliarEstadoInatividade(
  ultimaAtividadeMs: number,
  agoraMs: number,
  politica: PoliticaTimeoutResolvida
): {
  estado: EstadoBloqueioSessao;
  segundosRestantes: number;
  decorridoMs: number;
} {
  const decorridoMs = Math.max(0, agoraMs - ultimaAtividadeMs);
  const limiteMs = Math.max(60_000, politica.limiteMinutos * 60_000);
  const restanteMs = Math.max(0, limiteMs - decorridoMs);
  const segundosRestantes = Math.ceil(restanteMs / 1000);
  const avisoEfetivoSeg = Math.min(
    politica.avisoSegundos,
    Math.max(10, Math.floor((politica.limiteMinutos * 60) / 2))
  );

  if (restanteMs <= 0) {
    return {
      estado: 'bloqueada',
      segundosRestantes: 0,
      decorridoMs,
    };
  }

  if (segundosRestantes <= avisoEfetivoSeg) {
    return {
      estado: 'aviso',
      segundosRestantes,
      decorridoMs,
    };
  }

  return {
    estado: 'ativa',
    segundosRestantes,
    decorridoMs,
  };
}

export function formatarContagemRegressiva(segundosTotais: number): string {
  const clamped = Math.max(0, Math.floor(segundosTotais));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function validarPoliticaTimeoutIT(
  config: Partial<ConfiguracaoIntegracaoIT>
): string | null {
  const { clinicoMin, backofficeITMin, terrenoPinMin, avisoSeg } = LIMITES_TIMEOUT_SEGUROS;

  if (
    config.timeoutClinicoMinutos === undefined ||
    !Number.isFinite(config.timeoutClinicoMinutos) ||
    config.timeoutClinicoMinutos < clinicoMin.min ||
    config.timeoutClinicoMinutos > clinicoMin.max
  ) {
    return `O tempo de inatividade da aplicação clínica deve situar-se entre ${clinicoMin.min} e ${clinicoMin.max} minutos.`;
  }

  if (
    config.timeoutBackofficeITMinutos === undefined ||
    !Number.isFinite(config.timeoutBackofficeITMinutos) ||
    config.timeoutBackofficeITMinutos < backofficeITMin.min ||
    config.timeoutBackofficeITMinutos > backofficeITMin.max
  ) {
    return `O timeout do Backoffice IT deve situar-se entre ${backofficeITMin.min} e ${backofficeITMin.max} minutos.`;
  }

  if (
    config.timeoutTerrenoPinMinutos === undefined ||
    !Number.isFinite(config.timeoutTerrenoPinMinutos) ||
    config.timeoutTerrenoPinMinutos < terrenoPinMin.min ||
    config.timeoutTerrenoPinMinutos > terrenoPinMin.max
  ) {
    return `O bloqueio por PIN no Modo Terreno deve situar-se entre ${terrenoPinMin.min} e ${terrenoPinMin.max} minutos.`;
  }

  if (
    config.avisoPreTimeoutSegundos === undefined ||
    !Number.isFinite(config.avisoPreTimeoutSegundos) ||
    config.avisoPreTimeoutSegundos < avisoSeg.min ||
    config.avisoPreTimeoutSegundos > avisoSeg.max
  ) {
    return `A janela de aviso prévio deve situar-se entre ${avisoSeg.min} e ${avisoSeg.max} segundos.`;
  }

  return null;
}

export function validarPinTerreno(pin: string): { ok: boolean; erro?: string } {
  const limpo = pin.trim();
  if (!/^\d{4,6}$/.test(limpo)) {
    return {
      ok: false,
      erro: 'Introduza o PIN numérico de turno (4 dígitos, ex: 2026 no ambiente piloto).',
    };
  }
  if (limpo !== PIN_TURNO_PILOTO) {
    return {
      ok: false,
      erro: 'PIN local incorreto. Verifique o código de turno (piloto: 2026) ou termine sessão.',
    };
  }
  return { ok: true };
}

export function validarReautenticacaoSessao(
  perfilAtual: PerfilUtilizador,
  palavraPasse: string,
  metodo: SessaoAD['metodoAuth']
): { ok: boolean; erro?: string } {
  if (metodo === 'AD_SSO_OIDC') {
    return { ok: true };
  }
  if (palavraPasse.trim().length < 4) {
    return {
      ok: false,
      erro: `Introduza a palavra-passe de domínio de ${perfilAtual.upn} (mínimo 4 caracteres no ambiente piloto).`,
    };
  }
  return { ok: true };
}
