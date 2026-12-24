import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ErroApi } from './cliente';
import { criarIdsPorConfirmar, resultadoDesconhecido } from './idsPorConfirmar';

function novo() {
  let n = 0;
  return criarIdsPorConfirmar(() => `id-${++n}`);
}

describe('idsPorConfirmar', () => {
  it('sem falhas, cada ação tem um idComando novo', () => {
    const ids = novo();
    assert.notEqual(ids.idPara('registarSinaisVitais', { a: 1 }), ids.idPara('registarSinaisVitais', { a: 1 }));
  });

  it('sem resposta: repetir a mesma ação com a mesma entrada reutiliza o idComando', () => {
    const ids = novo();
    const id = ids.idPara('submeterAvaliacaoUHD', { candidatoId: 'c1', rascunho: { a: 1, b: 2 } });
    ids.semResposta('submeterAvaliacaoUHD', { candidatoId: 'c1', rascunho: { a: 1, b: 2 } }, id);
    assert.equal(ids.porResponder(id), true);
    assert.equal(ids.idPara('submeterAvaliacaoUHD', { rascunho: { b: 2, a: 1 }, candidatoId: 'c1' }), id);
  });

  it('outra entrada ou outro comando é outra ação', () => {
    const ids = novo();
    ids.semResposta('toggleItemMala', { itemId: 'a' }, 'x');
    assert.notEqual(ids.idPara('toggleItemMala', { itemId: 'b' }), 'x');
    assert.notEqual(ids.idPara('toggleEquipaAtiva', { itemId: 'a' }), 'x');
  });

  it('a hora do toque e o estado da rede não fazem uma ação nova', () => {
    const ids = novo();
    const entrada = (h: string) => ({ episodioId: 'e', nota: 'n', registadoEm: h, estadoRede: '4g_rua', modoAviao: false });
    ids.semResposta('registarAdministracao', entrada('2026-12-11T08:00:00Z'), 'x');
    assert.equal(ids.idPara('registarAdministracao', entrada('2026-12-11T08:01:00Z')), 'x');
  });

  it('libertar: depois da resposta do servidor, a ação seguinte tem id novo', () => {
    const ids = novo();
    ids.semResposta('gerarHL7', {}, 'x');
    ids.libertar('x');
    assert.equal(ids.porResponder('x'), false);
    assert.notEqual(ids.idPara('gerarHL7', {}), 'x');
  });

  it('estado novo: liberta os que alternam e mantém os outros', () => {
    const ids = novo();
    ids.semResposta('toggleEquipaAtiva', { equipaId: 'eq-a' }, 't');
    ids.semResposta('registarAtrasoCascata', { episodioId: 'e', minutos: 15 }, 'a');
    ids.semResposta('submeterAvaliacaoUHD', { candidatoId: 'c1' }, 's');
    ids.estadoAtualizado();
    assert.notEqual(ids.idPara('toggleEquipaAtiva', { equipaId: 'eq-a' }), 't');
    assert.notEqual(ids.idPara('registarAtrasoCascata', { episodioId: 'e', minutos: 15 }), 'a');
    assert.equal(ids.idPara('submeterAvaliacaoUHD', { candidatoId: 'c1' }), 's');
  });

  it('mudar de ideias e voltar atrás (A, B, A) é uma ação nova; outro doente não interfere', () => {
    const ids = novo();
    const pin = (candidatoId: string, lat: number) => ({ candidatoId, coords: { lat, lng: -9 } });
    ids.semResposta('confirmarPinCandidato', pin('c1', 1), 'a');
    ids.semResposta('confirmarPinCandidato', pin('c2', 1), 'outro');
    ids.idPara('confirmarPinCandidato', pin('c1', 2));
    assert.notEqual(ids.idPara('confirmarPinCandidato', pin('c1', 1)), 'a');
    assert.equal(ids.idPara('confirmarPinCandidato', pin('c2', 1)), 'outro');
  });

  it('só é desconhecido o resultado sem resposta legível', () => {
    assert.equal(resultadoDesconhecido(new ErroApi(0, 'rede')), true);
    assert.equal(resultadoDesconhecido(new ErroApi(503, 'rede')), true);
    assert.equal(resultadoDesconhecido(new ErroApi(200, 'erro_http')), true);
    assert.equal(resultadoDesconhecido(new ErroApi(400, 'invalido')), false);
    assert.equal(resultadoDesconhecido(new ErroApi(500, 'erro_interno')), false);
    assert.equal(resultadoDesconhecido(new ErroApi(401, 'sessao_expirada')), false);
  });
});
