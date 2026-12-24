import { Router, type Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ErroComando, type ContextoComando, type DefinicaoComando, type EstadoDominio } from '../../shared/estado';
import { COMANDOS } from '../../src/dominio/comandos';
import { BLOQUEIO_COMANDOS } from '../db/bloqueios';
import type { Db, Tx } from '../db/cliente';
import { comandosProcessados } from '../db/esquema';
import { ConflitoVersaoError } from '../estado/erros';
import { carregarEstado, comTransacao, persistirDiferencas, reporEstadoDemo } from '../estado/repositorio';
import { registarAcesso } from './auditoria';
import { estadoParaPerfil } from './estadoParaPerfil';

/** Tentativas totais de um comando `intencao` perante `ConflitoVersaoError` (cada uma numa transação nova). */
const MAX_TENTATIVAS_INTENCAO = 3;

const pedidoSchema = z.object({ idComando: z.uuid(), entrada: z.unknown() });

const STATUS_ERRO_COMANDO: Record<ErroComando['codigo'], number> = {
  invalido: 400,
  proibido: 403,
  nao_encontrado: 404,
  conflito: 409,
};

/** check_violation, foreign_key_violation, not_null_violation, string_data_right_truncation, numeric_value_out_of_range, invalid_text_representation. */
const CODIGOS_PG_DADOS_INVALIDOS = new Set(['23514', '23503', '23502', '22001', '22003', '22P02']);

/** Código SQLSTATE do erro do PostgreSQL (o Drizzle embrulha-o em `cause`). */
function codigoPg(e: unknown): string | undefined {
  for (let atual = e, n = 0; atual && n < 5; atual = (atual as { cause?: unknown }).cause, n++) {
    const codigo = (atual as { code?: unknown }).code;
    if (typeof codigo === 'string') return codigo;
  }
  return undefined;
}

/** O `idComando` já está registado (por este ou por outro pedido concorrente que entretanto fez commit). */
class ComandoJaProcessado extends Error {}
/** `entrada.versao` de um `edicao_registo` não corresponde à versão guardada. */
class VersaoDesatualizada extends Error {}

interface Resposta {
  estado: EstadoDominio;
  mensagem?: string;
  dados?: unknown;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Comando = DefinicaoComando<any>;

async function executarNaTransacao(
  tx: Tx,
  def: Comando,
  entrada: unknown,
  idComando: string,
  ctx: ContextoComando,
  ip: string | undefined,
): Promise<Resposta> {
  const utilizadorId = ctx.perfil.id;
  // Comandos em série: as validações que dependem de outros registos (ex.: camas livres) veem o estado
  // já gravado pelos comandos concorrentes. Também evita deadlocks (40P01) entre escritas cruzadas.
  await tx.execute(sql`select pg_advisory_xact_lock(${BLOQUEIO_COMANDOS})`);
  // Depois: a PK serializa pedidos concorrentes com o mesmo idComando (o segundo espera pelo commit do primeiro).
  const inserido = await tx
    .insert(comandosProcessados)
    .values({ idComando, nome: def.nome, utilizadorId })
    .onConflictDoNothing()
    .returning({ idComando: comandosProcessados.idComando });
  if (inserido.length === 0) throw new ComandoJaProcessado();

  const antes = await carregarEstado(tx, ctx.agora);
  if (def.tipo === 'edicao_registo') {
    const atual = def.versaoAtual?.(antes, entrada);
    if (atual === undefined) throw new ErroComando('nao_encontrado', 'Registo a editar não encontrado.');
    if ((entrada as { versao?: unknown }).versao !== atual) throw new VersaoDesatualizada();
  }

  const resultado = def.executar(antes, entrada, ctx);
  const reposicaoTotal = (resultado.dados as { reposicaoTotal?: unknown } | undefined)?.reposicaoTotal === true;
  const ids = reposicaoTotal
    ? (await reporEstadoDemo(tx, ctx.agora), [])
    : await persistirDiferencas(tx, antes, resultado.estado, { utilizadorId, agora: ctx.agora });

  const acao = `comando:${def.nome}`;
  if (ids.length === 0) await registarAcesso(tx, { utilizadorId, acao, ip });
  for (const entidadeId of ids) await registarAcesso(tx, { utilizadorId, acao, entidadeId, ip });

  // Recarregar: a resposta leva as `versao` acabadas de gravar (o cliente precisa delas para a próxima edição).
  const estado = await carregarEstado(tx, ctx.agora);
  return {
    estado: estadoParaPerfil(estado, ctx.perfil),
    ...(resultado.mensagem !== undefined ? { mensagem: resultado.mensagem } : {}),
    ...(resultado.dados !== undefined ? { dados: resultado.dados } : {}),
  };
}

export function rotasComandos(db: Db, agora: () => Date, modoDemo: boolean, registo: (msg: string) => void): Router {
  const r = Router();

  r.post('/comandos/:nome', async (req, res) => {
    const nome = req.params.nome;
    const def = Object.hasOwn(COMANDOS, nome) ? COMANDOS[nome] : undefined;
    if (!def) {
      res.status(404).json({ erro: 'comando_desconhecido' });
      return;
    }
    const pedido = pedidoSchema.safeParse(req.body);
    const entrada = pedido.success ? def.entrada.safeParse(pedido.data.entrada) : undefined;
    if (!pedido.success || !entrada?.success) {
      const detalhes = !pedido.success ? pedido.error.issues : entrada!.error!.issues;
      res.status(400).json({ erro: 'pedido_invalido', detalhes });
      return;
    }
    const ctx: ContextoComando = { perfil: req.perfil!, agora: agora(), modoDemo };
    if (!def.permitido(ctx.perfil, ctx)) {
      res.status(403).json({ erro: 'proibido' });
      return;
    }
    const { idComando } = pedido.data;
    const falhaInterna = (comando: string, e: unknown) => {
      const codigo = codigoPg(e);
      // Só nome e SQLSTATE: a mensagem do Drizzle inclui a query e os parâmetros (dados de doentes).
      registo(`Erro no comando ${comando}: ${e instanceof Error ? e.name : typeof e}${codigo ? ` (SQLSTATE ${codigo})` : ''}`);
      if (!res.headersSent) res.status(500).json({ erro: 'erro_interno' });
    };

    const tentativas = def.tipo === 'intencao' ? MAX_TENTATIVAS_INTENCAO : 1;
    for (let tentativa = 1; ; tentativa++) {
      try {
        const resposta = await comTransacao(db, (tx) => executarNaTransacao(tx, def, entrada.data, idComando, ctx, req.ip));
        res.json(resposta);
        return;
      } catch (e) {
        if (e instanceof ComandoJaProcessado) {
          await responderJaProcessado(db, idComando, def.nome, ctx, res).catch((e2: unknown) => falhaInterna(def.nome, e2));
          return;
        }
        if (e instanceof ConflitoVersaoError && tentativa < tentativas) continue;
        if (e instanceof ConflitoVersaoError || e instanceof VersaoDesatualizada) {
          res.status(409).json({ erro: 'conflito_versao' });
          return;
        }
        if (e instanceof ErroComando) {
          res.status(STATUS_ERRO_COMANDO[e.codigo]).json({ erro: e.codigo, mensagem: e.message });
          return;
        }
        const codigo = codigoPg(e);
        if (codigo && CODIGOS_PG_DADOS_INVALIDOS.has(codigo)) {
          res.status(400).json({ erro: 'restricao_violada' });
          return;
        }
        falhaInterna(def.nome, e);
        return;
      }
    }
  });

  return r;
}

/** Repetição do mesmo `idComando`: mesmo utilizador e comando → 200 com o estado atual; caso contrário 409. */
async function responderJaProcessado(
  db: Db,
  idComando: string,
  nome: string,
  ctx: ContextoComando,
  res: Response,
): Promise<void> {
  const estado = await comTransacao(db, async (tx) => {
    const [linha] = await tx.select().from(comandosProcessados).where(eq(comandosProcessados.idComando, idComando));
    if (!linha || linha.utilizadorId !== ctx.perfil.id || linha.nome !== nome) return null;
    return carregarEstado(tx, ctx.agora);
  });
  if (!estado) {
    res.status(409).json({ erro: 'id_comando_reutilizado' });
    return;
  }
  res.json({ estado: estadoParaPerfil(estado, ctx.perfil) });
}
