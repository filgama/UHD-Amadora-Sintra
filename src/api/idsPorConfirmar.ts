import type { ErroApi } from './cliente';

/**
 * Comandos que alternam ou acrescentam: repeti-los depois de ver um estado novo é uma ação nova. Os restantes
 * mantêm o `idComando` até o servidor responder (ex.: uma avaliação não pode ser gravada duas vezes).
 */
const COMANDOS_RELATIVOS = new Set([
  'toggleEquipaAtiva',
  'toggleItemMala',
  'avancarEstadoEquipamento',
  'reordenarParagem',
  'transferirDoenteEquipa',
  'alterarPrescricaoServidor',
  'otimizarRotas',
  'gerarHL7',
  'simularRegressoSU',
  'registarAtrasoCascata',
  'anularAlta',
]);

/** Mudam a cada toque sem mudarem a ação: ficam fora da comparação. */
const CAMPOS_DO_MOMENTO = new Set(['registadoEm', 'medidoEm', 'estadoRede', 'modoAviao']);

/** A mesma ação com a mesma entrada dá a mesma chave, seja qual for a ordem dos campos. */
function chaveAcao(nome: string, entrada: unknown): string {
  return JSON.stringify([nome, entrada], (campo, valor: unknown) => {
    if (CAMPOS_DO_MOMENTO.has(campo)) return undefined;
    if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return valor;
    return Object.fromEntries(Object.entries(valor).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  });
}

/** O registo a que a ação diz respeito ('' nas que são gerais). */
function alvoDe(entrada: unknown): string {
  const e = (entrada ?? {}) as Record<string, unknown>;
  return String(e.candidatoId ?? e.episodioId ?? e.pedidoId ?? e.id ?? '');
}

/** Sem resposta legível não se sabe se o servidor gravou. Um 4xx ou 5xx com resposta é definitivo. */
export function resultadoDesconhecido(erro: ErroApi): boolean {
  return erro.codigo === 'rede' || (erro.codigo === 'erro_http' && erro.estado >= 200 && erro.estado < 300);
}

/**
 * `idComando` das ações cuja resposta não chegou. Repetir a ação reutiliza-o, para o servidor não a gravar duas
 * vezes. Só em memória: a entrada tem dados de doentes.
 */
export function criarIdsPorConfirmar(gerar: () => string) {
  const porChave = new Map<string, { idComando: string; nome: string; alvo: string }>();

  return {
    /**
     * O `idComando` a enviar: o da tentativa sem resposta, se houver, senão um novo. Uma ação diferente sobre o
     * mesmo registo substitui a que ficou sem resposta: voltar depois à primeira (A, B, A) já é uma ação nova.
     */
    idPara(nome: string, entrada: unknown): string {
      const anterior = porChave.get(chaveAcao(nome, entrada));
      if (anterior) return anterior.idComando;
      const alvo = alvoDe(entrada);
      for (const [chave, v] of porChave) if (v.nome === nome && v.alvo === alvo) porChave.delete(chave);
      return gerar();
    },

    /** Este pedido já foi enviado antes e ficou sem resposta. */
    porResponder: (idComando: string): boolean => [...porChave.values()].some((v) => v.idComando === idComando),

    /** A resposta não chegou. */
    semResposta(nome: string, entrada: unknown, idComando: string): void {
      porChave.set(chaveAcao(nome, entrada), { idComando, nome, alvo: alvoDe(entrada) });
    },

    /** O servidor respondeu, ou a ação passou para a fila offline. */
    libertar(idComando: string): void {
      for (const [chave, v] of porChave) if (v.idComando === idComando) porChave.delete(chave);
    },

    /** Chegou um estado novo do servidor: a pessoa vê o resultado, um novo toque é uma ação nova. */
    estadoAtualizado(): void {
      for (const [chave, v] of porChave) if (COMANDOS_RELATIVOS.has(v.nome)) porChave.delete(chave);
    },
  };
}
