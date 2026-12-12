import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db/cliente';
import { comTransacao } from '../estado/repositorio';
import { calcularMetricas } from '../metricas';
import { contentDispositionAnexo, excelDasMetricas, nomeFicheiroMetricas } from '../metricas/excel';
import { registarAcesso } from './auditoria';

const querySchema = z.object({
  ano: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(2000).max(2100)),
  mes: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(12)),
});

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ROLES_PERMITIDOS = new Set(['enfermeiro_uhd', 'medico_uhd', 'direcao_clinica']);

export function rotasMetricas(db: Db, agora: () => Date): Router {
  const r = Router();
  // Todos os pedidos: perfil clínico/direção (IT não vê dados clínicos agregados) e query válida.
  r.use(['/metricas', '/metricas.xlsx'], (req, res, next) => {
    if (req.method !== 'GET') {
      next();
      return;
    }
    if (!ROLES_PERMITIDOS.has(req.perfil!.role)) {
      res.status(403).json({ erro: 'proibido' });
      return;
    }
    const q = querySchema.safeParse({ ano: req.query.ano, mes: req.query.mes });
    if (!q.success) {
      res.status(400).json({ erro: 'pedido_invalido' });
      return;
    }
    res.locals.periodo = q.data;
    next();
  });

  const entidadeId = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, '0')}`;

  r.get('/metricas', async (req, res, next) => {
    try {
      const { ano, mes } = res.locals.periodo as z.infer<typeof querySchema>;
      // REPEATABLE READ: todas as secções leem o mesmo instantâneo (escrita permitida por causa da auditoria).
      const resultado = await comTransacao(
        db,
        async (tx) => {
          const m = await calcularMetricas(tx, ano, mes, agora());
          await registarAcesso(tx, { utilizadorId: req.perfil!.id, acao: 'leitura_metricas', entidade: 'metricas', entidadeId: entidadeId(ano, mes), ip: req.ip });
          return m;
        },
        { isolamento: 'repeatable read' }
      );
      res.set('Cache-Control', 'no-store').json(resultado);
    } catch (e) {
      next(e);
    }
  });

  r.get('/metricas.xlsx', async (req, res, next) => {
    try {
      const { ano, mes } = res.locals.periodo as z.infer<typeof querySchema>;
      // Calcula e audita dentro da transação; o ficheiro só é construído depois de confirmada.
      const m = await comTransacao(
        db,
        async (tx) => {
          const m = await calcularMetricas(tx, ano, mes, agora());
          await registarAcesso(tx, { utilizadorId: req.perfil!.id, acao: 'exportar_metricas', entidade: 'metricas', entidadeId: entidadeId(ano, mes), ip: req.ip });
          return m;
        },
        { isolamento: 'repeatable read' }
      );
      const ficheiro = await excelDasMetricas(m, req.perfil!.nome);
      res
        .set({ 'Content-Type': XLSX, 'Cache-Control': 'no-store', 'Content-Disposition': contentDispositionAnexo(nomeFicheiroMetricas(ano, mes)) })
        .send(ficheiro);
    } catch (e) {
      next(e);
    }
  });
  return r;
}
