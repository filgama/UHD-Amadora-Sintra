import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POLITICA_DGS_BASE } from '../../../src/engine/dgsRules';
import { aplicarAlteracaoPolitica, PERFIS_PILOTO } from '../../../src/engine/policyPermissions';
import type { EntradaAuditoriaPolitica, PoliticaElegibilidade } from '../../../src/types/uhd';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE, semVersao } from '../testeUtil';
import {
  carregarAuditoriaPolitica,
  carregarPolitica,
  gravarEntradaAuditoriaPolitica,
  gravarPolitica,
} from './politica';

const ctx = { utilizadorId: null, agora: AGORA_TESTE };
const direcao = PERFIS_PILOTO.find((p) => p.role === 'direcao_clinica' && p.podeEditarPolitica)!;

function publicar(atual: PoliticaElegibilidade, rascunho: PoliticaElegibilidade) {
  const r = aplicarAlteracaoPolitica(semVersao(atual), semVersao(rascunho), direcao, 'Ajuste de limiar');
  assert.ok(r.ok);
  return r;
}

test('politica: seed grava e carrega sem perdas', async () => {
  const bd = await criarBaseTeste();
  try {
    assert.equal(await carregarPolitica(bd.db), null);
    await gravarPolitica(bd.db, undefined, POLITICA_DGS_BASE, ctx);
    const c = await carregarPolitica(bd.db);
    assert.equal(c?.versao, 1);
    assert.deepEqual(semVersao(c), POLITICA_DGS_BASE);
    // campos opcionais ficam ausentes (não undefined/null) e a lista de concelhos mantém a ordem
    const concelho = c!.criterios.find((x) => x.valoresPermitidos);
    assert.deepEqual(concelho?.valoresPermitidos, ['Amadora', 'Sintra']);
    assert.ok(c!.criterios.some((x) => !('valorMin' in x)));
  } finally {
    await bd.terminar();
  }
});

test('politica: publicar duas versões deixa 2 linhas e 1 ativa; a anterior sobe de versão', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarPolitica(bd.db, undefined, POLITICA_DGS_BASE, ctx);
    const v1 = (await carregarPolitica(bd.db))!;
    const p2 = publicar(v1, { ...v1, nome: 'Política 2' }).politicaPublicada;
    await gravarPolitica(bd.db, v1, p2, ctx);
    const v2 = (await carregarPolitica(bd.db))!;
    const p3 = publicar(v2, { ...v2, nome: 'Política 3' }).politicaPublicada;
    await gravarPolitica(bd.db, v2, p3, ctx);

    const linhas = await bd.pool.query('select id, ativa, versao from politicas_elegibilidade order by id');
    assert.equal(linhas.rowCount, 3);
    assert.deepEqual(
      linhas.rows.filter((r) => r.ativa).map((r) => r.id),
      [p3.policyId]
    );
    const base = linhas.rows.find((r) => r.id === POLITICA_DGS_BASE.policyId);
    assert.equal(base.versao, 2);
    assert.equal(base.ativa, false);
    const ativa = (await carregarPolitica(bd.db))!;
    assert.equal(ativa.policyId, p3.policyId);
    assert.equal(ativa.nome, 'Política 3');
    assert.equal(ativa.versao, 1);
    // o histórico guarda também os critérios das versões anteriores
    const n = await bd.pool.query('select count(*)::int as n from criterios_elegibilidade');
    assert.equal(n.rows[0].n, POLITICA_DGS_BASE.criterios.length * 3);
  } finally {
    await bd.terminar();
  }
});

test('politica: publicar com versão antiga lança ConflitoVersaoError e não deixa nada gravado', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarPolitica(bd.db, undefined, POLITICA_DGS_BASE, ctx);
    const v1 = (await carregarPolitica(bd.db))!;
    const p2 = publicar(v1, v1).politicaPublicada;
    await gravarPolitica(bd.db, v1, p2, ctx);
    const p2b = { ...p2, policyId: 'HFF-UHD-2026.9' };
    await assert.rejects(gravarPolitica(bd.db, { ...v1, versao: 1 }, p2b, ctx), ConflitoVersaoError);
    const n = await bd.pool.query('select count(*)::int as n from politicas_elegibilidade');
    assert.equal(n.rows[0].n, 2);
    assert.equal((await carregarPolitica(bd.db))!.policyId, p2.policyId);
  } finally {
    await bd.terminar();
  }
});

test('politica: aplicarAlteracaoPolitica seguido de gravação devolve o critério alterado', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarPolitica(bd.db, undefined, POLITICA_DGS_BASE, ctx);
    const v1 = (await carregarPolitica(bd.db))!;
    const rascunho: PoliticaElegibilidade = {
      ...v1,
      criterios: v1.criterios.map((c, i) =>
        i === 0 ? { ...c, valorMin: 21, unidade: undefined, descricao: 'Alterado' } : c
      ),
    };
    delete rascunho.criterios[0].unidade;
    const { politicaPublicada } = publicar(v1, rascunho);
    await gravarPolitica(bd.db, v1, politicaPublicada, ctx);
    const c = (await carregarPolitica(bd.db))!;
    assert.deepEqual(semVersao(c), politicaPublicada);
    assert.equal(c.criterios[0].valorMin, 21);
    assert.equal(c.criterios[0].descricao, 'Alterado');
    assert.ok(!('unidade' in c.criterios[0]));
  } finally {
    await bd.terminar();
  }
});

test('politica: edição no mesmo policyId usa a versão (update com versão antiga lança ConflitoVersaoError)', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarPolitica(bd.db, undefined, POLITICA_DGS_BASE, ctx);
    const v1 = (await carregarPolitica(bd.db))!;
    await gravarPolitica(bd.db, v1, { ...v1, nome: 'Editada', diagnosticosElegiveis: v1.diagnosticosElegiveis.slice(0, 2) }, ctx);
    const v2 = (await carregarPolitica(bd.db))!;
    assert.equal(v2.versao, 2);
    assert.equal(v2.nome, 'Editada');
    assert.equal(v2.diagnosticosElegiveis.length, 2);
    await assert.rejects(gravarPolitica(bd.db, v1, { ...v1, nome: 'X' }, ctx), ConflitoVersaoError);
  } finally {
    await bd.terminar();
  }
});

test('politica: índice único parcial impede duas ativas (23505)', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarPolitica(bd.db, undefined, POLITICA_DGS_BASE, ctx);
    await assert.rejects(
      gravarPolitica(bd.db, undefined, { ...POLITICA_DGS_BASE, policyId: 'OUTRA' }, ctx),
      (e: { cause?: { code?: string } }) => e.cause?.code === '23505'
    );
  } finally {
    await bd.terminar();
  }
});

test('auditoriaPolitica: grava e carrega por ordem de inserção; update/delete lançam', async () => {
  const bd = await criarBaseTeste();
  try {
    const entradas: EntradaAuditoriaPolitica[] = ['b', 'a', 'c'].map((s, i) => ({
      id: `aud-${s}`,
      versao: `HFF-UHD-2026.${i + 2}`,
      autorNome: 'Dra. Teste',
      autorCargo: 'Direção Clínica · UHD',
      timestamp: '11/12, 09:0' + i,
      resumoAlteracao: `Resumo ${s}`,
    }));
    for (const e of entradas) await gravarEntradaAuditoriaPolitica(bd.db, undefined, e, ctx);
    assert.deepEqual(await carregarAuditoriaPolitica(bd.db), entradas);
    await assert.rejects(gravarEntradaAuditoriaPolitica(bd.db, entradas[0], { ...entradas[0], resumoAlteracao: 'x' }, ctx), /append-only/);
    await assert.rejects(gravarEntradaAuditoriaPolitica(bd.db, entradas[0], undefined, ctx), /append-only/);
    assert.deepEqual(await carregarAuditoriaPolitica(bd.db), entradas);
  } finally {
    await bd.terminar();
  }
});
