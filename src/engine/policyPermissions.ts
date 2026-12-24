import type {
  ConfiguracaoIntegracaoIT,
  CriterioElegibilidade,
  EntradaAuditoriaPolitica,
  PerfilUtilizador,
  PoliticaElegibilidade,
  RoleUtilizador,
  SessaoAD,
} from '../types/uhd';
import {
  DEFAULTS_TIMEOUT_HOSPITALAR,
  validarPoliticaTimeoutIT,
} from './sessionTimeout';
import {
  DEFAULTS_SYNC_HOSPITALAR,
  validarConfiguracaoSyncHFF,
} from './hospitalSync';

export const DOMINIO_AD_HOSPITAL = 'ULSAS.MIN-SAUDE.PT';

export const GRUPOS_AD_RBAC = {
  enfermagem: 'CN=UHD_Enfermagem,OU=UHD,DC=ulsas,DC=local',
  medicina: 'CN=UHD_Medicina,OU=UHD,DC=ulsas,DC=local',
  direcaoClinica: 'CN=UHD_Direcao_Clinica,OU=UHD,DC=ulsas,DC=local',
  informaticaIT: 'CN=ULS_Informatica_IT,OU=SSI,DC=ulsas,DC=local',
} as const;

export const PERFIS_PILOTO: PerfilUtilizador[] = [
  {
    id: 'usr-enf',
    nome: 'Enf.ª Sofia Antunes',
    cargo: 'Enfermeira Especialista UHD',
    upn: 'sofia.antunes@ulsas.min-saude.pt',
    samAccountName: 'ULSAS\\sofia.antunes',
    numeroMecanografico: '41820',
    gruposAD: [GRUPOS_AD_RBAC.enfermagem],
    role: 'enfermeiro_uhd',
    podeEditarPolitica: false,
    podeAcederBackoffice: false,
  },
  {
    id: 'usr-med',
    nome: 'Dr. Tiago Mendes',
    cargo: 'Médico Assistente UHD',
    upn: 'tiago.mendes@ulsas.min-saude.pt',
    samAccountName: 'ULSAS\\tiago.mendes',
    numeroMecanografico: '30914',
    gruposAD: [GRUPOS_AD_RBAC.medicina],
    role: 'medico_uhd',
    podeEditarPolitica: false,
    podeAcederBackoffice: false,
  },
  {
    id: 'usr-dir',
    nome: 'Dra. Helena Vasconcelos',
    cargo: 'Direção Clínica UHD · Administração de Critérios',
    upn: 'helena.vasconcelos@ulsas.min-saude.pt',
    samAccountName: 'ULSAS\\helena.vasconcelos',
    numeroMecanografico: '21405',
    gruposAD: [GRUPOS_AD_RBAC.medicina, GRUPOS_AD_RBAC.direcaoClinica],
    role: 'direcao_clinica',
    podeEditarPolitica: true,
    podeAcederBackoffice: false,
  },
  {
    id: 'usr-it',
    nome: 'Eng. Rui Cardoso',
    cargo: 'Informática Hospitalar (IT) · Backoffice & Integrações',
    upn: 'rui.cardoso@ulsas.min-saude.pt',
    samAccountName: 'ULSAS\\rui.cardoso',
    numeroMecanografico: '50211',
    gruposAD: [GRUPOS_AD_RBAC.informaticaIT],
    role: 'informatica_it',
    podeEditarPolitica: false,
    podeAcederBackoffice: true,
  },
];

export const CONFIG_INTEGRACAO_IT_BASE: ConfiguracaoIntegracaoIT = {
  dominioAD: DOMINIO_AD_HOSPITAL,
  endpointAD: 'ldaps://dc01.ulsas.local:636 (OIDC / ADFS SSO)',
  grupoADDirecaoClinica: GRUPOS_AD_RBAC.direcaoClinica,
  grupoADInformaticaIT: GRUPOS_AD_RBAC.informaticaIT,
  endpointMirthMLLP: 'mllp://mirth-hff.ulsas.local:6661',
  endpointMotorRotas: 'http://vroom-osrm.ulsas.local:3001',
  endpointGeocoderPhoton: 'http://photon-osm.ulsas.local:2322',
  raioGeofenceMetros: 180,
  retencaoCacheHoras: 24,
  ...DEFAULTS_TIMEOUT_HOSPITALAR,
  ...DEFAULTS_SYNC_HOSPITALAR,
  telefoneCoordenacao: '',
  atualizadoPor: 'Eng. Rui Cardoso (IT)',
  atualizadoEm: 'Configuração base piloto',
};

export function resolverRBACPorGruposAD(
  gruposAD: string[],
  config: Pick<ConfiguracaoIntegracaoIT, 'grupoADDirecaoClinica' | 'grupoADInformaticaIT'> = CONFIG_INTEGRACAO_IT_BASE
): {
  role: RoleUtilizador;
  podeEditarPolitica: boolean;
  podeAcederBackoffice: boolean;
  autorizado: boolean;
} {
  const normalizados = new Set(gruposAD.map((g) => g.trim().toLowerCase()));

  if (normalizados.has(config.grupoADInformaticaIT.trim().toLowerCase())) {
    return {
      role: 'informatica_it',
      podeEditarPolitica: false,
      podeAcederBackoffice: true,
      autorizado: true,
    };
  }

  if (normalizados.has(config.grupoADDirecaoClinica.trim().toLowerCase())) {
    return {
      role: 'direcao_clinica',
      podeEditarPolitica: true,
      podeAcederBackoffice: false,
      autorizado: true,
    };
  }

  if (normalizados.has(GRUPOS_AD_RBAC.medicina.toLowerCase())) {
    return {
      role: 'medico_uhd',
      podeEditarPolitica: false,
      podeAcederBackoffice: false,
      autorizado: true,
    };
  }

  if (normalizados.has(GRUPOS_AD_RBAC.enfermagem.toLowerCase())) {
    return {
      role: 'enfermeiro_uhd',
      podeEditarPolitica: false,
      podeAcederBackoffice: false,
      autorizado: true,
    };
  }

  return {
    role: 'enfermeiro_uhd',
    podeEditarPolitica: false,
    podeAcederBackoffice: false,
    autorizado: false,
  };
}

export function autenticarUtilizadorAD(
  identificador: string,
  palavraPasse: string,
  metodo: SessaoAD['metodoAuth'] = 'AD_CREDENCIAL_DOMINIO',
  config: ConfiguracaoIntegracaoIT = CONFIG_INTEGRACAO_IT_BASE
): { ok: true; sessao: SessaoAD } | { ok: false; erro: string } {
  const idLimpo = identificador.trim().toLowerCase();
  if (!idLimpo) {
    return {
      ok: false,
      erro: 'Introduza o seu utilizador de domínio (ex: nome.apelido@ulsas.min-saude.pt ou nº mecanográfico).',
    };
  }

  if (metodo === 'AD_CREDENCIAL_DOMINIO' && palavraPasse.trim().length < 4) {
    return {
      ok: false,
      erro: 'Introduza a palavra-passe de domínio (mínimo 4 caracteres no ambiente piloto).',
    };
  }

  const conta = PERFIS_PILOTO.find((p) => {
    const shortName = p.upn.split('@')[0].toLowerCase();
    return (
      p.upn.toLowerCase() === idLimpo ||
      p.samAccountName.toLowerCase() === idLimpo ||
      shortName === idLimpo ||
      p.numeroMecanografico === idLimpo
    );
  });

  if (!conta) {
    return {
      ok: false,
      erro: `Conta "${identificador.trim()}" não encontrada no diretório ${config.dominioAD}.`,
    };
  }

  const rbac = resolverRBACPorGruposAD(conta.gruposAD, config);
  if (!rbac.autorizado) {
    return {
      ok: false,
      erro: 'A conta existe na AD mas não pertence a nenhum grupo de segurança autorizado para a UHD.',
    };
  }

  const perfilResolvido: PerfilUtilizador = {
    ...conta,
    role: rbac.role,
    podeEditarPolitica: rbac.podeEditarPolitica,
    podeAcederBackoffice: rbac.podeAcederBackoffice,
  };

  return {
    ok: true,
    sessao: {
      perfil: perfilResolvido,
      autenticadoEm: new Date().toLocaleTimeString('pt-PT', {
        timeZone: 'Europe/Lisbon',
        hour: '2-digit',
        minute: '2-digit',
      }),
      metodoAuth: metodo,
      dominio: config.dominioAD,
    },
  };
}

export function podeEditarPoliticaElegibilidade(perfil: PerfilUtilizador): boolean {
  return perfil.role === 'direcao_clinica' && perfil.podeEditarPolitica;
}

export function podeAcederBackofficeIT(perfil: PerfilUtilizador): boolean {
  return perfil.role === 'informatica_it' && perfil.podeAcederBackoffice;
}

export function validarConfiguracaoIT(
  config: Partial<ConfiguracaoIntegracaoIT>
): string | null {
  if (!config.dominioAD || !config.dominioAD.trim()) {
    return 'Indique o domínio Active Directory (ex: ULSAS.MIN-SAUDE.PT).';
  }
  if (!config.endpointAD || !config.endpointAD.trim()) {
    return 'Indique o endpoint LDAPS ou OIDC/ADFS do hospital.';
  }
  if (!config.grupoADInformaticaIT || !config.grupoADInformaticaIT.trim()) {
    return 'Indique o grupo AD da Informática (IT) com acesso ao backoffice.';
  }
  if (!config.grupoADDirecaoClinica || !config.grupoADDirecaoClinica.trim()) {
    return 'Indique o grupo AD da Direção Clínica com permissão para editar a política.';
  }
  if (config.grupoADInformaticaIT.trim().toLowerCase() === config.grupoADDirecaoClinica.trim().toLowerCase()) {
    return 'Os grupos AD da Informática (IT) e da Direção Clínica têm de ser diferentes.';
  }
  if (!config.endpointMirthMLLP || !config.endpointMirthMLLP.trim()) {
    return 'Indique o endereço do canal Mirth Connect / MLLP.';
  }
  if (!config.endpointMotorRotas || !config.endpointMotorRotas.trim()) {
    return 'Indique o endereço do motor de rotas (VROOM/OSRM).';
  }
  if (
    config.raioGeofenceMetros === undefined ||
    Number.isNaN(config.raioGeofenceMetros) ||
    config.raioGeofenceMetros < 50 ||
    config.raioGeofenceMetros > 500
  ) {
    return 'O raio de geofence local deve situar-se entre 50 m e 500 m.';
  }
  if (
    config.retencaoCacheHoras === undefined ||
    Number.isNaN(config.retencaoCacheHoras) ||
    config.retencaoCacheHoras < 1 ||
    config.retencaoCacheHoras > 72
  ) {
    return 'A retenção máxima da cache offline deve situar-se entre 1 h e 72 h.';
  }
  const erroTimeout = validarPoliticaTimeoutIT(config);
  if (erroTimeout) {
    return erroTimeout;
  }
  const erroSync = validarConfiguracaoSyncHFF(config);
  if (erroSync) {
    return erroSync;
  }
  return null;
}

export function gerarProximaVersaoPolitica(policyIdAtual: string): string {
  const match = policyIdAtual.match(/(\d+)$/);
  const nextNum = match ? Number(match[1]) + 1 : 2;
  return `HFF-UHD-2026.${nextNum}`;
}

const PARAMETROS_NUMERICOS: ReadonlySet<CriterioElegibilidade['parametro']> = new Set([
  'idade', 'pas', 'fc', 'spo2', 'temp', 'lactato', 'pcr', 'tempo_conducao',
] as const);

export function validarNovoCriterio(
  criterio: Partial<CriterioElegibilidade>
): string | null {
  if (!criterio.label || criterio.label.trim().length < 3) {
    return 'Indique um nome descritivo para o critério (mínimo 3 caracteres).';
  }
  if (!criterio.parametro) {
    return 'Selecione o parâmetro clínico ou operacional a avaliar.';
  }
  if (PARAMETROS_NUMERICOS.has(criterio.parametro) && !['>=', '<=', 'entre'].includes(criterio.operador ?? '')) {
    return 'Escolha se o valor tem mínimo, máximo ou intervalo.';
  }
  if (
    (criterio.operador === '>=' || criterio.operador === '<=') &&
    (criterio.valorMin === undefined || Number.isNaN(criterio.valorMin))
  ) {
    return 'Defina um valor limite numérico válido.';
  }
  if (
    criterio.operador === 'entre' &&
    (criterio.valorMin === undefined ||
      criterio.valorMax === undefined ||
      Number.isNaN(criterio.valorMin) ||
      Number.isNaN(criterio.valorMax) ||
      criterio.valorMin >= criterio.valorMax)
  ) {
    return 'No intervalo "entre", o limite mínimo deve ser inferior ao máximo.';
  }
  return null;
}

export function aplicarAlteracaoPolitica(
  politicaAtual: PoliticaElegibilidade,
  rascunho: PoliticaElegibilidade,
  perfil: PerfilUtilizador,
  resumoAlteracao: string
):
  | {
      ok: true;
      politicaPublicada: PoliticaElegibilidade;
      entradaAuditoria: EntradaAuditoriaPolitica;
    }
  | {
      ok: false;
      erro: string;
    } {
  if (!podeEditarPoliticaElegibilidade(perfil)) {
    return {
      ok: false,
      erro: `Permissão negada: o perfil "${perfil.cargo}" não tem autorização para alterar critérios institucionais.`,
    };
  }

  if (rascunho.criterios.length === 0) {
    return {
      ok: false,
      erro: 'A política de elegibilidade tem de manter pelo menos um critério ativo ou definido.',
    };
  }
  const ativos = rascunho.criterios.filter((c) => c.ativo);
  if (ativos.length === 0) {
    return { ok: false, erro: 'Ative pelo menos um critério: sem critérios, qualquer doente seria elegível.' };
  }
  for (const c of ativos) {
    const erro = validarNovoCriterio(c);
    if (erro) return { ok: false, erro: `Critério «${c.label || c.id}»: ${erro}` };
  }

  const agora = new Date().toLocaleString('pt-PT', {
    timeZone: 'Europe/Lisbon',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const novaVersao = gerarProximaVersaoPolitica(politicaAtual.policyId);
  const politicaPublicada: PoliticaElegibilidade = {
    ...rascunho,
    policyId: novaVersao,
    atualizadoPor: `${perfil.nome} (${perfil.cargo.split('·')[0].trim()})`,
    atualizadoEm: agora,
  };

  const entradaAuditoria: EntradaAuditoriaPolitica = {
    id: `aud-${Date.now()}`,
    versao: novaVersao,
    autorNome: perfil.nome,
    autorCargo: perfil.cargo,
    timestamp: agora,
    resumoAlteracao:
      resumoAlteracao.trim() || 'Atualização de critérios hospitalares de elegibilidade UHD.',
  };

  return {
    ok: true,
    politicaPublicada,
    entradaAuditoria,
  };
}
