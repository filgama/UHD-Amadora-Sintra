import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ErroApi } from './cliente';
import { CHAVE_FILA_OFFLINE, criarFilaOffline, type ArmazenamentoFila, type PedidoFila } from './filaOffline';

function memoria(): ArmazenamentoFila & { dados: Map<string, string> } {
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
    const fila = criarFilaOffline(memoria());
    [1, 2, 3].forEach((n) => fila.enfileirar(pedido(n)));
    const vistos: string[] = [];
    const r = await fila.reenviarFila(async (p) => void vistos.push(p.idComando), 'u1');
    assert.equal(r.enviados, 3);
    assert.equal(r.falhados, 0);
    assert.deepEqual(vistos, ['id-1', 'id-2', 'id-3']);
    assert.equal(fila.tamanho(), 0);
  });

  it('erro de rede no 2.º: enviados = 1 e 2 ficam na fila pela mesma ordem', async () => {
    const fila = criarFilaOffline(memoria());
    [1, 2, 3].forEach((n) => fila.enfileirar(pedido(n)));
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
      const fila = criarFilaOffline(memoria());
      fila.enfileirar(pedido(1));
      const r = await fila.reenviarFila(async () => {
        throw new ErroApi(estado, 'passageiro');
      }, 'u1');
      assert.equal(r.falhados, 0, String(estado));
      assert.equal(fila.tamanho(), 1, String(estado));
    }
  });

  it('409 no 1.º: removido da fila e devolvido como falhado; os seguintes continuam', async () => {
    const fila = criarFilaOffline(memoria());
    [1, 2].forEach((n) => fila.enfileirar(pedido(n)));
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
    const fila = criarFilaOffline(memoria());
    fila.enfileirar(pedido(1));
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
    const fila = criarFilaOffline(memoria());
    [1, 2].forEach((n) => fila.enfileirar(pedido(n)));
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
    const fila = criarFilaOffline(memoria());
    [1, 2].forEach((n) => fila.enfileirar(pedido(n)));
    const r = await fila.reenviarFila(async () => {
      throw new ErroApi(423, 'sessao_bloqueada');
    }, 'u1');
    assert.equal(r.paragem, 'bloqueio');
    assert.equal(r.falhados, 0);
    assert.equal(fila.tamanho(), 2);
    assert.equal(fila.recusados().length, 0);
  });

  it('não reenvia pedidos de outro utilizador e mantém-nos', async () => {
    const fila = criarFilaOffline(memoria());
    fila.enfileirar(pedido(1, 'u1'));
    fila.enfileirar(pedido(2, 'u2'));
    fila.enfileirar(pedido(3, 'u1'));
    const vistos: string[] = [];
    const r = await fila.reenviarFila(async (p) => void vistos.push(p.idComando), 'u1');
    assert.equal(r.enviados, 2);
    assert.deepEqual(vistos, ['id-1', 'id-3']);
    assert.deepEqual(fila.itens().map((p) => p.idComando), ['id-2']);
    assert.equal(fila.tamanho('u1'), 0);
    assert.equal(fila.tamanho('u2'), 1);
  });

  it('persiste na chave uhd_fila_offline_v1, sobrevive a nova instância e limpar esvazia', () => {
    const m = memoria();
    criarFilaOffline(m).enfileirar(pedido(1));
    assert.equal(CHAVE_FILA_OFFLINE, 'uhd_fila_offline_v1');
    assert.equal(criarFilaOffline(m).tamanho(), 1);
    criarFilaOffline(m).limpar();
    assert.equal(m.dados.has(CHAVE_FILA_OFFLINE), false);
    assert.equal(criarFilaOffline(m).tamanho(), 0);
  });

  it('conteúdo corrompido na storage é tratado como fila vazia', () => {
    const m = memoria();
    m.setItem(CHAVE_FILA_OFFLINE, '{nao json');
    assert.equal(criarFilaOffline(m).tamanho(), 0);
  });

  it('reenvios concorrentes: o segundo não executa em paralelo', async () => {
    const fila = criarFilaOffline(memoria());
    fila.enfileirar(pedido(1));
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
    const fila = criarFilaOffline(m);
    fila.enfileirar(pedido(1));
    fila.enfileirar(pedido(2, 'u2'));
    await fila.reenviarFila(async () => {
      throw new ErroApi(400, 'invalido', 'registadoEm demasiado antigo (mais de 72 h).');
    }, 'u1');
    assert.equal(fila.tamanho(), 1);
    const rec = criarFilaOffline(m).recusados('u1');
    assert.equal(rec.length, 1);
    assert.equal(rec[0].idComando, 'id-1');
    assert.equal(rec[0].estado, 400);
    assert.equal(rec[0].mensagem, 'registadoEm demasiado antigo (mais de 72 h).');
    assert.ok(rec[0].recusadoEm);
    assert.equal(fila.recusados('u2').length, 0);
    fila.dispensarRecusado('id-1');
    assert.equal(fila.recusados().length, 0);
  });

  it('limpar esvazia também os recusados', async () => {
    const fila = criarFilaOffline(memoria());
    fila.enfileirar(pedido(1));
    await fila.reenviarFila(async () => {
      throw new ErroApi(400, 'invalido');
    }, 'u1');
    assert.equal(fila.recusados().length, 1);
    fila.limpar();
    assert.equal(fila.recusados().length, 0);
  });

  it('pedido enfileirado durante um reenvio é enviado na mesma chamada', async () => {
    const fila = criarFilaOffline(memoria());
    fila.enfileirar(pedido(1));
    const vistos: string[] = [];
    const r = await fila.reenviarFila(async (p) => {
      vistos.push(p.idComando);
      if (p.idComando === 'id-1') fila.enfileirar(pedido(2));
    }, 'u1');
    assert.deepEqual(vistos, ['id-1', 'id-2']);
    assert.equal(r.enviados, 2);
    assert.equal(fila.tamanho(), 0);
  });

  it('o ciclo de reenvio pára quando há erro de rede (não repete sem fim)', async () => {
    const fila = criarFilaOffline(memoria());
    fila.enfileirar(pedido(1));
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
    const fila = criarFilaOffline({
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
    [1, 2].forEach((n) => fila.enfileirar(pedido(n)));
    falhar = true;
    const vistos: string[] = [];
    const r = await fila.reenviarFila(async (p) => void vistos.push(p.idComando), 'u1');
    assert.equal(r.paragem, 'armazenamento');
    assert.deepEqual(vistos, ['id-1']);
  });

  it('falha a gravar os recusados: o pedido não sai da fila e pára com armazenamento', async () => {
    const m = memoria();
    const fila = criarFilaOffline({
      getItem: m.getItem,
      setItem: (k, v) => {
        if (k === 'uhd_fila_offline_recusados_v1') throw new Error('quota');
        m.setItem(k, v);
      },
      removeItem: m.removeItem,
    });
    fila.enfileirar(pedido(1));
    const r = await fila.reenviarFila(async () => {
      throw new ErroApi(400, 'invalido', 'antigo');
    }, 'u1');
    assert.equal(r.paragem, 'armazenamento');
    assert.equal(r.falhados, 0);
    assert.deepEqual(fila.itens().map((p) => p.idComando), ['id-1']);
  });
});
