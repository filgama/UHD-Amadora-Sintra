import { Router } from 'express';
import type { ResultadoGestao } from '../../shared/gestao';
import { permitirClinico } from '../../src/dominio/comandos/permissoes';
import { calcularMetricasGestao } from '../../src/engine/clinicalOps';
import { calcularMetricasMonitorizacao } from '../../src/engine/visitMonitoring';
import type { Db } from '../db/cliente';
import { janelasEstado } from '../estado/janelas';
import { carregarAvaliacoes, carregarRecusas } from '../estado/mapeadores/avaliacoes';
import { carregarEpisodios } from '../estado/mapeadores/episodios';
import { carregarMonitorizacoes, carregarPedidosNaoProgramados } from '../estado/mapeadores/monitorizacoes';
import { registarAcesso } from './auditoria';

const RECUSAS_RECENTES = 8;

/** Ecrã Impacto & Gestão. Lê o histórico todo, por isso só corre quando se abre o ecrã. */
export function rotasGestao(db: Db, agora: () => Date): Router {
  const r = Router();
  r.get('/gestao', async (req, res, next) => {
    try {
      // IT não vê dados clínicos.
      if (!permitirClinico(req.perfil!)) {
        res.status(403).json({ erro: 'proibido' });
        return;
      }
      const resultado = await db.transaction(
        async (tx): Promise<ResultadoGestao> => {
          const t = agora();
          const recusas = (await carregarRecusas(tx, t)).reverse();
          return {
            // Dos episódios só contam os internados, que o estado traz sempre.
            kpis: calcularMetricasGestao(await carregarEpisodios(tx, t, janelasEstado(t).episodios), await carregarAvaliacoes(tx, t), recusas),
            monitorizacao: calcularMetricasMonitorizacao(await carregarMonitorizacoes(tx, t), await carregarPedidosNaoProgramados(tx, t)),
            recusasRecentes: recusas.slice(0, RECUSAS_RECENTES),
          };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
      await registarAcesso(db, { utilizadorId: req.perfil!.id, acao: 'leitura_gestao', ip: req.ip });
      res.json(resultado);
    } catch (e) {
      next(e);
    }
  });
  return r;
}
