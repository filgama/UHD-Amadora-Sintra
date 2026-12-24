/**
 * O que o dispositivo tem de se lembrar sobre a sessão quando a rede falha: o bloqueio do ecrã, o PIN para
 * desbloquear sem rede e o fim de sessão por concluir. Quem decide é o servidor.
 *
 * No armazenamento do browser ficam só duas marcas, sem dados pessoais. O PIN e o que dele deriva ficam só em
 * memória: perdem-se ao recarregar a página.
 */
import { MAX_TENTATIVAS_PIN } from '../../shared/pin';
import type { SessaoAD } from '../types/uhd';
import { ErroApi, pedido } from './cliente';
import type { ArmazenamentoSimples } from './cofre';

export const CHAVE_BLOQUEIO_PENDENTE = 'uhd_bloqueio_pendente';
export const CHAVE_FIM_PENDENTE = 'uhd_fim_sessao_por_concluir';

/** Prazo dos pedidos de sessão: com rede fraca, um pedido parado não pode prender o desbloqueio. */
const PRAZO_MS = 8000;
const ITERACOES_PBKDF2 = 200_000;

export type ResultadoSincronizacao = 'ok' | 'pendente' | 'recusado' | 'expirada';

export type ResultadoDesbloqueio =
  | { ok: true; semRede: boolean }
  | { ok: false; motivo: 'errado'; tentativasRestantes: number }
  | { ok: false; motivo: 'esgotado' | 'sem_rede' | 'sem_pin' | 'expirada' | 'erro' };

interface Verificador {
  utilizadorId: string;
  sal: Uint8Array<ArrayBuffer>;
  hash: string;
}

const semServidor = (e: unknown): boolean => !(e instanceof ErroApi) || e.codigo === 'rede' || e.estado >= 500;

export function criarSessaoDispositivo(
  armazenamento: ArmazenamentoSimples | null,
  /** `undefined` fora de um contexto seguro (HTTP sem ser localhost): não há desbloqueio sem rede. */
  subtle: SubtleCrypto | undefined = globalThis.crypto?.subtle,
) {
  /** Cópia em memória, para o caso de o armazenamento estar indisponível. */
  const memoria = new Map<string, string>();
  const ler = (chave: string): string | null => {
    try {
      if (armazenamento) return armazenamento.getItem(chave);
    } catch {
      // Fica a cópia em memória.
    }
    return memoria.get(chave) ?? null;
  };
  const marcar = (chave: string, valor: string | null) => {
    if (valor === null) memoria.delete(chave);
    else memoria.set(chave, valor);
    try {
      if (valor === null) armazenamento?.removeItem(chave);
      else armazenamento?.setItem(chave, valor);
    } catch {
      // Fica a cópia em memória.
    }
  };

  let verificador: Verificador | null = null;
  let falhasLocais = 0;
  let esgotado = false;
  /** Desbloqueio feito sem rede, por comunicar ao servidor. */
  let pinPorEnviar: string | null = null;
  /** Muda a cada bloqueio: a resposta de um pedido anterior não apaga a marca de um bloqueio mais recente. */
  let geracao = 0;
  let fimEmCurso: Promise<boolean> | null = null;
  let aEntrar = false;

  /** Bloquear, desbloquear e entrar seguem por ordem: um bloqueio atrasado não chega depois do desbloqueio. */
  let cadeia: Promise<unknown> = Promise.resolve();
  const emSerie = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = cadeia.then(fn);
    cadeia = p.catch(() => undefined);
    return p;
  };

  const enviar = (metodo: 'POST' | 'DELETE', caminho: string, corpo?: unknown) =>
    pedido<void>(metodo, caminho, corpo, {}, AbortSignal.timeout(PRAZO_MS));

  const derivar = async (pin: string, sal: Uint8Array<ArrayBuffer>): Promise<string> => {
    const chave = await subtle!.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle!.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITERACOES_PBKDF2 }, chave, 256);
    return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
  };

  const lembrarPin = async (utilizadorId: string, pin: string) => {
    falhasLocais = 0;
    esgotado = false;
    verificador = null;
    if (!subtle) return;
    const sal = globalThis.crypto.getRandomValues(new Uint8Array(16));
    verificador = { utilizadorId, sal, hash: await derivar(pin, sal) };
  };

  const enviarBloqueio = async (): Promise<ResultadoSincronizacao> => {
    const marca = ler(CHAVE_BLOQUEIO_PENDENTE);
    if (marca === null) return 'ok';
    const g = geracao;
    try {
      await enviar('POST', '/sessao/bloquear', { semPin: marca === 'sem_pin' });
    } catch (e) {
      if (!(e instanceof ErroApi && e.estado === 401)) return 'pendente';
      if (g === geracao) marcar(CHAVE_BLOQUEIO_PENDENTE, null);
      return 'expirada';
    }
    if (g === geracao) marcar(CHAVE_BLOQUEIO_PENDENTE, null);
    return 'ok';
  };

  const enviarFim = (): Promise<boolean> => {
    fimEmCurso ??= (async () => {
      try {
        await enviar('DELETE', '/sessao');
      } catch (e) {
        if (!(e instanceof ErroApi && e.estado === 401)) return false;
      }
      marcar(CHAVE_FIM_PENDENTE, null);
      return true;
    })().finally(() => {
      fimEmCurso = null;
    });
    return fimEmCurso;
  };

  const esquecerPin = () => {
    verificador = null;
    pinPorEnviar = null;
    falhasLocais = 0;
    esgotado = false;
  };

  return {
    bloqueioPendente: (): boolean => ler(CHAVE_BLOQUEIO_PENDENTE) !== null,
    fimPendente: (): boolean => ler(CHAVE_FIM_PENDENTE) !== null,
    /** Há um bloqueio ou um desbloqueio que o servidor ainda não recebeu. */
    porSincronizar: (): boolean => pinPorEnviar !== null || ler(CHAVE_BLOQUEIO_PENDENTE) !== null,
    pinEsgotado: (): boolean => esgotado,
    podeDesbloquearSemRede: (utilizadorId: string): boolean => verificador?.utilizadorId === utilizadorId,

    bloquear(): Promise<ResultadoSincronizacao> {
      geracao += 1;
      pinPorEnviar = null;
      marcar(CHAVE_BLOQUEIO_PENDENTE, esgotado ? 'sem_pin' : 'sim');
      return emSerie(enviarBloqueio);
    },

    sincronizar(): Promise<ResultadoSincronizacao> {
      return emSerie(async () => {
        const pin = pinPorEnviar;
        if (pin === null) return enviarBloqueio();
        try {
          await enviar('POST', '/sessao/desbloquear', { pin });
        } catch (e) {
          if (semServidor(e)) return 'pendente';
          pinPorEnviar = null;
          return (e as ErroApi).estado === 401 ? 'expirada' : 'recusado';
        }
        pinPorEnviar = null;
        return 'ok';
      });
    },

    /** Desbloqueia (ou, com o ecrã já desbloqueado, confirma o PIN). Sem servidor, verifica só em memória. */
    desbloquearComPin(utilizadorId: string, pin: string): Promise<ResultadoDesbloqueio> {
      return emSerie(async (): Promise<ResultadoDesbloqueio> => {
        if (esgotado) return { ok: false, motivo: 'esgotado' };
        try {
          await enviar('POST', '/sessao/desbloquear', { pin });
          marcar(CHAVE_BLOQUEIO_PENDENTE, null);
          pinPorEnviar = null;
          await lembrarPin(utilizadorId, pin);
          return { ok: true, semRede: false };
        } catch (e) {
          if (!semServidor(e)) {
            const erro = e as ErroApi;
            if (erro.codigo === 'pin_errado') {
              const restantes = (erro.detalhes as { tentativasRestantes?: number } | undefined)?.tentativasRestantes;
              return { ok: false, motivo: 'errado', tentativasRestantes: restantes ?? 0 };
            }
            if (erro.codigo === 'pin_esgotado') {
              esgotado = true;
              verificador = null;
              return { ok: false, motivo: 'esgotado' };
            }
            if (erro.codigo === 'sem_pin') return { ok: false, motivo: 'sem_pin' };
            return { ok: false, motivo: erro.estado === 401 ? 'expirada' : 'erro' };
          }
        }
        if (!verificador || verificador.utilizadorId !== utilizadorId) return { ok: false, motivo: 'sem_rede' };
        if ((await derivar(pin, verificador.sal)) !== verificador.hash) {
          falhasLocais += 1;
          if (falhasLocais < MAX_TENTATIVAS_PIN) {
            return { ok: false, motivo: 'errado', tentativasRestantes: MAX_TENTATIVAS_PIN - falhasLocais };
          }
          esgotado = true;
          verificador = null;
          // O servidor fica a saber quando a rede voltar.
          marcar(CHAVE_BLOQUEIO_PENDENTE, 'sem_pin');
          return { ok: false, motivo: 'esgotado' };
        }
        geracao += 1;
        falhasLocais = 0;
        marcar(CHAVE_BLOQUEIO_PENDENTE, null);
        pinPorEnviar = pin;
        return { ok: true, semRede: true };
      });
    },

    async definirPin(utilizadorId: string, pin: string): Promise<void> {
      await enviar('POST', '/sessao/pin', { pin });
      await lembrarPin(utilizadorId, pin);
    },

    /**
     * Login ou desbloqueio com palavra-passe. Se havia um fim de sessão por concluir, tenta-o primeiro (e nunca
     * em simultâneo, para não apagar a sessão nova).
     */
    entrar(autenticar: () => Promise<SessaoAD>): Promise<SessaoAD> {
      return emSerie(async () => {
        aEntrar = true;
        try {
          if (ler(CHAVE_FIM_PENDENTE) !== null) await enviarFim();
          const sessao = await autenticar();
          marcar(CHAVE_FIM_PENDENTE, null);
          marcar(CHAVE_BLOQUEIO_PENDENTE, null);
          pinPorEnviar = null;
          falhasLocais = 0;
          esgotado = false;
          if (verificador && verificador.utilizadorId !== sessao.perfil.id) verificador = null;
          return sessao;
        } finally {
          aEntrar = false;
        }
      });
    },

    /** `false` se o servidor não confirmou: fica a marca e repete-se depois. */
    terminar(): Promise<boolean> {
      geracao += 1;
      esquecerPin();
      marcar(CHAVE_FIM_PENDENTE, 'sim');
      marcar(CHAVE_BLOQUEIO_PENDENTE, null);
      return enviarFim();
    },

    concluirFim(): Promise<boolean> {
      if (ler(CHAVE_FIM_PENDENTE) === null) return Promise.resolve(true);
      if (aEntrar) return Promise.resolve(false);
      return enviarFim();
    },
  };
}

export const sessaoDispositivo = criarSessaoDispositivo(
  typeof window !== 'undefined' && window.localStorage ? window.localStorage : null,
);
