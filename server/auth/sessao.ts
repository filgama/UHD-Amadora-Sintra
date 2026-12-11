import connectPgSimple from 'connect-pg-simple';
import type { RequestHandler } from 'express';
import session from 'express-session';
import type pg from 'pg';
import type { Config } from '../config';
import type { Db } from '../db/cliente';
import { carregarPerfilPorId } from '../estado/mapeadores/utilizadores';
import { aplicarRBAC, lerConfigIT } from './autenticador';
import type { PerfilUtilizador, RoleUtilizador, SessaoAD } from '../../src/types/uhd';

declare module 'express-session' {
  interface SessionData {
    utilizadorId: string;
    role: RoleUtilizador;
    metodoAuth: SessaoAD['metodoAuth'];
    autenticadoEm: string;
  }
}

export const NOME_COOKIE = 'uhd.sid';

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
    }
  }
}

/** Recarrega o utilizador e resolve o RBAC com a configuração atual; `null` se já não existe ou não está autorizado. */
export async function resolverPerfil(db: Db, utilizadorId: string): Promise<PerfilUtilizador | null> {
  const conta = await carregarPerfilPorId(db, utilizadorId);
  if (!conta) return null;
  const { versao: _versao, ...base } = conta;
  return aplicarRBAC(base, await lerConfigIT(db));
}

export function exigirSessao(db: Db): RequestHandler {
  return async (req, res, next) => {
    try {
      const id = req.session.utilizadorId;
      const perfil = id ? await resolverPerfil(db, id) : null;
      if (!perfil) {
        if (id) {
          await new Promise<void>((ok) => req.session.destroy(() => ok()));
          res.clearCookie(NOME_COOKIE);
        }
        res.status(401).json({ erro: 'sessao_expirada' });
        return;
      }
      req.perfil = perfil;
      next();
    } catch (e) {
      next(e);
    }
  };
}
