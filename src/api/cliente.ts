import type { EstadoDominio, ResultadoComando } from '../../shared/estado';
import type { SessaoAD } from '../types/uhd';
import { novoId } from '../dominio/id';

/**
 * Erro de um pedido à API.
 * - `estado`: código HTTP (0 quando o pedido nem chegou ao servidor).
 * - `codigo`: o campo `erro` da resposta (ex.: `conflito_versao`, `sessao_expirada`), `rede` quando o servidor
 *   não foi alcançado (falha de fetch ou gateway 502/503/504) e `erro_http` quando a resposta não traz JSON.
 */
export class ErroApi extends Error {
  constructor(
    public readonly estado: number,
    public readonly codigo: string,
    public readonly mensagem?: string,
    public readonly detalhes?: unknown,
  ) {
    super(mensagem ?? codigo);
    this.name = 'ErroApi';
  }
}

export const ESTADOS_GATEWAY = new Set([502, 503, 504]);

/** Cabeçalho das leituras automáticas (polling): não contam como atividade do utilizador no servidor. */
export const CABECALHO_ATUALIZACAO = 'X-UHD-Atualizacao';

/**
 * Com rede fraca um pedido pode nunca acabar. Passado este tempo conta como falta de ligação: o registo vai para a
 * fila e, se afinal tinha chegado, o `idComando` impede que fique em duplicado.
 */
export const PRAZO_PEDIDO_MS = 15_000;

let aoBloquear: (() => void) | null = null;

/** Quem quer saber que o servidor respondeu «sessão bloqueada» a um pedido (o ecrã tem de bloquear). */
export function definirAoBloquear(ouvinte: (() => void) | null): void {
  aoBloquear = ouvinte;
}

export async function pedido<T>(
  metodo: 'GET' | 'POST' | 'DELETE',
  caminho: string,
  corpo?: unknown,
  cabecalhosExtra: Record<string, string> = {},
  sinal?: AbortSignal,
): Promise<T> {
  const prazo = new AbortController();
  const cancelar = () => prazo.abort();
  sinal?.addEventListener('abort', cancelar);
  if (sinal?.aborted) cancelar();
  const relogio = setTimeout(cancelar, PRAZO_PEDIDO_MS);
  let resposta: Response;
  let json: unknown;
  try {
    resposta = await fetch(`/api${caminho}`, {
      method: metodo,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...cabecalhosExtra,
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: prazo.signal,
    });
    const texto = await resposta.text();
    try {
      json = JSON.parse(texto);
    } catch {
      json = undefined;
    }
  } catch {
    throw new ErroApi(0, 'rede', 'Sem ligação ao servidor.');
  } finally {
    clearTimeout(relogio);
    sinal?.removeEventListener('abort', cancelar);
  }
  if (resposta.status === 204) return undefined as T;
  if (resposta.ok) {
    if (json === undefined) throw new ErroApi(resposta.status, 'erro_http', 'Resposta inválida do servidor.');
    return json as T;
  }
  if (ESTADOS_GATEWAY.has(resposta.status)) throw new ErroApi(resposta.status, 'rede', 'Servidor indisponível.');
  const erro = (json ?? {}) as { erro?: unknown; mensagem?: unknown; detalhes?: unknown };
  if (typeof erro.erro !== 'string') throw new ErroApi(resposta.status, 'erro_http');
  if (erro.erro === 'sessao_bloqueada') aoBloquear?.();
  throw new ErroApi(resposta.status, erro.erro, typeof erro.mensagem === 'string' ? erro.mensagem : undefined, erro.detalhes);
}

/** UUID v4 para `idComando` (funciona fora de contextos seguros; ver `novoId`). */
export const gerarIdComando = novoId;

/**
 * Estado partilhado. `auto: true` só no polling: o servidor não o conta como atividade, para o timeout de
 * inatividade da sessão continuar a correr enquanto o separador está aberto sem uso.
 */
export function obterEstado(opcoes: { auto?: boolean } = {}): Promise<EstadoDominio> {
  return pedido<EstadoDominio>('GET', '/estado', undefined, opcoes.auto ? { [CABECALHO_ATUALIZACAO]: 'auto' } : {});
}

/**
 * Executa um comando no servidor. `idComando` identifica a ação do utilizador: gera-se uma vez por ação e
 * reenvia-se o mesmo numa repetição (ex.: após desbloquear a sessão), para o servidor não executar duas vezes.
 * Uma repetição já processada devolve só `{ estado }` (sem `mensagem`/`dados`).
 */
export function executarComando<D = unknown>(
  nome: string,
  entrada: unknown,
  idComando: string = gerarIdComando(),
): Promise<ResultadoComando<D>> {
  return pedido<ResultadoComando<D>>('POST', `/comandos/${encodeURIComponent(nome)}`, { idComando, entrada });
}

export function iniciarSessao(identificador: string, palavraPasse: string): Promise<SessaoAD> {
  return pedido<SessaoAD>('POST', '/sessao', { identificador, palavraPasse });
}

/**
 * Palavra-passe dos atalhos "Acesso Rápido" dos perfis de demonstração. Só resulta com `AUTH_MODO=piloto`
 * (o servidor aceita qualquer palavra-passe com ≥ 4 caracteres); com um autenticador real é recusada.
 */
const PALAVRA_PASSE_ACESSO_RAPIDO_PILOTO = 'acesso-rapido-piloto';

export function iniciarSessaoAcessoRapido(identificador: string): Promise<SessaoAD> {
  return iniciarSessao(identificador, PALAVRA_PASSE_ACESSO_RAPIDO_PILOTO);
}

/** Texto para o utilizador quando o login/reautenticação falha (o servidor nunca revela o motivo exato). */
export function descreverErroAutenticacao(e: unknown): string {
  if (e instanceof ErroApi) {
    if (e.codigo === 'rede') return 'Sem ligação ao servidor. Verifique a rede e tente novamente.';
    if (e.estado === 401) return 'Credenciais inválidas ou sem autorização.';
    if (e.codigo === 'sessao_de_outro_profissional') return 'Esta sessão pertence a outro profissional. Use "Terminar Sessão".';
    if (e.codigo === 'demasiadas_tentativas') {
      const minutos = (e.detalhes as { minutosEspera?: number } | undefined)?.minutosEspera ?? 15;
      return `Demasiadas tentativas. Tente de novo daqui a ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`;
    }
    if (e.estado === 400) return 'Introduza o utilizador e a palavra-passe.';
  }
  return 'Não foi possível iniciar sessão. Tente novamente.';
}

/** Se este servidor é o de treino. Público: a página de entrada precisa de o saber. */
export async function obterTreino(): Promise<boolean> {
  return (await pedido<{ treino: boolean }>('GET', '/ambiente')).treino;
}

/** Sessão atual, ou `null` se não há sessão válida (401). */
export async function obterSessao(): Promise<SessaoAD | null> {
  try {
    return await pedido<SessaoAD>('GET', '/sessao');
  } catch (e) {
    if (e instanceof ErroApi && e.estado === 401) return null;
    throw e;
  }
}

export async function terminarSessao(): Promise<void> {
  await pedido<void>('DELETE', '/sessao');
}
