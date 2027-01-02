import { eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import { lerConfigIT, type Autenticador } from '../auth/autenticador';
import { exigirSessao, minutosTimeoutSessao, NOME_COOKIE } from '../auth/sessao';
import type { Db } from '../db/cliente';
import { sessoes } from '../db/esquema';
import { validarPinTerreno } from '../../src/engine/sessionTimeout';
import { registarAcesso } from './auditoria';
import type { SessaoAD } from '../../src/types/uhd';

/** PIN errado este número de vezes: passa a ser precisa a palavra-passe. */
export const MAX_TENTATIVAS_PIN = 5;

/** Identificador escrito pelo utilizador, para auditoria/log: sem caracteres de controlo (forja de linhas) e ≤ 64. */
export function identificadorParaRegisto(identificador: string): string {
  return identificador.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 64);
}

export function rotasSessao(
  db: Db,
  autenticador: Autenticador,
  agora: () => Date,
  registo: (msg: string) => void,
  modoDemo: boolean,
): Router {
  const r = Router();

  r.post('/sessao', async (req, res, next) => {
    try {
      const { identificador, palavraPasse } = req.body ?? {};
      if (typeof identificador !== 'string' || typeof palavraPasse !== 'string') {
        res.status(400).json({ erro: 'pedido_invalido' });
        return;
      }
      const resultado = await autenticador.autenticar(identificador, palavraPasse);
      if (!resultado.ok) {
        const idSeguro = identificadorParaRegisto(identificador);
        registo(`login falhado (${resultado.motivo ?? 'desconhecido'}) para '${idSeguro}'`);
        await registarAcesso(db, { utilizadorId: null, acao: 'login_falhado', entidade: 'identificador', entidadeId: idSeguro, ip: req.ip });
        res.status(401).json({ erro: resultado.erro });
        return;
      }
      const { perfil } = resultado;
      const config = await lerConfigIT(db);
      const minutos = minutosTimeoutSessao(perfil.role, config);
      const metodoAuth: SessaoAD['metodoAuth'] = 'AD_CREDENCIAL_DOMINIO';
      const autenticadoEm = agora().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
      // Nova sessão a cada login (evita fixação de sessão).
      await new Promise<void>((ok, ko) => req.session.regenerate((e) => (e ? ko(e) : ok())));
      req.session.utilizadorId = perfil.id;
      req.session.role = perfil.role;
      req.session.metodoAuth = metodoAuth;
      req.session.autenticadoEm = autenticadoEm;
      req.session.ultimaAtividade = agora().getTime();
      req.session.cookie.maxAge = minutos * 60_000;
      await new Promise<void>((ok, ko) => req.session.save((e) => (e ? ko(e) : ok())));
      await registarAcesso(db, { utilizadorId: perfil.id, acao: 'login_ok', ip: req.ip });
      const sessao: SessaoAD = { perfil, autenticadoEm, metodoAuth, dominio: config.dominioAD, modoDemo };
      res.json(sessao);
    } catch (e) {
      next(e);
    }
  });

  const mesmoBloqueada = exigirSessao(db, agora, { permitirBloqueada: true });

  r.get('/sessao', mesmoBloqueada, async (req, res, next) => {
    try {
      const config = await lerConfigIT(db);
      const sessao: SessaoAD = {
        perfil: req.perfil!,
        autenticadoEm: req.session.autenticadoEm!,
        metodoAuth: req.session.metodoAuth!,
        dominio: config.dominioAD,
        modoDemo,
        ...(req.bloqueio && { bloqueio: req.bloqueio }),
      };
      res.json(sessao);
    } catch (e) {
      next(e);
    }
  });

  /** Bloqueia o ecrã. Uma sessão já bloqueada fica como está: `clinico` nunca passa a aceitar o PIN. */
  r.post('/sessao/bloqueio', mesmoBloqueada, async (req, res, next) => {
    try {
      const modo: unknown = req.body?.modo;
      if (modo !== 'clinico' && modo !== 'terreno') {
        res.status(400).json({ erro: 'pedido_invalido' });
        return;
      }
      if (!req.bloqueio) {
        await db
          .update(sessoes)
          .set({ bloqueio: sql`coalesce(${sessoes.bloqueio}, ${modo})` })
          .where(eq(sessoes.sid, req.sessionID));
        await registarAcesso(db, { utilizadorId: req.perfil!.id, acao: 'bloqueio', ip: req.ip });
      }
      res.status(204).end();
    } catch (e) {
      next(e);
    }
  });

  /** Desbloqueio com o PIN de turno (Modo Terreno). Com a palavra-passe é um novo login (`POST /sessao`). */
  r.post('/sessao/desbloqueio', mesmoBloqueada, async (req, res, next) => {
    try {
      const pin: unknown = req.body?.pin;
      if (typeof pin !== 'string') {
        res.status(400).json({ erro: 'pedido_invalido' });
        return;
      }
      if (req.bloqueio === 'clinico') {
        res.status(403).json({ erro: 'exige_palavra_passe' });
        return;
      }
      const daSessao = eq(sessoes.sid, req.sessionID);
      if (!validarPinTerreno(pin).ok) {
        const tentativas = sql`${sessoes.tentativasPin} + 1`;
        const [linha] = await db
          .update(sessoes)
          .set({
            tentativasPin: tentativas,
            bloqueio: sql`case when ${tentativas} >= ${MAX_TENTATIVAS_PIN}::int then 'clinico' else ${sessoes.bloqueio} end`,
          })
          .where(daSessao)
          .returning({ bloqueio: sessoes.bloqueio });
        await registarAcesso(db, { utilizadorId: req.perfil!.id, acao: 'desbloqueio_falhado', ip: req.ip });
        res.status(403).json({ erro: linha?.bloqueio === 'clinico' ? 'exige_palavra_passe' : 'pin_incorreto' });
        return;
      }
      // A condição repete-se aqui: outra tentativa pode ter esgotado o limite entretanto.
      const abertas = await db
        .update(sessoes)
        .set({ bloqueio: null, tentativasPin: 0 })
        .where(sql`${daSessao} and ${sessoes.bloqueio} is distinct from 'clinico'`)
        .returning({ sid: sessoes.sid });
      if (abertas.length === 0) {
        res.status(403).json({ erro: 'exige_palavra_passe' });
        return;
      }
      req.session.ultimaAtividade = agora().getTime();
      await registarAcesso(db, { utilizadorId: req.perfil!.id, acao: 'desbloqueio_pin', ip: req.ip });
      res.status(204).end();
    } catch (e) {
      next(e);
    }
  });

  r.delete('/sessao', async (req, res, next) => {
    try {
      const id = req.session.utilizadorId;
      if (id) await registarAcesso(db, { utilizadorId: id, acao: 'logout', ip: req.ip });
      req.session.destroy((e) => {
        if (e) return next(e);
        res.clearCookie(NOME_COOKIE);
        res.status(204).end();
      });
    } catch (e) {
      next(e);
    }
  });

  return r;
}
