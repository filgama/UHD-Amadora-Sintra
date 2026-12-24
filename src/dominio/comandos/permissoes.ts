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

/** Decisões que só um médico toma. A direção clínica conta como médico, como na admissão por exceção. */
export function eMedico(perfil: PerfilUtilizador): boolean {
  return perfil.role === 'medico_uhd' || perfil.role === 'direcao_clinica';
}

/** Comandos de demonstração: só com modo demo ativo, qualquer perfil. */
export function permitirDemo(_perfil: PerfilUtilizador, ctx: ContextoComando): boolean {
  return ctx.modoDemo;
}
