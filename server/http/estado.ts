import { Router } from 'express';
import type { Db } from '../db/cliente';
import type { LerEstado } from '../estado/leituraPartilhada';
import { eAtualizacaoAutomatica } from '../auth/sessao';
import { registarAcesso } from './auditoria';

export function rotasEstado(db: Db, lerEstado: LerEstado): Router {
  const r = Router();
  r.get('/estado', async (req, res, next) => {
    try {
      const { json } = await lerEstado();
      // A leitura é partilhada, a auditoria não: uma linha por pessoa, antes de os dados saírem.
      const acao = eAtualizacaoAutomatica(req) ? 'leitura_estado_auto' : 'leitura_estado';
      await registarAcesso(db, { utilizadorId: req.perfil!.id, acao, ip: req.ip });
      res.type('json').send(json);
    } catch (e) {
      next(e);
    }
  });
  return r;
}
