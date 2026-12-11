import { Router } from 'express';
import type { Db } from '../db/cliente';
import { carregarEstado, comTransacao } from '../estado/repositorio';
import { registarAcesso } from './auditoria';

export function rotasEstado(db: Db, agora: () => Date): Router {
  const r = Router();
  r.get('/estado', async (req, res, next) => {
    try {
      const estado = await comTransacao(db, async (tx) => {
        const e = await carregarEstado(tx, agora());
        await registarAcesso(tx, { utilizadorId: req.perfil!.id, acao: 'leitura_estado', ip: req.ip });
        return e;
      });
      res.json(estado);
    } catch (e) {
      next(e);
    }
  });
  return r;
}
