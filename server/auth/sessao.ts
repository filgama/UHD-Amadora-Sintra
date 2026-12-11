import connectPgSimple from 'connect-pg-simple';
import type { RequestHandler } from 'express';
import session from 'express-session';
import type pg from 'pg';
import type { Config } from '../config';
import type { RoleUtilizador, SessaoAD } from '../../src/types/uhd';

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

export const exigirSessao: RequestHandler = (req, res, next) => {
  if (!req.session.utilizadorId) {
    res.status(401).json({ erro: 'sessao_expirada' });
    return;
  }
  next();
};
