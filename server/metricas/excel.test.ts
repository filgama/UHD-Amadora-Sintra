import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { after, before, describe, it } from 'node:test';
import type { ResultadoMetricas } from '../../shared/metricas';
import { iniciarServidorTeste, type ServidorTeste } from '../http/testeApp';
import { estadoSeedDemo } from '../estado/seed';
import { contentDispositionAnexo, excelDasMetricas, nomeFicheiroMetricas } from './excel';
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
    m = await calcularMetricas(s.base.db as never, 2026, 4, new Date());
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
  });
});
