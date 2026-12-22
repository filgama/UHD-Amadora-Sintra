import type { ContextoComando } from '../../shared/estado';
import type { NotaEvolucao, PerfilNota, RoleUtilizador } from '../types/uhd';

/** Nota que o Modo Terreno enviava sem o utilizador a escrever; ainda pode haver pedidos destes por enviar. */
export const NOTA_CHECKOUT_DEFEITO = 'Visita concluída conforme plano de cuidados.';

const PERFIL_POR_ROLE: Partial<Record<RoleUtilizador, PerfilNota>> = {
  medico_uhd: 'medico',
  enfermeiro_uhd: 'enfermeiro',
};

const AREA_POR_PERFIL: Record<PerfilNota, string> = {
  medico: ' (Medicina)',
  enfermeiro: ' (Enfermagem)',
  outro: '',
};

/** Nota de evolução do utilizador do contexto, com a hora de `ctx.agora`. */
export function criarNota(texto: string, ctx: ContextoComando): NotaEvolucao {
  return {
    texto,
    autorId: ctx.perfil.id,
    autorNome: ctx.perfil.nome,
    perfil: PERFIL_POR_ROLE[ctx.perfil.role] ?? 'outro',
    criadaEm: ctx.agora.toISOString(),
  };
}

/** `dd/mm/aaaa hh:mm · Nome (Área)`, em hora de Lisboa; as notas antigas não têm autor. */
export function cabecalhoNota(n: NotaEvolucao): string {
  if (!n.autorNome || !n.criadaEm) return 'Sem autor';
  const d = new Date(n.criadaEm);
  const data = d.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Lisbon' });
  const hora = d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
  return `${data} ${hora} · ${n.autorNome}${AREA_POR_PERFIL[n.perfil ?? 'outro']}`;
}
