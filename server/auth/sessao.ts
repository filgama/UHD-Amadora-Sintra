import connectPgSimple from 'connect-pg-simple';
import type { Request, RequestHandler } from 'express';
import { eq } from 'drizzle-orm';
import session from 'express-session';
import type pg from 'pg';
import type { Config } from '../config';
import type { Db } from '../db/cliente';
import { carregarPerfilPorId } from '../estado/mapeadores/utilizadores';
import { sessoes } from '../db/esquema';
import { aplicarRBAC, lerConfigIT } from './autenticador';
import type { ConfiguracaoIntegracaoIT, ModoBloqueio, PerfilUtilizador, RoleUtilizador, SessaoAD } from '../../src/types/uhd';

declare module 'express-session' {
  interface SessionData {
    utilizadorId: string;
    role: RoleUtilizador;
    metodoAuth: SessaoAD['metodoAuth'];
    autenticadoEm: string;
    /** Último pedido do utilizador (ms). As leituras automáticas (polling) não o atualizam. */
    ultimaAtividade: number;
  }
}

export const NOME_COOKIE = 'uhd.sid';

/** Cabeçalho com que o frontend marca as leituras automáticas (polling): não são atividade do utilizador. */
export const CABECALHO_ATUALIZACAO = 'x-uhd-atualizacao';

/** Timeout de inatividade do perfil, em minutos (a mesma regra do `maxAge` atribuído no login). */
export function minutosTimeoutSessao(role: RoleUtilizador, config: ConfiguracaoIntegracaoIT): number {
  return role === 'informatica_it' ? config.timeoutBackofficeITMinutos : config.timeoutClinicoMinutos;
}

/** O pedido é uma leitura automática (não renova a atividade da sessão). */
export function eAtualizacaoAutomatica(req: Request): boolean {
  return req.get(CABECALHO_ATUALIZACAO) === 'auto';
}

export function criarMiddlewareSessao(pool: pg.Pool, config: Config): RequestHandler {
  const Store = connectPgSimple(session);
  return session({
    name: NOME_COOKIE,
    store: new Store({ pool, tableName: 'sessoes', createTableIfMissing: false }),
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure },
  });
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Perfil recarregado da base em cada pedido autenticado; é daqui (nunca do `req.session`) que se autoriza. */
      perfil?: PerfilUtilizador;
      /** Ecrã bloqueado; só chega às rotas que aceitam uma sessão bloqueada. */
      bloqueio?: ModoBloqueio;
    }
  }
}

/** Recarrega o utilizador e resolve o RBAC com a configuração atual; `null` se já não existe ou não está autorizado. */
export async function resolverPerfil(
  db: Db,
  utilizadorId: string,
  config?: ConfiguracaoIntegracaoIT,
): Promise<PerfilUtilizador | null> {
  const conta = await carregarPerfilPorId(db, utilizadorId);
  if (!conta) return null;
  const { versao: _versao, ...base } = conta;
  return aplicarRBAC(base, config ?? (await lerConfigIT(db)));
}

/**
 * Exige sessão válida e aplica o timeout de inatividade do perfil (configuracao_it): passado o limite desde
 * o último pedido do utilizador, a sessão é destruída. As leituras automáticas (cabeçalho
 * `X-UHD-Atualizacao: auto`) não contam como atividade — o polling não mantém a sessão viva.
 * Com o ecrã bloqueado responde 423, exceto nas rotas do próprio bloqueio (`permitirBloqueada`), e nada conta
 * como atividade.
 */
export function exigirSessao(
  db: Db,
  agora: () => Date = () => new Date(),
  { permitirBloqueada = false }: { permitirBloqueada?: boolean } = {},
): RequestHandler {
  return async (req, res, next) => {
    try {
      const id = req.session.utilizadorId;
      const config = id ? await lerConfigIT(db) : null;
      const perfil = id && config ? await resolverPerfil(db, id, config) : null;
      const agoraMs = agora().getTime();
      const ultima = req.session.ultimaAtividade;
      const inativa =
        perfil !== null &&
        config !== null &&
        typeof ultima === 'number' &&
        agoraMs - ultima > minutosTimeoutSessao(perfil.role, config) * 60_000;
      if (!perfil || inativa) {
        if (id) {
          await new Promise<void>((ok) => req.session.destroy(() => ok()));
          res.clearCookie(NOME_COOKIE);
        }
        res.status(401).json({ erro: 'sessao_expirada' });
        return;
      }
      const [linha] = await db.select({ bloqueio: sessoes.bloqueio }).from(sessoes).where(eq(sessoes.sid, req.sessionID));
      if (linha?.bloqueio) {
        if (!permitirBloqueada) {
          res.status(423).json({ erro: 'sessao_bloqueada' });
          return;
        }
        req.bloqueio = linha.bloqueio;
      } else if (!eAtualizacaoAutomatica(req) || typeof ultima !== 'number') req.session.ultimaAtividade = agoraMs;
      req.perfil = perfil;
      next();
    } catch (e) {
      next(e);
    }
  };
}
