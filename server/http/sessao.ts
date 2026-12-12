import { Router } from 'express';
import { lerConfigIT, type Autenticador } from '../auth/autenticador';
import { exigirSessao, minutosTimeoutSessao, NOME_COOKIE } from '../auth/sessao';
import type { Db } from '../db/cliente';
import { registarAcesso } from './auditoria';
import type { SessaoAD } from '../../src/types/uhd';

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

  r.get('/sessao', exigirSessao(db, agora), async (req, res, next) => {
    try {
      const config = await lerConfigIT(db);
      const sessao: SessaoAD = {
        perfil: req.perfil!,
        autenticadoEm: req.session.autenticadoEm!,
        metodoAuth: req.session.metodoAuth!,
        dominio: config.dominioAD,
        modoDemo,
      };
      res.json(sessao);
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
