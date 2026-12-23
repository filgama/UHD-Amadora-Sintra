import { sql } from 'drizzle-orm';
import type { ContagemFormulario, FormularioMetricas, LinhaResposta, TabelaPergunta } from '../../shared/metricas';
import { PERGUNTAS_AVALIACAO, PERGUNTAS_MONITORIZACAO, type PerguntaFormulario } from '../../shared/perguntasFormularios';
import type { Tx } from '../db/cliente';
import { hojeLisboa, limitesDoMes } from './periodo';

/** Colunas (não jsonb) que também são perguntas, com o nome SQL. */
const COLUNAS: Record<string, string> = { tipoAvaliacao: 'tipo_avaliacao::text', admissaoUhd: 'admissao_uhd::text' };

interface Registo {
  dia: string; // YYYY-MM-DD (Lisboa)
  doente: string;
  respostas: unknown[]; // alinhado com as perguntas
}

/** Só lê a data, o identificador do doente e os campos das perguntas (nunca nomes, moradas ou texto livre). */
async function lerRegistos(tx: Tx, tabela: 'avaliacao' | 'monitorizacao', perguntas: PerguntaFormulario[], de: string, ate: string): Promise<Registo[]> {
  const campos = perguntas
    .map((p, i) => {
      const col = COLUNAS[p.campo];
      return col ? `t.${col} as c${i}` : `t.dados #> '{${p.campo.split('.').join(',')}}' as c${i}`;
    })
    .join(', ');
  const dia = sql.raw(`(t.criado_em at time zone 'Europe/Lisbon')::date`);
  const lista = sql.raw(campos);
  const consulta =
    tabela === 'avaliacao'
      ? sql`select ${dia}::text as dia, t.processo as doente, ${lista} from avaliacoes_uhd t where ${dia} between ${de}::date and ${ate}::date`
      : sql`select ${dia}::text as dia, e.doente_id::text as doente, ${lista}
         from monitorizacoes_visita t join episodios_uhd e on e.id = t.episodio_id where ${dia} between ${de}::date and ${ate}::date`;
  const r = await tx.execute(consulta);
  return (r.rows as Array<Record<string, unknown>>).map((l) => ({
    dia: String(l.dia),
    doente: String(l.doente),
    respostas: perguntas.map((_, i) => l[`c${i}`]),
  }));
}

/** Valores respondidos de um registo; vazio = sem resposta. */
function valores(r: unknown): string[] {
  const lista = Array.isArray(r) ? r : [r];
  return lista.filter((v) => v !== null && v !== undefined && v !== '').map((v) => String(v));
}

class Contador {
  registos = { mes: 0, acum: 0 };
  doentes = { mes: new Set<string>(), acum: new Set<string>() };
  somar(doente: string, noMes: boolean, noAcum: boolean): void {
    if (noMes) {
      this.registos.mes++;
      this.doentes.mes.add(doente);
    }
    if (noAcum) {
      this.registos.acum++;
      this.doentes.acum.add(doente);
    }
  }
  resultado(): ContagemFormulario {
    return {
      registosMes: this.registos.mes,
      registosAcum: this.registos.acum,
      doentesMes: this.doentes.mes.size,
      doentesAcum: this.doentes.acum.size,
    };
  }
}

function tabela(p: PerguntaFormulario, registos: Registo[], indice: number, noMes: (d: string) => boolean, noAcum: (d: string) => boolean): TabelaPergunta {
  const porValor = new Map<string, Contador>(p.opcoes.map((o) => [o.valor, new Contador()]));
  const sem = new Contador();
  for (const r of registos) {
    const vs = [...new Set(valores(r.respostas[indice]))];
    const m = noMes(r.dia);
    const a = noAcum(r.dia);
    if (vs.length === 0) sem.somar(r.doente, m, a);
    for (const v of vs) {
      let c = porValor.get(v);
      if (!c) porValor.set(v, (c = new Contador()));
      c.somar(r.doente, m, a);
    }
  }
  const rotulos = new Map(p.opcoes.map((o) => [o.valor, o.rotulo]));
  const linhas: LinhaResposta[] = [...porValor.entries()].map(([valor, c]) => ({
    valor,
    rotulo: rotulos.get(valor) ?? valor,
    ...c.resultado(),
  }));
  return { campo: p.campo, pergunta: p.pergunta, multipla: p.multipla, linhas, semResposta: sem.resultado() };
}

function formulario(
  chave: FormularioMetricas['chave'],
  nome: string,
  perguntas: PerguntaFormulario[],
  registos: Registo[],
  ano: number,
  noMes: (d: string) => boolean,
  noAcum: (d: string) => boolean
): FormularioMetricas {
  const totais = new Contador();
  const serie = new Array<number>(12).fill(0);
  for (const r of registos) {
    totais.somar(r.doente, noMes(r.dia), noAcum(r.dia));
    if (r.dia.startsWith(`${ano}-`)) serie[Number(r.dia.slice(5, 7)) - 1]++;
  }
  return {
    chave,
    nome,
    totais: totais.resultado(),
    perguntas: perguntas.map((p, i) => tabela(p, registos, i, noMes, noAcum)),
    serieRegistos: serie,
  };
}

/**
 * Tabelas por pergunta dos dois formulários. Mês = `criado_em` (dia de Lisboa) no mês escolhido (cortado em hoje; mês
 * futuro = 0); acumulado = 1 jan até ao fim do mês (cortado em hoje); série = registos por mês, jan–dez.
 */
export async function calcularFormularios(tx: Tx, ano: number, mes: number, agora: Date): Promise<FormularioMetricas[]> {
  const hoje = hojeLisboa(agora);
  const limMes = limitesDoMes(ano, mes, hoje);
  const inicioAno = `${ano}-01-01`;
  const fimAcum = limMes ? limMes.fim : hoje;
  const fimLeitura = hoje < `${ano}-12-31` ? hoje : `${ano}-12-31`;

  const noMes = (d: string) => !!limMes && d >= limMes.inicio && d <= limMes.fim;
  const noAcum = (d: string) => d >= inicioAno && d <= fimAcum;

  const ler = (t: 'avaliacao' | 'monitorizacao', ps: PerguntaFormulario[]) =>
    inicioAno <= fimLeitura ? lerRegistos(tx, t, ps, inicioAno, fimLeitura) : Promise.resolve([] as Registo[]);
  const aval = await ler('avaliacao', PERGUNTAS_AVALIACAO);
  const mon = await ler('monitorizacao', PERGUNTAS_MONITORIZACAO);
  return [
    formulario('avaliacao_uhd', 'Avaliação UHD', PERGUNTAS_AVALIACAO, aval, ano, noMes, noAcum),
    formulario('monitorizacao_visita', 'Monitorização de visita', PERGUNTAS_MONITORIZACAO, mon, ano, noMes, noAcum),
  ];
}
