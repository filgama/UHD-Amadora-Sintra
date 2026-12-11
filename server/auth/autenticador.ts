import { carregarPerfilPorIdentificador } from '../estado/mapeadores/utilizadores';
import { carregarConfiguracaoIT } from '../estado/mapeadores/configuracaoIt';
import { CONFIG_INTEGRACAO_IT_BASE, resolverRBACPorGruposAD } from '../../src/engine/policyPermissions';
import type { ConfiguracaoIntegracaoIT, PerfilUtilizador } from '../../src/types/uhd';
import type { Config } from '../config';
import type { Db, Tx } from '../db/cliente';

export type ResultadoAutenticacao = { ok: true; perfil: PerfilUtilizador } | { ok: false; erro: string };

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

const ERRO_CREDENCIAIS = 'Utilizador ou palavra-passe inválidos.';

/** Piloto: contas na base de dados; palavra-passe com pelo menos 4 caracteres (como `autenticarUtilizadorAD`). */
export class AutenticadorPiloto implements Autenticador {
  constructor(private readonly db: Db) {}

  async autenticar(identificador: string, palavraPasse: string): Promise<ResultadoAutenticacao> {
    if (!identificador.trim()) {
      return { ok: false, erro: 'Introduza o seu utilizador de domínio (ex: nome.apelido@ulsas.min-saude.pt ou nº mecanográfico).' };
    }
    if (palavraPasse.trim().length < 4) {
      return { ok: false, erro: 'Introduza a palavra-passe de domínio (mínimo 4 caracteres no ambiente piloto).' };
    }
    const conta = await carregarPerfilPorIdentificador(this.db, identificador);
    if (!conta) return { ok: false, erro: ERRO_CREDENCIAIS };
    const { versao: _versao, ...perfilBase } = conta;
    const perfil = aplicarRBAC(perfilBase, await lerConfigIT(this.db));
    if (!perfil) {
      return { ok: false, erro: 'A conta existe na AD mas não pertence a nenhum grupo de segurança autorizado para a UHD.' };
    }
    return { ok: true, perfil };
  }
}

export function criarAutenticador(config: Config, db: Db): Autenticador {
  if (config.authModo === 'piloto') return new AutenticadorPiloto(db);
  throw new Error(`AUTH_MODO desconhecido: ${config.authModo}`);
}
