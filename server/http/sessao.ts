import { Router } from 'express';
import { aplicarRBAC, lerConfigIT, type Autenticador } from '../auth/autenticador';
import { exigirSessao, NOME_COOKIE } from '../auth/sessao';
import type { Db } from '../db/cliente';
import { carregarPerfilPorId } from '../estado/mapeadores/utilizadores';
import type { SessaoAD } from '../../src/types/uhd';

export function rotasSessao(db: Db, autenticador: Autenticador, agora: () => Date): Router {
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
        res.status(401).json({ erro: resultado.erro });
        return;
      }
      const { perfil } = resultado;
      const config = await lerConfigIT(db);
      const minutos = perfil.role === 'informatica_it' ? config.timeoutBackofficeITMinutos : config.timeoutClinicoMinutos;
      const metodoAuth: SessaoAD['metodoAuth'] = 'AD_CREDENCIAL_DOMINIO';
      const autenticadoEm = agora().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
      // Nova sessão a cada login (evita fixação de sessão).
      await new Promise<void>((ok, ko) => req.session.regenerate((e) => (e ? ko(e) : ok())));
      req.session.utilizadorId = perfil.id;
      req.session.role = perfil.role;
      req.session.metodoAuth = metodoAuth;
      req.session.autenticadoEm = autenticadoEm;
      req.session.cookie.maxAge = minutos * 60_000;
      await new Promise<void>((ok, ko) => req.session.save((e) => (e ? ko(e) : ok())));
      const sessao: SessaoAD = { perfil, autenticadoEm, metodoAuth, dominio: config.dominioAD };
      res.json(sessao);
    } catch (e) {
      next(e);
    }
  });

  r.get('/sessao', exigirSessao, async (req, res, next) => {
    try {
      const config = await lerConfigIT(db);
      const conta = await carregarPerfilPorId(db, req.session.utilizadorId!);
      const perfil = conta ? aplicarRBAC((({ versao: _v, ...p }) => p)(conta), config) : null;
      if (!perfil) {
        await new Promise<void>((ok) => req.session.destroy(() => ok()));
        res.clearCookie(NOME_COOKIE);
        res.status(401).json({ erro: 'sessao_expirada' });
        return;
      }
      const sessao: SessaoAD = {
        perfil,
        autenticadoEm: req.session.autenticadoEm!,
        metodoAuth: req.session.metodoAuth!,
        dominio: config.dominioAD,
      };
      res.json(sessao);
    } catch (e) {
      next(e);
    }
  });

  r.delete('/sessao', (req, res, next) => {
    req.session.destroy((e) => {
      if (e) return next(e);
      res.clearCookie(NOME_COOKIE);
      res.status(204).end();
    });
  });

  return r;
}
