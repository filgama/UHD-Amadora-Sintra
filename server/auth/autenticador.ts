import { carregarPerfilPorIdentificador } from '../estado/mapeadores/utilizadores';
import { carregarConfiguracaoIT } from '../estado/mapeadores/configuracaoIt';
import { CONFIG_INTEGRACAO_IT_BASE, resolverRBACPorGruposAD } from '../../src/engine/policyPermissions';
import type { ConfiguracaoIntegracaoIT, PerfilUtilizador } from '../../src/types/uhd';
import type { Config } from '../config';
import type { Db, Tx } from '../db/cliente';

export type ResultadoAutenticacao = { ok: true; perfil: PerfilUtilizador } | { ok: false; erro: string; motivo?: string };

/** Mensagem única para qualquer falha de credenciais/autorização (o motivo real só vai para o registo do servidor). */
export const ERRO_CREDENCIAIS = 'Credenciais inválidas ou sem autorização.';

export interface Autenticador {
  autenticar(identificador: string, palavraPasse: string): Promise<ResultadoAutenticacao>;
}

/** Aplica o RBAC com os nomes de grupos AD guardados em `configuracao_it`. `null` se o perfil não está autorizado. */
export function aplicarRBAC(perfil: PerfilUtilizador, config: ConfiguracaoIntegracaoIT): PerfilUtilizador | null {
  const rbac = resolverRBACPorGruposAD(perfil.gruposAD, config);
  if (!rbac.autorizado) return null;
  return { ...perfil, role: rbac.role, podeEditarPolitica: rbac.podeEditarPolitica, podeAcederBackoffice: rbac.podeAcederBackoffice };
}

export async function lerConfigIT(tx: Tx): Promise<ConfiguracaoIntegracaoIT> {
  return (await carregarConfiguracaoIT(tx)) ?? CONFIG_INTEGRACAO_IT_BASE;
}

/** Piloto: contas na base de dados; palavra-passe com pelo menos 4 caracteres (como `autenticarUtilizadorAD`). */
export class AutenticadorPiloto implements Autenticador {
  constructor(private readonly db: Db) {}

  async autenticar(identificador: string, palavraPasse: string): Promise<ResultadoAutenticacao> {
    if (!identificador.trim()) return { ok: false, erro: ERRO_CREDENCIAIS, motivo: 'identificador_vazio' };
    // Nenhuma conta tem caracteres de controlo (e o PostgreSQL recusa \u0000 em `text`, o que daria 500).
    if (/[\u0000-\u001f\u007f]/.test(identificador)) return { ok: false, erro: ERRO_CREDENCIAIS, motivo: 'identificador_invalido' };
    if (palavraPasse.trim().length < 4) return { ok: false, erro: ERRO_CREDENCIAIS, motivo: 'palavra_passe_curta' };
    const conta = await carregarPerfilPorIdentificador(this.db, identificador);
    if (!conta) return { ok: false, erro: ERRO_CREDENCIAIS, motivo: 'conta_inexistente' };
    const { versao: _versao, ...perfilBase } = conta;
    const perfil = aplicarRBAC(perfilBase, await lerConfigIT(this.db));
    if (!perfil) return { ok: false, erro: ERRO_CREDENCIAIS, motivo: 'sem_grupo_autorizado' };
    return { ok: true, perfil };
  }
}

export function criarAutenticador(config: Config, db: Db): Autenticador {
  if (config.authModo === 'piloto') return new AutenticadorPiloto(db);
  throw new Error(`AUTH_MODO desconhecido: ${config.authModo}`);
}
