import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ErroApi } from './cliente';
import 'fake-indexeddb/auto';
import { cofreCifrado, cofreSimples, migrar, type ArmazenamentoSimples, type Cofre } from './cofre';
import { criarFilaOffline, type PedidoFila } from './filaOffline';

const CHAVE_FILA_OFFLINE = 'uhd_fila_offline_v1';
const abrir = async (a: ArmazenamentoSimples) => {
  const fila = criarFilaOffline(cofreSimples(a));
  await fila.recarregar();
  return fila;
};

function memoria(): ArmazenamentoSimples & { dados: Map<string, string> } {
  const dados = new Map<string, string>();
  return {
    dados,
    getItem: (k) => dados.get(k) ?? null,
    setItem: (k, v) => void dados.set(k, v),
    removeItem: (k) => void dados.delete(k),
  };
}

const pedido = (n: number, utilizadorId = 'u1'): PedidoFila => ({
  idComando: `id-${n}`,
  nome: 'registarSinaisVitais',
  entrada: { n },
  criadoEm: '2026-12-11T10:00:00.000Z',
  utilizadorId,
});

describe('filaOffline', () => {
  it('reenvia 3 pedidos com sucesso: fila vazia, enviados = 3, por ordem', async () => {
    const fila = await abrir(memoria());
    for (const n of [1, 2, 3]) await fila.enfileirar(pedido(n));
    const vistos: string[] = [];
    const r = await fila.reenviarFila(async (p) => void vistos.push(p.idComando), 'u1');
    assert.equal(r.enviados, 3);
    assert.equal(r.falhados, 0);
    assert.deepEqual(vistos, ['id-1', 'id-2', 'id-3']);
    assert.equal(fila.tamanho(), 0);
  });

  it('erro de rede no 2.º: enviados = 1 e 2 ficam na fila pela mesma ordem', async () => {
    const fila = await abrir(memoria());
    for (const n of [1, 2, 3]) await fila.enfileirar(pedido(n));
    let chamadas = 0;
    const r = await fila.reenviarFila(async () => {
      chamadas += 1;
      if (chamadas === 2) throw new ErroApi(0, 'rede');
    }, 'u1');
    assert.equal(r.enviados, 1);
    assert.equal(r.paragem, 'rede');
    assert.equal(chamadas, 2);
    assert.deepEqual(fila.itens().map((p) => p.idComando), ['id-2', 'id-3']);
  });

  it('408, 425 e 429 são passageiros: o registo fica na fila', async () => {
    for (const estado of [408, 425, 429]) {
      const fila = await abrir(memoria());
      await fila.enfileirar(pedido(1));
      const r = await fila.reenviarFila(async () => {
        throw new ErroApi(estado, 'passageiro');
      }, 'u1');
      assert.equal(r.falhados, 0, String(estado));
      assert.equal(fila.tamanho(), 1, String(estado));
    }
  });

  it('409 no 1.º: removido da fila e devolvido como falhado; os seguintes continuam', async () => {
    const fila = await abrir(memoria());
    for (const n of [1, 2]) await fila.enfileirar(pedido(n));
    const r = await fila.reenviarFila(async (p) => {
      if (p.idComando === 'id-1') throw new ErroApi(409, 'id_comando_reutilizado', 'reutilizado');
    }, 'u1');
    assert.equal(r.enviados, 1);
    assert.equal(r.falhados, 1);
    assert.equal(r.falhas[0].pedido.idComando, 'id-1');
    assert.equal(r.falhas[0].estado, 409);
    assert.equal(fila.tamanho(), 0);
  });

  it('reenviar duas vezes o mesmo pedido usa o mesmo idComando', async () => {
    const fila = await abrir(memoria());
    await fila.enfileirar(pedido(1));
    const ids: string[] = [];
    const falhaRede = async (p: PedidoFila) => {
      ids.push(p.idComando);
      throw new ErroApi(0, 'rede');
    };
    await fila.reenviarFila(falhaRede, 'u1');
    await fila.reenviarFila(falhaRede, 'u1');
    assert.deepEqual(ids, ['id-1', 'id-1']);
  });

  it('401 pára e mantém o pedido; 5xx também', async () => {
    const fila = await abrir(memoria());
    for (const n of [1, 2]) await fila.enfileirar(pedido(n));
    const r = await fila.reenviarFila(async () => {
      throw new ErroApi(401, 'sessao_expirada');
    }, 'u1');
    assert.equal(r.paragem, 'sessao');
    assert.equal(fila.tamanho(), 2);
    const r2 = await fila.reenviarFila(async () => {
      throw new ErroApi(500, 'erro_interno');
    }, 'u1');
    assert.equal(r2.paragem, 'servidor');
    assert.equal(fila.tamanho(), 2);
  });

  it('423 (ecrã bloqueado) pára sem perder nem recusar registos', async () => {
    const fila = await abrir(memoria());
    for (const n of [1, 2]) await fila.enfileirar(pedido(n));
    const r = await fila.reenviarFila(async () => {
      throw new ErroApi(423, 'sessao_bloqueada');
    }, 'u1');
    assert.equal(r.paragem, 'bloqueio');
    assert.equal(r.falhados, 0);
    assert.equal(fila.tamanho(), 2);
    assert.equal(fila.recusados().length, 0);
  });

  it('não reenvia pedidos de outro utilizador e mantém-nos', async () => {
    const fila = await abrir(memoria());
    await fila.enfileirar(pedido(1, 'u1'));
    await fila.enfileirar(pedido(2, 'u2'));
    await fila.enfileirar(pedido(3, 'u1'));
    const vistos: string[] = [];
    const r = await fila.reenviarFila(async (p) => void vistos.push(p.idComando), 'u1');
    assert.equal(r.enviados, 2);
    assert.deepEqual(vistos, ['id-1', 'id-3']);
    assert.deepEqual(fila.itens().map((p) => p.idComando), ['id-2']);
    assert.equal(fila.tamanho('u1'), 0);
    assert.equal(fila.tamanho('u2'), 1);
  });

  it('persiste na chave uhd_fila_offline_v1, sobrevive a nova instância e limpar esvazia', async () => {
    const m = memoria();
    await (await abrir(m)).enfileirar(pedido(1));
    assert.equal((await abrir(m)).tamanho(), 1);
    await (await abrir(m)).limpar();
    assert.equal(m.dados.has(CHAVE_FILA_OFFLINE), false);
    assert.equal((await abrir(m)).tamanho(), 0);
  });

  it('conteúdo corrompido na storage é tratado como fila vazia', async () => {
    const m = memoria();
    m.setItem(CHAVE_FILA_OFFLINE, '{nao json');
    assert.equal((await abrir(m)).tamanho(), 0);
  });

  it('reenvios concorrentes: o segundo não executa em paralelo', async () => {
    const fila = await abrir(memoria());
    await fila.enfileirar(pedido(1));
    let chamadas = 0;
    const executar = async () => {
      chamadas += 1;
      await new Promise((r) => setTimeout(r, 10));
    };
    const [a, b] = await Promise.all([fila.reenviarFila(executar, 'u1'), fila.reenviarFila(executar, 'u1')]);
    assert.equal(chamadas, 1);
    assert.equal(a.enviados + b.enviados, 1);
  });

  it('um 400 vai para a lista de recusados (com o motivo) e não se perde; dispensar remove-o', async () => {
    const m = memoria();
    const fila = await abrir(m);
    await fila.enfileirar(pedido(1));
    await fila.enfileirar(pedido(2, 'u2'));
    await fila.reenviarFila(async () => {
      throw new ErroApi(400, 'invalido', 'registadoEm demasiado antigo (mais de 72 h).');
    }, 'u1');
    assert.equal(fila.tamanho(), 1);
    const rec = (await abrir(m)).recusados('u1');
    assert.equal(rec.length, 1);
    assert.equal(rec[0].idComando, 'id-1');
    assert.equal(rec[0].estado, 400);
    assert.equal(rec[0].mensagem, 'registadoEm demasiado antigo (mais de 72 h).');
    assert.ok(rec[0].recusadoEm);
    assert.equal(fila.recusados('u2').length, 0);
    await fila.dispensarRecusado('id-1');
    assert.equal(fila.recusados().length, 0);
  });

  it('limpar esvazia também os recusados', async () => {
    const fila = await abrir(memoria());
    await fila.enfileirar(pedido(1));
    await fila.reenviarFila(async () => {
      throw new ErroApi(400, 'invalido');
    }, 'u1');
    assert.equal(fila.recusados().length, 1);
    await fila.limpar();
    assert.equal(fila.recusados().length, 0);
  });

  it('pedido enfileirado durante um reenvio é enviado na mesma chamada', async () => {
    const fila = await abrir(memoria());
    await fila.enfileirar(pedido(1));
    const vistos: string[] = [];
    const r = await fila.reenviarFila(async (p) => {
      vistos.push(p.idComando);
      if (p.idComando === 'id-1') await fila.enfileirar(pedido(2));
    }, 'u1');
    assert.deepEqual(vistos, ['id-1', 'id-2']);
    assert.equal(r.enviados, 2);
    assert.equal(fila.tamanho(), 0);
  });

  it('o ciclo de reenvio pára quando há erro de rede (não repete sem fim)', async () => {
    const fila = await abrir(memoria());
    await fila.enfileirar(pedido(1));
    let chamadas = 0;
    const r = await fila.reenviarFila(async () => {
      chamadas += 1;
      throw new ErroApi(0, 'rede');
    }, 'u1');
    assert.equal(chamadas, 1);
    assert.equal(r.paragem, 'rede');
  });

  it('storage que falha ao escrever: termina, cada pedido é enviado no máximo uma vez, paragem armazenamento', async () => {
    const m = memoria();
    let falhar = false;
    const fila = await abrir({
      getItem: m.getItem,
      setItem: (k, v) => {
        if (falhar) throw new Error('quota');
        m.setItem(k, v);
      },
      removeItem: (k) => {
        if (falhar) throw new Error('quota');
        m.removeItem(k);
      },
    });
    for (const n of [1, 2]) await fila.enfileirar(pedido(n));
    falhar = true;
    const vistos: string[] = [];
    const r = await fila.reenviarFila(async (p) => void vistos.push(p.idComando), 'u1');
    assert.equal(r.paragem, 'armazenamento');
    assert.deepEqual(vistos, ['id-1']);
  });

  it('falha a gravar os recusados: o pedido não sai da fila e pára com armazenamento', async () => {
    const m = memoria();
    const fila = await abrir({
      getItem: m.getItem,
      setItem: (k, v) => {
        if (k === 'uhd_fila_offline_recusados_v1') throw new Error('quota');
        m.setItem(k, v);
      },
      removeItem: m.removeItem,
    });
    await fila.enfileirar(pedido(1));
    const r = await fila.reenviarFila(async () => {
      throw new ErroApi(400, 'invalido', 'antigo');
    }, 'u1');
    assert.equal(r.paragem, 'armazenamento');
    assert.equal(r.falhados, 0);
    assert.deepEqual(fila.itens().map((p) => p.idComando), ['id-1']);
  });
});

describe('cofre cifrado', () => {
  const cofre = () => cofreCifrado(indexedDB, globalThis.crypto);
  const esvaziar = async (c: Cofre) => {
    const fila = criarFilaOffline(c);
    await fila.recarregar();
    await fila.limpar();
  };

  it('guarda, mantém a ordem depois de reabrir e não deixa nomes à vista', async () => {
    await esvaziar(await cofre());
    const fila = criarFilaOffline(await cofre());
    for (const n of [3, 1, 2]) assert.equal(await fila.enfileirar({ ...pedido(n), entrada: { nota: 'Maria Segredo' } }), true);
    const reaberta = criarFilaOffline(await cofre());
    await reaberta.recarregar();
    assert.deepEqual(reaberta.itens().map((p) => p.idComando), ['id-3', 'id-1', 'id-2']);
    const linhas = await new Promise<{ dados: ArrayBuffer }[]>((ok) => {
      const p = indexedDB.open('uhd_dispositivo');
      p.onsuccess = () => {
        const g = p.result.transaction('registos').objectStore('registos').getAll();
        g.onsuccess = () => ok(g.result);
      };
    });
    assert.equal(linhas.length, 3);
    for (const l of linhas) assert.ok(!Buffer.from(l.dados).toString('utf8').includes('Segredo'));
  });

  it('passa os registos da versão anterior uma só vez e só depois os apaga de lá', async () => {
    await esvaziar(await cofre());
    const antigo = memoria();
    antigo.setItem('uhd_fila_offline_v1', JSON.stringify([pedido(1), pedido(2)]));
    antigo.setItem('uhd_fila_offline_recusados_v1', JSON.stringify([{ ...pedido(3), estado: 400, codigo: 'invalido' }]));
    const semEspaco: Cofre = { cifrado: true, carregar: (await cofre()).carregar, gravar: async () => { throw new Error('quota'); } };
    await assert.rejects(migrar(antigo, semEspaco));
    assert.equal(antigo.dados.size, 2);
    await migrar(antigo, await cofre());
    await migrar(antigo, await cofre());
    assert.equal(antigo.dados.size, 0);
    const fila = criarFilaOffline(await cofre());
    await fila.recarregar();
    assert.deepEqual(fila.itens().map((p) => p.idComando), ['id-1', 'id-2']);
    assert.equal(fila.recusados().length, 1);
  });

  it('dois separadores a gravar ao mesmo tempo não perdem registos', async () => {
    await esvaziar(await cofre());
    const [a, b] = [criarFilaOffline(await cofre()), criarFilaOffline(await cofre())];
    await Promise.all([a.recarregar(), b.recarregar()]);
    await Promise.all([a.enfileirar(pedido(1)), b.enfileirar(pedido(2))]);
    await a.recarregar();
    assert.equal(a.tamanho(), 2);
  });

  it('rascunhos: só com cifra', async () => {
    const m = memoria();
    const simples = await abrir(m);
    await simples.guardarRascunho('u1:visita:ep-1', { pas: '120' });
    assert.equal(simples.rascunho('u1:visita:ep-1'), undefined);
    assert.equal(m.dados.size, 0);
    const fila = criarFilaOffline(await cofre());
    await fila.guardarRascunho('u1:visita:ep-1', { pas: '120' });
    assert.deepEqual(fila.rascunho<{ pas: string }>('u1:visita:ep-1')?.valor, { pas: '120' });
    await fila.limparRascunhos('u1:');
    assert.equal(fila.rascunho('u1:visita:ep-1'), undefined);
  });
});
