import { Router } from 'express';
import { exigirSessao } from '../auth/sessao';
import type { Db } from '../db/cliente';
import { carregarEstado, comTransacao } from '../estado/repositorio';
import { registarAcesso } from './auditoria';

export function rotasEstado(db: Db, agora: () => Date): Router {
  const r = Router();
  r.get('/estado', exigirSessao, async (req, res, next) => {
    try {
      const estado = await comTransacao(db, async (tx) => {
        const e = await carregarEstado(tx, agora());
        await registarAcesso(tx, { utilizadorId: req.session.utilizadorId!, acao: 'leitura_estado', ip: req.ip });
        return e;
      });
      res.json(estado);
    } catch (e) {
      next(e);
    }
  });
  return r;
}
