import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEED_CANDIDATOS_SU } from '../../../src/data/seedAmadoraSintra';
import { criarBaseTeste } from '../../test/bdTeste';
import { ConflitoVersaoError } from '../erros';
import { AGORA_TESTE, semVersao } from '../testeUtil';
import { carregarCandidatos, gravarCandidato } from './candidatos';
import { garantirDoente, idadeEm } from './doentes';

const ctx = { utilizadorId: null, agora: AGORA_TESTE };

test('candidatos: seed grava e carrega sem perdas, na ordem do seed', async () => {
  const bd = await criarBaseTeste();
  try {
    for (const c of SEED_CANDIDATOS_SU) await gravarCandidato(bd.db, undefined, c, ctx);
    const carregados = await carregarCandidatos(bd.db, AGORA_TESTE);
    assert.ok(carregados.every((c) => c.versao === 1));
    assert.deepEqual(semVersao(carregados), SEED_CANDIDATOS_SU);
  } finally {
    await bd.terminar();
  }
});

test('candidatos: update com versao antiga lança ConflitoVersaoError', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarCandidato(bd.db, undefined, SEED_CANDIDATOS_SU[0], ctx);
    const v1 = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    await gravarCandidato(bd.db, v1, { ...v1, estadoTriagem: 'admitido' }, ctx);
    const v2 = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    assert.equal(v2.versao, 2);
    assert.equal(v2.estadoTriagem, 'admitido');
    await assert.rejects(gravarCandidato(bd.db, v1, { ...v1, estadoTriagem: 'pendente' }, ctx), ConflitoVersaoError);
    assert.equal((await carregarCandidatos(bd.db, AGORA_TESTE))[0].estadoTriagem, 'admitido');
  } finally {
    await bd.terminar();
  }
});

test('candidatos: update reescreve filhos, recusa e validações personalizadas', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarCandidato(bd.db, undefined, SEED_CANDIDATOS_SU[0], ctx);
    const v1 = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    const alterado = {
      ...v1,
      estadoTriagem: 'recusado' as const,
      motivoRecusa: 'criterios_sociais' as const,
      procedimentosPrevistos: ['penso_complexo' as const, 'antibioterapia_ev' as const],
      validacao: { ...v1.validacao, validacoesPersonalizadas: { b: true, a: false } },
    };
    await gravarCandidato(bd.db, v1, alterado, ctx);
    const v2 = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(semVersao(v2), semVersao(alterado));
    assert.deepEqual(Object.keys(v2.validacao.validacoesPersonalizadas!), ['b', 'a']);
  } finally {
    await bd.terminar();
  }
});

test('candidatos: dois candidatos com o mesmo processo partilham um único doente', async () => {
  const bd = await criarBaseTeste();
  try {
    const a = SEED_CANDIDATOS_SU[0];
    const b = { ...SEED_CANDIDATOS_SU[1], processo: a.processo, nome: a.nome, idade: a.idade, sexo: a.sexo, moradaFiscalHL7: a.moradaFiscalHL7 };
    await gravarCandidato(bd.db, undefined, a, ctx);
    await gravarCandidato(bd.db, undefined, b, ctx);
    const r = await bd.pool.query('select count(*)::int n from doentes');
    assert.equal(r.rows[0].n, 1);
    const c = await carregarCandidatos(bd.db, AGORA_TESTE);
    assert.deepEqual(c.map((x) => x.processo), [a.processo, a.processo]);
    assert.ok(c.every((x) => x.nome === a.nome && x.idade === a.idade));
  } finally {
    await bd.terminar();
  }
});

test('candidatos: sinais vitais são histórico; só nova linha quando registadoEm muda', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarCandidato(bd.db, undefined, SEED_CANDIDATOS_SU[0], ctx);
    const contar = async () => (await bd.pool.query('select count(*)::int n from sinais_vitais')).rows[0].n;
    assert.equal(await contar(), 1);

    let v = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    // mesmo registadoEm: não acrescenta
    await gravarCandidato(bd.db, v, { ...v, diagnostico: 'Outro' }, ctx);
    assert.equal(await contar(), 1);

    v = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    const novos = { ...v.sinaisVitais, fc: 99, registadoEm: '09:30', lactato: undefined };
    await gravarCandidato(bd.db, v, { ...v, sinaisVitais: novos }, { ...ctx, agora: new Date('2026-12-11T09:30:00Z') });
    assert.equal(await contar(), 2);
    const atual = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    assert.deepEqual(atual.sinaisVitais, { pas: 128, pad: 74, fc: 99, spo2: 96, temp: 37.9, pcr: 11.2, registadoEm: '09:30' });
    assert.ok(!('lactato' in atual.sinaisVitais));
  } finally {
    await bd.terminar();
  }
});

test('candidatos: sinais alterados com o mesmo rótulo registadoEm acrescentam histórico', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarCandidato(bd.db, undefined, SEED_CANDIDATOS_SU[0], ctx);
    const v = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    await gravarCandidato(bd.db, v, { ...v, sinaisVitais: { ...v.sinaisVitais, spo2: 91 } }, { ...ctx, agora: new Date('2026-12-11T09:10:00Z') });
    const atual = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    assert.equal(atual.sinaisVitais.spo2, 91);
    assert.equal(atual.sinaisVitais.registadoEm, v.sinaisVitais.registadoEm);
    assert.equal((await bd.pool.query('select count(*)::int n from sinais_vitais')).rows[0].n, 2);
  } finally {
    await bd.terminar();
  }
});

test('doentes: garantirDoente sem alterações não incrementa versao', async () => {
  const bd = await criarBaseTeste();
  try {
    const dados = { processo: 'P-2', nome: 'Rui', idade: 60, sexo: 'M' as const, moradaFiscalHL7: 'Rua B' };
    await garantirDoente(bd.db, dados, AGORA_TESTE);
    await garantirDoente(bd.db, dados, new Date('2026-12-11T10:00:00Z'));
    assert.equal((await bd.pool.query('select versao from doentes')).rows[0].versao, 1);
    await garantirDoente(bd.db, { ...dados, nome: 'Rui M' }, AGORA_TESTE);
    assert.equal((await bd.pool.query('select versao from doentes')).rows[0].versao, 2);
  } finally {
    await bd.terminar();
  }
});

test('candidatos: sinais vitais implausíveis violam o CHECK (23514)', async () => {
  const bd = await criarBaseTeste();
  try {
    const c = SEED_CANDIDATOS_SU[0];
    await assert.rejects(
      gravarCandidato(bd.db, undefined, { ...c, sinaisVitais: { ...c.sinaisVitais, spo2: 120 } }, ctx),
      (e: unknown) => (e as { cause?: { code?: string }; code?: string }).cause?.code === '23514' || (e as { code?: string }).code === '23514'
    );
  } finally {
    await bd.terminar();
  }
});

test('candidatos: apagar remove candidato, morada e filhos; sinais ficam com candidato_id nulo; doente fica', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarCandidato(bd.db, undefined, SEED_CANDIDATOS_SU[0], ctx);
    const v1 = (await carregarCandidatos(bd.db, AGORA_TESTE))[0];
    await gravarCandidato(bd.db, v1, undefined, ctx);
    assert.deepEqual(await carregarCandidatos(bd.db, AGORA_TESTE), []);
    const r = await bd.pool.query(
      `select (select count(*) from moradas_internamento) m, (select count(*) from sinais_vitais where candidato_id is not null) s, (select count(*) from sinais_vitais where candidato_id is null and doente_id = (select id from doentes)) sn,
              (select count(*) from mensagens_hl7) h, (select count(*) from candidato_procedimentos) p,
              (select count(*) from doentes) d`
    );
    assert.deepEqual(Object.values(r.rows[0]), ['0', '0', '1', '0', '0', '1']);
  } finally {
    await bd.terminar();
  }
});

test('doentes: garantirDoente faz upsert por processo e idadeEm devolve a idade', async () => {
  const bd = await criarBaseTeste();
  try {
    const dados = { processo: 'P-1', nome: 'Ana', idade: 72, sexo: 'F' as const, moradaFiscalHL7: 'Rua A' };
    const id1 = await garantirDoente(bd.db, dados, AGORA_TESTE);
    const id2 = await garantirDoente(bd.db, { ...dados, nome: 'Ana Maria' }, AGORA_TESTE);
    assert.equal(id1, id2);
    const r = await bd.pool.query('select nome, data_nascimento::text dn from doentes');
    assert.deepEqual(r.rows, [{ nome: 'Ana Maria', dn: '1954-01-01' }]);
    assert.equal(idadeEm('1954-01-01', AGORA_TESTE), 72);
    assert.equal(idadeEm('1954-12-11', AGORA_TESTE), 72);
    assert.equal(idadeEm('1954-12-12', AGORA_TESTE), 71);
  } finally {
    await bd.terminar();
  }
});
