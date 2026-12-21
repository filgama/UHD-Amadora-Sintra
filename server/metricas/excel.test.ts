import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { after, before, describe, it } from 'node:test';
import { NOTA_PRODUCAO, type ResultadoMetricas } from '../../shared/metricas';
import { iniciarServidorTeste, type ServidorTeste } from '../http/testeApp';
import { AGORA_TESTE } from '../estado/testeUtil';
import { doentesHistoricoMetricas, estadoSeedDemo } from '../estado/seed';
import { contentDispositionAnexo, excelDasMetricas, folhaAno, nomeFicheiroMetricas } from './excel';
import { calcularMetricas } from './index';

/** Leitor mínimo de zip: percorre o diretório central e descomprime cada entrada. */
function lerZip(buf: Buffer): Map<string, string> {
  const fim = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(fim >= 0, 'sem diretório central');
  const n = buf.readUInt16LE(fim + 10);
  let p = buf.readUInt32LE(fim + 16);
  const r = new Map<string, string>();
  for (let i = 0; i < n; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const metodo = buf.readUInt16LE(p + 10);
    const tamComp = buf.readUInt32LE(p + 20);
    const lNome = buf.readUInt16LE(p + 28);
    const lExtra = buf.readUInt16LE(p + 30);
    const lCom = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const nome = buf.subarray(p + 46, p + 46 + lNome).toString('utf8');
    const lNomeLocal = buf.readUInt16LE(off + 26);
    const lExtraLocal = buf.readUInt16LE(off + 28);
    const ini = off + 30 + lNomeLocal + lExtraLocal;
    const dados = buf.subarray(ini, ini + tamComp);
    r.set(nome, (metodo === 0 ? dados : inflateRawSync(dados)).toString('utf8'));
    p += 46 + lNome + lExtra + lCom;
  }
  return r;
}

describe('nomes de ficheiro', () => {
  it('nomeFicheiroMetricas(2026, 4)', () => {
    assert.equal(nomeFicheiroMetricas(2026, 4), 'UHD – Métricas – abril 2026.xlsx');
  });
  it('contentDispositionAnexo tem filename ASCII e filename* UTF-8', () => {
    const h = contentDispositionAnexo(nomeFicheiroMetricas(2026, 3));
    assert.match(h, /^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''/);
    assert.ok(h.includes(`filename*=UTF-8''${encodeURIComponent('UHD – Métricas – março 2026.xlsx')}`));
    assert.ok(!/[^\x20-\x7e]/.test(h));
  });
});

describe('excelDasMetricas', () => {
  let s: ServidorTeste;
  let m: ResultadoMetricas;
  before(async () => {
    s = await iniciarServidorTeste();
    m = await calcularMetricas(s.base.db as never, 2026, 4, AGORA_TESTE);
  });
  after(async () => {
    await s.terminar();
  });

  it('o ficheiro do seed demo não contém nenhum nome nem processo de doente', async () => {
    const xlsx = await excelDasMetricas(m, 'Teste');
    const ficheiros = lerZip(xlsx);
    const xml = [...ficheiros].filter(([k]) => k.startsWith('xl/') && k.endsWith('.xml'));
    assert.ok(xml.length >= 4, 'esperadas folhas');
    const todo = xml.map(([, v]) => v).join('\n');
    assert.ok(todo.includes('Avaliação UHD'));
    const seed = estadoSeedDemo();
    const doentes = [...seed.candidatos, ...seed.episodios];
    assert.ok(doentes.length > 0);
    for (const d of doentes) {
      assert.ok(!todo.includes(d.nome), `nome ${d.nome}`);
      assert.ok(!todo.includes(d.processo), `processo ${d.processo}`);
    }
    const historico = doentesHistoricoMetricas();
    assert.ok(historico.length >= 50);
    for (const h of historico) {
      assert.ok(!todo.includes(h.nome), `nome histórico ${h.nome}`);
      for (const p of h.processos) assert.ok(!todo.includes(p), `processo histórico ${p}`);
    }
  });
});

describe('altas por tipo de fecho e destino no Excel', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste();
  });
  after(async () => {
    await s.terminar();
  });

  it('a folha «Mês» tem as linhas novas e a nota nova', async () => {
    const m = await calcularMetricas(s.base.db as never, 2026, 4, AGORA_TESTE);
    const todo = [...lerZip(await excelDasMetricas(m, 'T'))].map(([, v]) => v).join('\n');
    for (const r of ['Altas – Alta clínica', 'Altas – Óbito', 'Altas – Sem tipo de fecho', 'Destino – ECCI', 'Destino – Sem destino']) {
      assert.ok(todo.includes(r), r);
    }
    assert.equal(NOTA_PRODUCAO, 'Altas registadas na app pela equipa (a alta oficial é a do SClínico).');
    assert.ok(todo.includes(NOTA_PRODUCAO));
  });
});

describe('formatos e notas', () => {
  const r: ResultadoMetricas = {
    ano: 2026,
    mes: 4,
    ateDia: '2026-04-30',
    extraidoEm: '2026-05-02T10:00:00.000Z',
    formularios: [],
    seccoes: [
      {
        chave: 'producao',
        titulo: 'Produção',
        linhas: [
          { chave: 'dias_internamento', rotulo: 'Dias de internamento', unidade: 'dias', valor: { mes: 12, acumulado: 30, serie: Array(12).fill(1) } },
          { chave: 'demora_media', rotulo: 'Demora média', unidade: 'dias', valor: { mes: 4.5, acumulado: 5.5, serie: Array(12).fill(1.5) } },
        ],
      },
    ],
  };
  const formato = (c: unknown) => (c as { format?: string }).format;

  it('dias de internamento em formato inteiro; demora média com uma casa decimal', () => {
    const { data } = folhaAno(r);
    assert.equal(formato(data.find((l) => l[0] === 'Dias de internamento')![1]), '0');
    assert.equal(formato(data.find((l) => l[0] === 'Demora média')![1]), '0.0');
  });

  it('a folha «Mês» tem a nota de Produção e a de Monitorização está na folha do formulário', async () => {
    const mon: ResultadoMetricas = {
      ...r,
      formularios: [
        { chave: 'monitorizacao_visita', nome: 'Monitorização de visita', totais: { registosMes: 0, registosAcum: 0, doentesMes: 0, doentesAcum: 0 }, perguntas: [], serieRegistos: [] },
      ],
    };
    const ficheiros = lerZip(await excelDasMetricas(mon, 'T'));
    const todo = [...ficheiros].map(([, v]) => v).join('\n');
    assert.ok(todo.includes(NOTA_PRODUCAO.replace(/&/g, '&amp;')));
    assert.ok(todo.includes('Nas perguntas da visita presencial'));
  });
});

describe('folha «Ano»', () => {
  const serie = (v: number | null) => [1, 2, 3, v, null, null, null, null, null, null, null, null];
  const r: ResultadoMetricas = {
    ano: 2026,
    mes: 4,
    ateDia: '2026-04-30',
    extraidoEm: '2026-05-02T10:00:00.000Z',
    formularios: [],
    seccoes: [
      {
        chave: 'referenciacao',
        titulo: 'Referenciação',
        linhas: [
          { chave: 'a', rotulo: 'Contagem', unidade: 'n', valor: { mes: 4, acumulado: 10, serie: serie(4) } },
          { chave: 'b', rotulo: 'Taxa', unidade: '%', valor: { mes: null, acumulado: null, serie: serie(50) } },
        ],
      },
    ],
  };
  const celula = (c: unknown) => (c && typeof c === 'object' ? (c as { value?: unknown }).value : c);

  it('última coluna é o acumulado do mês escolhido, nunca a série', () => {
    const { data } = folhaAno(r);
    assert.equal(celula(data[0]![13]), 'Acumulado (janeiro–abril)');
    const contagem = data.find((l) => l[0] === 'Contagem')!;
    assert.equal(celula(contagem[13]), 10);
    const taxa = data.find((l) => l[0] === 'Taxa')!;
    assert.equal(taxa.length, 14);
    assert.equal(celula(taxa[13]) ?? null, null);
  });

  it('o cabeçalho chega ao xlsx', async () => {
    const todo = [...lerZip(await excelDasMetricas(r, 'T'))].map(([, v]) => v).join('\n');
    assert.ok(todo.includes('Acumulado (janeiro–abril)'));
  });
});
