import path from 'node:path';
import express, { type ErrorRequestHandler } from 'express';
import type pg from 'pg';
import { criarAutenticador } from './auth/autenticador';
import { criarMiddlewareSessao } from './auth/sessao';
import type { Config } from './config';
import type { Db } from './db/cliente';
import { rotasEstado } from './http/estado';
import { rotasSessao } from './http/sessao';

export interface DepsApp {
  db: Db;
  pool: pg.Pool;
  config: Config;
  agora?: () => Date;
}

export function criarApp({ db, pool, config, agora = () => new Date() }: DepsApp): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', criarMiddlewareSessao(pool, config));
  const api = express.Router();
  api.use(rotasSessao(db, criarAutenticador(config, db), agora));
  api.use(rotasEstado(db, agora));
  api.use((_req, res) => {
    res.status(404).json({ erro: 'nao_encontrado' });
  });
  app.use('/api', api);

  if (config.nodeEnv === 'production') {
    const dist = path.resolve(process.cwd(), 'dist');
    app.use(express.static(dist));
    app.get(/^\/(?!api(\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  const tratarErro: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ erro: 'pedido_invalido' });
      return;
    }
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ erro: 'pedido_demasiado_grande' });
      return;
    }
    console.error('Erro não tratado:', err instanceof Error ? err.message : err);
    res.status(500).json({ erro: 'erro_interno' });
  };
  app.use(tratarErro);
  return app;
}
