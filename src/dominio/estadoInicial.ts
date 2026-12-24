import type { EstadoDominio } from '../../shared/estado';
import {
  SEED_AMOSTRAS,
  SEED_CANDIDATOS_SU,
  SEED_EPISODIOS_UHD,
  SEED_EQUIPAMENTOS,
  SEED_EQUIPAS,
  SEED_RECUSAS,
} from '../data/seedAmadoraSintra';
import { POLITICA_DGS_BASE } from '../engine/dgsRules';
import { CONFIG_INTEGRACAO_IT_BASE } from '../engine/policyPermissions';
import { SEED_MONITORIZACOES_INICIAIS } from '../engine/visitMonitoring';
import { SEED_AVALIACOES_UHD_INICIAIS } from '../engine/uhdAssessment';

export function construirEstadoSeed(): EstadoDominio {
  return {
    candidatos: SEED_CANDIDATOS_SU,
    episodios: SEED_EPISODIOS_UHD,
    equipas: SEED_EQUIPAS,
    amostras: SEED_AMOSTRAS,
    equipamentos: SEED_EQUIPAMENTOS,
    recusas: SEED_RECUSAS,
    eventosLog: [],
    conflitos: [],
    monitorizacoes: SEED_MONITORIZACOES_INICIAIS,
    avaliacoesUHD: SEED_AVALIACOES_UHD_INICIAIS,
    pedidosNaoProgramados: [],
    reunioes: [],
    tarefas: [],
    transportes: [],
    respostasSatisfacao: [],
    malaCheckedIds: {},
    kmPoupadosHoje: 14.6,
    politicaElegibilidade: POLITICA_DGS_BASE,
    auditoriaPolitica: [],
    configuracaoIT: CONFIG_INTEGRACAO_IT_BASE,
  };
}
