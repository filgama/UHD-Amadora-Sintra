import writeXlsxFile from 'write-excel-file/node';
import type { Cell, Row } from 'write-excel-file/node';
import { MESES_PT, type ContagemFormulario, type LinhaIndicador, type ResultadoMetricas } from '../../shared/metricas';

export function nomeFicheiroMetricas(ano: number, mes: number): string {
  return `UHD – Métricas – ${MESES_PT[mes - 1]} ${ano}.xlsx`;
}

/** `Content-Disposition` com `filename` ASCII (fallback) e `filename*` UTF-8 (RFC 5987/6266). */
export function contentDispositionAnexo(nome: string): string {
  const ascii = nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '-')
    .replace(/["\\]/g, '');
  const utf8 = encodeURIComponent(nome).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

const NEGRITO = { fontWeight: 'bold' as const };
const cab = (value: string): Cell => ({ value, fontWeight: 'bold', backgroundColor: '#e5e7eb' });
const negrito = (value: string): Cell => ({ value, ...NEGRITO });

const FORMATO: Record<LinhaIndicador['unidade'], string | undefined> = { n: '0', '%': '0.0"%"', dias: '0.0', km: '0.0' };

function valor(l: LinhaIndicador, v: number | null): Cell {
  if (v === null) return null;
  return { value: v, type: Number, format: FORMATO[l.unidade], align: 'right' };
}
const rotulo = (l: LinhaIndicador) => (l.nivel ? '  ' : '') + l.rotulo;
const num = (v: number): Cell => ({ value: v, type: Number, format: '0', align: 'right' });

function formatarLisboa(iso: string): string {
  return new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
}

function folhaMes(r: ResultadoMetricas, extraidoPor: string): { sheet: string; data: Row[]; columns: { width: number }[] } {
  const data: Row[] = [
    [{ value: 'UHD – Métricas', fontWeight: 'bold', fontSize: 14 }],
    [negrito('Mês'), `${MESES_PT[r.mes - 1]} ${r.ano}`],
    [negrito('Dados até'), r.ateDia],
    [negrito('Extraído em'), formatarLisboa(r.extraidoEm)],
    [negrito('Extraído por'), extraidoPor],
  ];
  const notas = new Set<string>();
  for (const s of r.seccoes) {
    data.push([], [{ value: s.titulo, fontWeight: 'bold', fontSize: 12 }], [cab('Indicador'), cab('Mês'), cab('Acumulado')]);
    for (const l of s.linhas) {
      data.push([rotulo(l), valor(l, l.valor.mes), valor(l, l.valor.acumulado)]);
      if (l.nota) notas.add(l.nota);
    }
  }
  if (notas.size) {
    data.push([], [negrito('Notas')]);
    for (const n of notas) data.push([n]);
  }
  return { sheet: 'Mês', data, columns: [{ width: 52 }, { width: 14 }, { width: 14 }] };
}

function folhaAno(r: ResultadoMetricas): { sheet: string; data: Row[]; columns: { width: number }[] } {
  const data: Row[] = [[cab('Indicador'), ...MESES_PT.map(cab), cab('Ano')]];
  for (const s of r.seccoes) {
    data.push([negrito(s.titulo)]);
    for (const l of s.linhas) {
      // «Ano»: acumulado de dezembro ou do último mês com dados (o acumulado do mês escolhido não serve se este for anterior).
      let ultimo: number | null = null;
      for (const v of l.valor.serie) if (v !== null) ultimo = v;
      data.push([rotulo(l), ...l.valor.serie.map((v) => valor(l, v)), valor(l, l.valor.acumulado ?? ultimo)]);
    }
  }
  return { sheet: 'Ano', data, columns: [{ width: 52 }, ...Array.from({ length: 13 }, () => ({ width: 11 }))] };
}

const contagens = (c: ContagemFormulario): Cell[] => [num(c.registosMes), num(c.registosAcum), num(c.doentesMes), num(c.doentesAcum)];
const CAB_CONTAGENS = ['Registos (mês)', 'Registos (acumulado)', 'Doentes (mês)', 'Doentes (acumulado)'];

function folhaFormulario(f: ResultadoMetricas['formularios'][number]): { sheet: string; data: Row[]; columns: { width: number }[] } {
  const data: Row[] = [
    [{ value: f.nome, fontWeight: 'bold', fontSize: 14 }],
    [],
    [cab('Totais'), ...CAB_CONTAGENS.map(cab)],
    ['Total', ...contagens(f.totais)],
  ];
  for (const p of f.perguntas) {
    data.push([], [negrito(p.pergunta + (p.multipla ? ' (resposta múltipla)' : ''))], [cab('Resposta'), ...CAB_CONTAGENS.map(cab)]);
    for (const l of p.linhas) data.push([l.rotulo, ...contagens(l)]);
    data.push(['Sem resposta', ...contagens(p.semResposta)]);
  }
  return { sheet: f.nome, data, columns: [{ width: 60 }, ...Array.from({ length: 4 }, () => ({ width: 20 }))] };
}

/** Folhas «Mês», «Ano» e uma por formulário. Só contém agregados: nunca nomes nem processos de doentes. */
export async function excelDasMetricas(r: ResultadoMetricas, extraidoPor: string): Promise<Buffer> {
  const folhas = [folhaMes(r, extraidoPor), folhaAno(r), ...r.formularios.map(folhaFormulario)];
  return writeXlsxFile(folhas).toBuffer();
}
