import type { EstadoDominio } from '../../shared/estado';
import type { PerfilUtilizador } from '../../src/types/uhd';
import { estadoVazio } from '../estado/repositorio';

/** A Informática configura a aplicação: não recebe dados de doentes, só o que o backoffice usa. */
export function estadoParaPerfil(estado: EstadoDominio, perfil: PerfilUtilizador): EstadoDominio {
  if (perfil.role !== 'informatica_it') return estado;
  const { equipas, politicaElegibilidade, auditoriaPolitica, configuracaoIT } = estado;
  return { ...estadoVazio(), equipas, politicaElegibilidade, auditoriaPolitica, configuracaoIT };
}
