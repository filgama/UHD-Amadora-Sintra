import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { PERFIS_PILOTO, resolverRBACPorGruposAD } from '../../../src/engine/policyPermissions';
import { criarBaseTeste } from '../../test/bdTeste';
import { semVersao } from '../testeUtil';
import {
  carregarPerfilPorIdentificador,
  carregarUtilizadores,
  gravarUtilizadores,
} from './utilizadores';

test('utilizadores: seed grava e carrega sem perdas', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarUtilizadores(bd.db, PERFIS_PILOTO);
    const carregados = await carregarUtilizadores(bd.db);
    assert.deepEqual(
      semVersao(carregados).sort((a, b) => a.id.localeCompare(b.id)),
      [...PERFIS_PILOTO].sort((a, b) => a.id.localeCompare(b.id))
    );
    for (const p of carregados) {
      const rbac = resolverRBACPorGruposAD(p.gruposAD);
      assert.equal(p.podeEditarPolitica, rbac.podeEditarPolitica);
      assert.equal(p.podeAcederBackoffice, rbac.podeAcederBackoffice);
    }
  } finally {
    await bd.terminar();
  }
});

test('utilizadores: regravar o seed é idempotente e substitui grupos', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarUtilizadores(bd.db, PERFIS_PILOTO);
    await gravarUtilizadores(bd.db, PERFIS_PILOTO);
    const dir = PERFIS_PILOTO.find((p) => p.id === 'usr-dir')!;
    await gravarUtilizadores(bd.db, [{ ...dir, gruposAD: [dir.gruposAD[1]] }]);
    const p = await carregarPerfilPorIdentificador(bd.db, dir.numeroMecanografico);
    assert.deepEqual(p?.gruposAD, [dir.gruposAD[1]]);
    assert.equal((await carregarUtilizadores(bd.db)).length, PERFIS_PILOTO.length);
  } finally {
    await bd.terminar();
  }
});

test('utilizadores: carregarPerfilPorIdentificador procura por upn, sam, nome curto e nº mecanográfico', async () => {
  const bd = await criarBaseTeste();
  try {
    await gravarUtilizadores(bd.db, PERFIS_PILOTO);
    const alvo = PERFIS_PILOTO[0];
    const ids = [
      alvo.numeroMecanografico,
      alvo.upn,
      alvo.upn.toUpperCase(),
      alvo.samAccountName,
      alvo.upn.split('@')[0],
      `  ${alvo.upn.split('@')[0]} `,
    ];
    for (const id of ids) {
      const p = await carregarPerfilPorIdentificador(bd.db, id);
      assert.deepEqual(p && semVersao(p), alvo, `identificador ${id}`);
    }
    assert.equal(await carregarPerfilPorIdentificador(bd.db, 'ninguem'), null);
    assert.equal(await carregarPerfilPorIdentificador(bd.db, ''), null);
  } finally {
    await bd.terminar();
  }
});

test('catálogos e tabelas de acesso existem com a forma esperada', async () => {
  const bd = await criarBaseTeste();
  try {
    const sess = await bd.db.execute(
      sql`select column_name, data_type from information_schema.columns where table_name = 'sessoes' order by column_name`
    );
    assert.deepEqual(
      sess.rows.map((r) => [r.column_name, r.data_type]),
      [
        ['bloqueada', 'boolean'],
        ['expire', 'timestamp without time zone'],
        ['pin_falhas', 'integer'],
        ['pin_hash', 'text'],
        ['sess', 'json'],
        ['sid', 'character varying'],
      ]
    );
    const idx = await bd.db.execute(sql`select 1 from pg_indexes where tablename = 'sessoes' and indexdef ilike '%(expire)%'`);
    assert.equal(idx.rows.length, 1);
    for (const t of ['auditoria_acessos', 'comandos_processados', 'utilizador_grupos_ad']) {
      const r = await bd.db.execute(sql`select to_regclass(${t}) as t`);
      assert.ok(r.rows[0].t, t);
    }
  } finally {
    await bd.terminar();
  }
});
