import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calcularMetricasGestao } from '../../src/engine/clinicalOps';
import { criarBaseTeste } from '../test/bdTeste';
import { carregarEpisodios } from './mapeadores/episodios';
import { carregarEstado, seedDemoSeVazia } from './repositorio';
import { AGORA_TESTE } from './testeUtil';

const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

test('o estado traz tudo dos internados e só o recente do resto', async () => {
  const bd = await criarBaseTeste();
  const q = (texto: string, v: unknown[] = []) => bd.pool.query(texto, v);
  try {
    await seedDemoSeVazia(bd.db, AGORA_TESTE);
    const todos = await carregarEpisodios(bd.db, AGORA_TESTE);
    const estado = await carregarEstado(bd.db, AGORA_TESTE);
    const internados = todos.filter((e) => e.estado !== 'alta_concluida');

    // Internados: todos, iguais aos da leitura completa (com todas as notas).
    for (const e of internados) assert.deepEqual(estado.episodios.find((x) => x.id === e.id), e, e.id);
    assert.ok(estado.episodios.length < todos.length, 'os fechados há mais tempo ficam de fora');

    // Nada aponta para um episódio que não veio.
    const visiveis = new Set(ids(estado.episodios));
    for (const p of estado.pedidosNaoProgramados) assert.ok(visiveis.has(p.episodioId), p.id);
    for (const e of estado.episodios) {
      if (e.candidatoOrigemId) assert.ok(ids(estado.candidatos).includes(e.candidatoOrigemId), e.id);
    }

    // Alta há 7 dias ainda vem, há 8 já não.
    const [a, b] = todos.filter((e) => e.estado === 'alta_concluida');
    await q("update episodios_uhd set data_alta = $2, data_admissao = '2026-11-01' where id = $1", [a!.id, '2026-12-04']);
    await q("update episodios_uhd set data_alta = $2, data_admissao = '2026-11-01' where id = $1", [b!.id, '2026-12-03']);
    await q("update pedidos_visita_nao_programada set estado = 'resolvida' where episodio_id = $1", [b!.id]);
    const depois = ids((await carregarEstado(bd.db, AGORA_TESTE)).episodios);
    assert.ok(depois.includes(a!.id));
    assert.ok(!depois.includes(b!.id));

    // Candidato pendente vem sempre, por mais antigo que seja.
    const pendente = estado.candidatos.find((c) => c.estadoTriagem === 'pendente')!;
    await q("update candidatos_su set criado_em = '2025-01-01' where id = $1", [pendente.id]);
    assert.ok(ids((await carregarEstado(bd.db, AGORA_TESTE)).candidatos).includes(pendente.id));

    // Os indicadores de internados não mudam com a janela.
    assert.equal(calcularMetricasGestao(estado.episodios, [], []).internados, internados.length);
  } finally {
    await bd.terminar();
  }
});
