import { desc, eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import type { RegistoSinais } from '../../shared/sinaisVitais';
import { permitirClinico } from '../../src/dominio/comandos/permissoes';
import type { Db } from '../db/cliente';
import { episodiosUhd, sinaisVitais } from '../db/esquema';
import { comTransacao } from '../estado/repositorio';
import { registarAcesso } from './auditoria';

/** Máximo de leituras devolvidas (as mais recentes). */
const LIMITE = 200;
/** Até aqui, a demora entre medir e chegar ao servidor é a normal. */
const DEMORA_NORMAL_MS = 15 * 60_000;
const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);

export function rotasSinaisVitais(db: Db): Router {
  const r = Router();
  r.get('/episodios/:id/sinais-vitais', async (req, res, next) => {
    try {
      // IT não vê dados clínicos.
      if (!permitirClinico(req.perfil!)) {
        res.status(403).json({ erro: 'proibido' });
        return;
      }
      const id = idSchema.safeParse(req.params.id);
      const registos = id.success
        ? await comTransacao(db, async (tx) => {
            const [episodio] = await tx.select({ id: episodiosUhd.id }).from(episodiosUhd).where(eq(episodiosUhd.id, id.data));
            if (!episodio) return null;
            const linhas = await tx
              .select()
              .from(sinaisVitais)
              .where(eq(sinaisVitais.episodioId, id.data))
              .orderBy(
                desc(sql`coalesce(${sinaisVitais.medidoEm}, ${sinaisVitais.registadoEm})`),
                desc(sinaisVitais.ordemInsercao),
              )
              .limit(LIMITE);
            await registarAcesso(tx, { utilizadorId: req.perfil!.id, acao: 'leitura_sinais_vitais', entidade: 'episodio', entidadeId: id.data, ip: req.ip });
            return linhas.reverse().map(
              (l): RegistoSinais => ({
                registadoEm: (l.medidoEm ?? l.registadoEm).toISOString(),
                ...(l.medidoEm &&
                  l.registadoEm.getTime() - l.medidoEm.getTime() > DEMORA_NORMAL_MS && { recebidoEm: l.registadoEm.toISOString() }),
                pas: l.pas,
                pad: l.pad,
                fc: l.fc,
                spo2: l.spo2,
                temp: l.temp,
                ...(l.lactato !== null && { lactato: l.lactato }),
                ...(l.pcr !== null && { pcr: l.pcr }),
              })
            );
          })
        : null;
      if (registos === null) {
        res.status(404).json({ erro: 'nao_encontrado' });
        return;
      }
      res.set('Cache-Control', 'no-store').json({ registos });
    } catch (e) {
      next(e);
    }
  });
  return r;
}
