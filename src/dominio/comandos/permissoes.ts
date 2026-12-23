import type { ContextoComando } from '../../../shared/estado';
import type { PerfilUtilizador, RoleUtilizador } from '../../types/uhd';

export const ROLES_CLINICOS: readonly RoleUtilizador[] = [
  'enfermeiro_uhd',
  'medico_uhd',
  'direcao_clinica',
];

export function permitirClinico(perfil: PerfilUtilizador): boolean {
  return ROLES_CLINICOS.includes(perfil.role);
}

/** Comandos de demonstração: só com modo demo ativo, qualquer perfil. */
export function permitirDemo(_perfil: PerfilUtilizador, ctx: ContextoComando): boolean {
  return ctx.modoDemo;
}
