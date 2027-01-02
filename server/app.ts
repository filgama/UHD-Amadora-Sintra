import path from 'node:path';
import compression from 'compression';
import express, { type ErrorRequestHandler } from 'express';
import type pg from 'pg';
import { criarAutenticador } from './auth/autenticador';
import { criarMiddlewareSessao, exigirSessao } from './auth/sessao';
import type { Config } from './config';
import type { Db } from './db/cliente';
import { baseIndisponivel } from './db/erros';
import { criarLeitorEstado } from './estado/leituraPartilhada';
import { rotasComandos } from './http/comandos';
import { rotasEstado } from './http/estado';
import { rotasGestao } from './http/gestao';
import { rotasMetricas } from './http/metricas';
import { rotasSessao } from './http/sessao';
import { rotasSinaisVitais } from './http/sinaisVitais';

export interface DepsApp {
  db: Db;
  pool: pg.Pool;
  config: Config;
  agora?: () => Date;
  /** Destino das mensagens de diagnóstico do servidor (por omissão `console.warn`). */
  registo?: (msg: string) => void;
}

export function criarApp({ db, pool, config, agora = () => new Date(), registo = (m) => console.warn(m) }: DepsApp): express.Express {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy !== false) app.set('trust proxy', config.trustProxy);
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  // Sonda de saúde (Docker/monitorização): pública e sem sessão, por isso fica antes do middleware de sessão.
  app.get('/api/saude', async (_req, res) => {
    try {
      await pool.query('select 1');
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });
  // Dados clínicos: o browser não os guarda em disco.
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', criarMiddlewareSessao(pool, config));
  const lerEstado = criarLeitorEstado(db, agora);
  const api = express.Router();
  api.use(rotasSessao(db, criarAutenticador(config, db), agora, registo, config.modoDemo));
  // Por omissão tudo o que vem a seguir exige sessão válida: rotas públicas têm de ser montadas antes desta linha.
  api.use(exigirSessao(db, agora));
  api.use(rotasEstado(db, lerEstado));
  api.use(rotasComandos(db, agora, config.modoDemo, registo, lerEstado));
  api.use(rotasGestao(db, agora));
  api.use(rotasMetricas(db, agora));
  api.use(rotasSinaisVitais(db));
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
    // Antes do ramo genérico 4xx: o body-parser também marca este erro com status 413.
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ erro: 'pedido_demasiado_grande' });
      return;
    }
    if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
      res.status(err.status).json({ erro: 'pedido_invalido' });
      return;
    }
    if (baseIndisponivel(err)) {
      registo('Base de dados indisponível.');
      res.status(503).json({ erro: 'base_indisponivel' });
      return;
    }
    console.error('Erro não tratado:', err instanceof Error ? err.message : err);
    res.status(500).json({ erro: 'erro_interno' });
  };
  app.use(tratarErro);
  return app;
}
