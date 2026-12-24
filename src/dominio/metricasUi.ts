import type { Unidade } from '../../shared/metricas';

export const CHAVE_ESCOLHA_METRICAS = 'uhd_metricas_escolha_v1';
export const ANOS_ANTERIORES = 5;

export interface EscolhaMetricas {
  ano: number;
  mes: number;
}

/** Ano e mês (1–12) de Lisboa no instante dado. */
export function mesAtualLisboa(agora: Date = new Date()): EscolhaMetricas {
  const partes = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', year: 'numeric', month: 'numeric' }).formatToParts(agora);
  const ano = Number(partes.find((p) => p.type === 'year')?.value);
  const mes = Number(partes.find((p) => p.type === 'month')?.value);
  return { ano, mes };
}

/** O ano atual e os 5 anteriores, do mais recente para o mais antigo. */
export function anosDisponiveis(anoAtual: number): number[] {
  return Array.from({ length: ANOS_ANTERIORES + 1 }, (_, i) => anoAtual - i);
}

/** Lê a escolha guardada; valor ilegível ou fora do intervalo devolve o mês atual. */
export function lerEscolha(bruto: string | null | undefined, atual: EscolhaMetricas): EscolhaMetricas {
  if (!bruto) return atual;
  try {
    const v = JSON.parse(bruto) as { ano?: unknown; mes?: unknown };
    const { ano, mes } = v ?? {};
    if (
      typeof ano === 'number' && typeof mes === 'number' &&
      Number.isInteger(ano) && Number.isInteger(mes) &&
      mes >= 1 && mes <= 12 &&
      ano <= atual.ano && ano >= atual.ano - ANOS_ANTERIORES
    ) {
      return { ano, mes };
    }
  } catch {
    /* ilegível */
  }
  return atual;
}

const SUFIXO: Record<Unidade, string> = { n: '', media: '', '%': ' %', dias: ' dias', km: ' km' };

/** `null` aparece como «—»; números em pt-PT com a unidade como sufixo. */
export function formatarValor(valor: number | null | undefined, unidade: Unidade): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return `${valor.toLocaleString('pt-PT', { maximumFractionDigits: 2 })}${SUFIXO[unidade]}`;
}

/** Nome do ficheiro de um `Content-Disposition`: `filename*` (UTF-8) primeiro, depois `filename`. */
export function nomeFicheiroDeContentDisposition(cabecalho: string | null | undefined, porOmissao: string): string {
  if (!cabecalho) return porOmissao;
  const ext = /filename\*\s*=\s*(?:UTF-8|utf-8)'[^']*'([^;]+)/i.exec(cabecalho);
  if (ext) {
    try {
      const nome = decodeURIComponent(ext[1].trim());
      if (nome) return nome;
    } catch {
      /* cai para filename */
    }
  }
  const simples = /filename\s*=\s*"([^"]+)"/i.exec(cabecalho) ?? /filename\s*=\s*([^;]+)/i.exec(cabecalho);
  const nome = simples?.[1].trim();
  return nome || porOmissao;
}

/** Notas distintas das linhas, pela ordem em que aparecem. */
export function notasDistintas(linhas: readonly { nota?: string }[]): string[] {
  const vistas = new Set<string>();
  for (const l of linhas) if (l.nota) vistas.add(l.nota);
  return [...vistas];
}
