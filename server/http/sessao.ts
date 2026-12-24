import { Router } from 'express';
import { motivoPinRecusado, MAX_TENTATIVAS_PIN } from '../../shared/pin';
import { bloquearSessao, cifrarPin, definirPinSessao, desbloquearComPin, lerBloqueio } from '../auth/bloqueio';
import { criarLimiteTentativas } from '../auth/tentativas';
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
  const limite = criarLimiteTentativas();

  r.post('/sessao', async (req, res, next) => {
    try {
      const { identificador, palavraPasse } = req.body ?? {};
      if (typeof identificador !== 'string' || typeof palavraPasse !== 'string') {
        res.status(400).json({ erro: 'pedido_invalido' });
        return;
      }
      const ip = req.ip ?? '';
      const minutosEspera = limite.espera(identificador, ip, agora().getTime());
      if (minutosEspera > 0) {
        res.set('Retry-After', String(minutosEspera * 60)).status(429).json({ erro: 'demasiadas_tentativas', detalhes: { minutosEspera } });
        return;
      }
      limite.contar(identificador, ip, agora().getTime());
      const resultado = await autenticador.autenticar(identificador, palavraPasse);
      if (!resultado.ok) {
        const idSeguro = identificadorParaRegisto(identificador);
        registo(`login falhado (${resultado.motivo ?? 'desconhecido'}) para '${idSeguro}'`);
        await registarAcesso(db, { utilizadorId: null, acao: 'login_falhado', entidade: 'identificador', entidadeId: idSeguro, ip: req.ip });
        res.status(401).json({ erro: resultado.erro });
        return;
      }
      limite.acertou(identificador, ip);
      const { perfil } = resultado;
      const idAnterior = req.session.utilizadorId;
      const anterior = idAnterior ? await lerBloqueio(db, req.sessionID) : null;
      // Um ecrã bloqueado só é retomado por quem o bloqueou; outra pessoa tem de terminar a sessão primeiro.
      if (anterior?.bloqueada && idAnterior !== perfil.id) {
        res.status(423).json({ erro: 'sessao_de_outro_profissional' });
        return;
      }
      // A mesma pessoa mantém o PIN que escolheu; a palavra-passe certa repõe as tentativas.
      const pinHash = idAnterior === perfil.id ? (anterior?.pinHash ?? null) : null;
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
      if (pinHash) await definirPinSessao(db, req.sessionID, pinHash);
      await registarAcesso(db, { utilizadorId: perfil.id, acao: 'login_ok', ip: req.ip });
      const sessao: SessaoAD = { perfil, autenticadoEm, metodoAuth, dominio: config.dominioAD, modoDemo, temPin: pinHash !== null };
      res.json(sessao);
    } catch (e) {
      next(e);
    }
  });

  /** Rotas da própria sessão: respondem também com o ecrã bloqueado (não devolvem dados de doentes). */
  const sessaoMesmoBloqueada = exigirSessao(db, agora, { permitirBloqueada: true });

  r.get('/sessao', sessaoMesmoBloqueada, async (req, res, next) => {
    try {
      const config = await lerConfigIT(db);
      const sessao: SessaoAD = {
        perfil: req.perfil!,
        autenticadoEm: req.session.autenticadoEm!,
        metodoAuth: req.session.metodoAuth!,
        dominio: config.dominioAD,
        modoDemo,
        bloqueada: req.bloqueio!.bloqueada,
        temPin: req.bloqueio!.pinHash !== null,
        pinEsgotado: req.bloqueio!.pinFalhas >= MAX_TENTATIVAS_PIN,
      };
      res.json(sessao);
    } catch (e) {
      next(e);
    }
  });

  r.post('/sessao/bloquear', sessaoMesmoBloqueada, async (req, res, next) => {
    try {
      // `semPin`: as tentativas esgotaram-se no dispositivo sem rede; só a palavra-passe desbloqueia.
      await bloquearSessao(db, req.sessionID, req.body?.semPin === true);
      if (!req.bloqueio!.bloqueada) {
        await registarAcesso(db, { utilizadorId: req.perfil!.id, acao: 'sessao_bloqueada', ip: req.ip });
      }
      res.status(204).end();
    } catch (e) {
      next(e);
    }
  });

  r.post('/sessao/desbloquear', sessaoMesmoBloqueada, async (req, res, next) => {
    try {
      const pin: unknown = req.body?.pin;
      if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) {
        res.status(400).json({ erro: 'pedido_invalido' });
        return;
      }
      const resultado = await desbloquearComPin(db, req.sessionID, pin);
      if (resultado.estado === 'sem_pin') {
        res.status(409).json({ erro: 'sem_pin' });
        return;
      }
      if (resultado.estado !== 'certo') {
        await registarAcesso(db, { utilizadorId: req.perfil!.id, acao: 'pin_falhado', ip: req.ip });
        res.status(403).json(
          resultado.estado === 'errado'
            ? { erro: 'pin_errado', detalhes: { tentativasRestantes: resultado.tentativasRestantes } }
            : { erro: 'pin_esgotado' },
        );
        return;
      }
      req.session.ultimaAtividade = agora().getTime();
      if (req.bloqueio!.bloqueada) {
        await registarAcesso(db, { utilizadorId: req.perfil!.id, acao: 'sessao_desbloqueada', ip: req.ip });
      }
      res.status(204).end();
    } catch (e) {
      next(e);
    }
  });

  // Escolher o PIN exige o ecrã desbloqueado.
  r.post('/sessao/pin', exigirSessao(db, agora), async (req, res, next) => {
    try {
      const pin: unknown = req.body?.pin;
      const motivo = typeof pin === 'string' ? motivoPinRecusado(pin) : 'O PIN tem de ter 4 a 6 dígitos.';
      if (motivo !== null) {
        res.status(400).json({ erro: 'pin_recusado', mensagem: motivo });
        return;
      }
      await definirPinSessao(db, req.sessionID, await cifrarPin(pin as string));
      await registarAcesso(db, { utilizadorId: req.perfil!.id, acao: 'pin_definido', ip: req.ip });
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
