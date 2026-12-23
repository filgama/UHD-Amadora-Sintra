export interface ValorPeriodo {
  mes: number | null;
  acumulado: number | null;
  /** 12 posições (janeiro a dezembro); `null` nos meses futuros. */
  serie: (number | null)[];
}
export type Unidade = 'n' | '%' | 'dias' | 'km';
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
  chave: 'referenciacao' | 'producao' | 'visitas';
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
  'A alta só é registada quando a visita é cancelada por regresso ao SU; enquanto não houver registo de alta, os números de Produção são indicativos.';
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
