import { Router } from 'express';
import type { Db } from '../db/cliente';
import { carregarEstado, comTransacao } from '../estado/repositorio';
import { eAtualizacaoAutomatica } from '../auth/sessao';
import { registarAcesso } from './auditoria';
import { estadoParaPerfil } from './estadoParaPerfil';

export function rotasEstado(db: Db, agora: () => Date): Router {
  const r = Router();
  r.get('/estado', async (req, res, next) => {
    try {
      const estado = await comTransacao(db, async (tx) => {
        const e = await carregarEstado(tx, agora());
        const acao = eAtualizacaoAutomatica(req) ? 'leitura_estado_auto' : 'leitura_estado';
        await registarAcesso(tx, { utilizadorId: req.perfil!.id, acao, ip: req.ip });
        return e;
      });
      res.json(estadoParaPerfil(estado, req.perfil!));
    } catch (e) {
      next(e);
    }
  });
  return r;
}
