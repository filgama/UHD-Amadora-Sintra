export interface ValorPeriodo {
  mes: number | null;
  acumulado: number | null;
  /** 12 posições (janeiro a dezembro); `null` nos meses futuros. */
  serie: (number | null)[];
}
/** `media`: número com uma casa decimal, sem unidade. */
export type Unidade = 'n' | 'media' | '%' | 'dias' | 'km';
export interface LinhaIndicador {
  chave: string;
  rotulo: string;
  unidade: Unidade;
  valor: ValorPeriodo;
  /** 1 = sub-linha da linha anterior. */
  nivel?: 1;
  nota?: string;
}
export interface SeccaoMetricas {
  chave: 'referenciacao' | 'producao' | 'visitas' | 'norma';
  titulo: string;
  linhas: LinhaIndicador[];
}
export interface ContagemFormulario {
  registosMes: number;
  registosAcum: number;
  doentesMes: number;
  doentesAcum: number;
}
export interface LinhaResposta extends ContagemFormulario {
  valor: string;
  rotulo: string;
}
export interface TabelaPergunta {
  campo: string;
  pergunta: string;
  multipla: boolean;
  linhas: LinhaResposta[];
  semResposta: ContagemFormulario;
}
export interface FormularioMetricas {
  chave: 'avaliacao_uhd' | 'monitorizacao_visita';
  nome: string;
  totais: ContagemFormulario;
  perguntas: TabelaPergunta[];
  serieRegistos: number[];
}
export interface ResultadoMetricas {
  ano: number;
  mes: number;
  /** YYYY-MM-DD, último dia contado. */
  ateDia: string;
  /** ISO. */
  extraidoEm: string;
  seccoes: SeccaoMetricas[];
  formularios: FormularioMetricas[];
}

/** Nota sob a tabela «Produção» (ecrã e folha «Mês» do Excel). */
export const NOTA_PRODUCAO =
  'Altas registadas na app pela equipa (a alta oficial é a do SClínico).';
/** Com menos respostas do que isto, a média quase identificava quem respondeu. */
export const MIN_RESPOSTAS_SATISFACAO = 5;
/** Texto de um indicador da norma sem doentes na conta: nunca 0%. */
export const SEM_DADOS = 'sem dados';
/** Nota do formulário «Monitorização de visita» (ecrã e folha do Excel). */
export const NOTA_MONITORIZACAO =
  'Nas perguntas da visita presencial, os registos só telefónicos contam em "Sem resposta" (e vice-versa).';

export const MESES_PT: readonly string[] = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
