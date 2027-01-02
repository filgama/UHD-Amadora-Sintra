import { Router, type Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ErroComando, type ContextoComando, type DefinicaoComando, type EstadoDominio } from '../../shared/estado';
import { COMANDOS } from '../../src/dominio/comandos';
import { BLOQUEIO_COMANDOS } from '../db/bloqueios';
import type { Db, Tx } from '../db/cliente';
import { baseIndisponivel, codigoPg } from '../db/erros';
import { comandosProcessados } from '../db/esquema';
import { ConflitoVersaoError } from '../estado/erros';
import { criarFila, type LerEstado } from '../estado/leituraPartilhada';
import { carregarEstado, comTransacao, persistirDiferencas, reporEstadoDemo } from '../estado/repositorio';
import { registarAcesso } from './auditoria';

/** Tentativas totais de um comando `intencao` perante `ConflitoVersaoError` (cada uma numa transação nova). */
const MAX_TENTATIVAS_INTENCAO = 3;

const pedidoSchema = z.object({ idComando: z.uuid(), entrada: z.unknown() });

const STATUS_ERRO_COMANDO: Record<ErroComando['codigo'], number> = {
  invalido: 400,
  proibido: 403,
  nao_encontrado: 404,
  conflito: 409,
};

/** check_violation, foreign_key_violation, not_null_violation, string_data_right_truncation, numeric_value_out_of_range, invalid_text_representation, character_not_in_repertoire, untranslatable_character. */
const CODIGOS_PG_DADOS_INVALIDOS = new Set(['23514', '23503', '23502', '22001', '22003', '22P02', '22021', '22P05']);

/**
 * Texto colado de outros programas pode trazer caracteres que o PostgreSQL não guarda (`\u0000` e metades de
 * emojis). São invisíveis: tiram-se, em vez de recusar a nota inteira.
 */
export function limparTexto(v: unknown): unknown {
  if (typeof v === 'string') return Buffer.from(v.replaceAll('\u0000', '')).toString();
  if (Array.isArray(v)) return v.map(limparTexto);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limparTexto(x)]));
  return v;
}

/** O `idComando` já está registado (por este ou por outro pedido concorrente que entretanto fez commit). */
class ComandoJaProcessado extends Error {}
/** `entrada.versao` de um `edicao_registo` não corresponde à versão guardada. */
class VersaoDesatualizada extends Error {}

interface Execucao {
  /** O estado como o comando o deixou (sem as `versao` novas). */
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
): Promise<Execucao> {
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

  return resultado;
}

/** Uma leitura falhada não pode parecer uma gravação falhada: tenta outra vez antes de desistir. */
const lerComRepeticao = (lerEstado: LerEstado) => lerEstado().catch(() => lerEstado());

/** `{ estado, … }` com o estado já em JSON. */
function enviar(res: Response, estadoJson: string, resto: { mensagem?: string; dados?: unknown } = {}): void {
  const outros = JSON.stringify(resto).slice(1, -1);
  res.type('json').send(`{"estado":${estadoJson}${outros && `,${outros}`}}`);
}

export function rotasComandos(
  db: Db,
  agora: () => Date,
  modoDemo: boolean,
  registo: (msg: string) => void,
  lerEstado: LerEstado,
): Router {
  const r = Router();
  // Os comandos gravam um de cada vez (BLOQUEIO_COMANDOS). Esperam aqui, sem ocupar ligações à base: senão quem
  // espera esgota o pool e param também as leituras e os logins. O bloqueio na base serve para várias instâncias.
  const naVez = criarFila();

  r.post('/comandos/:nome', async (req, res) => {
    const nome = req.params.nome;
    const def = Object.hasOwn(COMANDOS, nome) ? COMANDOS[nome] : undefined;
    if (!def) {
      res.status(404).json({ erro: 'comando_desconhecido' });
      return;
    }
    const pedido = pedidoSchema.safeParse(req.body);
    const entrada = pedido.success ? def.entrada.safeParse(limparTexto(pedido.data.entrada)) : undefined;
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
      if (res.headersSent) return;
      if (baseIndisponivel(e)) res.status(503).json({ erro: 'base_indisponivel' });
      else res.status(500).json({ erro: 'erro_interno' });
    };

    const tentativas = def.tipo === 'intencao' ? MAX_TENTATIVAS_INTENCAO : 1;
    for (let tentativa = 1; ; tentativa++) {
      try {
        const { estado, mensagem, dados } = await naVez(() =>
          comTransacao(db, (tx) => executarNaTransacao(tx, def, entrada.data, idComando, ctx, req.ip)),
        );
        // Já está gravado. A resposta leva o estado lido depois, com as `versao` novas (a próxima edição precisa delas);
        // se não der para ler, segue o que o comando calculou: um erro faria a pessoa repetir um registo que já existe.
        const json = await lerComRepeticao(lerEstado).then((l) => l.json, () => JSON.stringify(estado));
        enviar(res, json, { mensagem, dados });
        return;
      } catch (e) {
        if (e instanceof ComandoJaProcessado) {
          await responderJaProcessado(db, lerEstado, idComando, def.nome, ctx, res).catch((e2: unknown) => falhaInterna(def.nome, e2));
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
  lerEstado: LerEstado,
  idComando: string,
  nome: string,
  ctx: ContextoComando,
  res: Response,
): Promise<void> {
  const [linha] = await db.select().from(comandosProcessados).where(eq(comandosProcessados.idComando, idComando));
  if (!linha || linha.utilizadorId !== ctx.perfil.id || linha.nome !== nome) {
    res.status(409).json({ erro: 'id_comando_reutilizado' });
    return;
  }
  enviar(res, (await lerComRepeticao(lerEstado)).json);
}
