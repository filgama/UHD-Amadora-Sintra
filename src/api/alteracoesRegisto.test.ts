import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calcularAlteracoes, entradaAtualizarCandidato } from './alteracoesRegisto';

const base = {
  id: 'c1',
  versao: 3,
  nome: 'A',
  validacao: { contactoValidado: false, telefoneContacto: '', observacoes: 'x' },
  moradaInternamento: { texto: 'Rua 1', coords: { lat: 1, lon: 2 } },
};

describe('alteracoesRegisto', () => {
  it('calcula só os campos alterados (um nível dentro de objetos)', () => {
    const editado = {
      ...base,
      validacao: { ...base.validacao, telefoneContacto: '916', contactoValidado: false },
      moradaInternamento: { ...base.moradaInternamento, texto: 'Rua 2' },
    };
    assert.deepEqual(calcularAlteracoes(base, editado), {
      validacao: { telefoneContacto: '916' },
      moradaInternamento: { texto: 'Rua 2' },
    });
  });

  it('sem alterações → objeto vazio; versao é ignorada', () => {
    assert.deepEqual(calcularAlteracoes(base, { ...base, versao: 9 }), {});
  });

  it('entrada de atualizarCandidato: só validação e texto/pin da morada, com a versão mais recente', () => {
    const alteracoes = calcularAlteracoes(base, {
      ...base,
      nome: 'B',
      validacao: { ...base.validacao, telefoneContacto: '916' },
      moradaInternamento: { texto: 'Rua 2', coords: { lat: 9, lon: 9 } },
    });
    assert.deepEqual(entradaAtualizarCandidato('c1', 4, alteracoes), {
      id: 'c1',
      versao: 4,
      validacao: { telefoneContacto: '916' },
      moradaInternamento: { texto: 'Rua 2' },
    });
  });

  it('entrada de atualizarCandidato: null quando nada editável mudou', () => {
    assert.equal(entradaAtualizarCandidato('c1', 4, calcularAlteracoes(base, { ...base, nome: 'B' })), null);
    assert.equal(entradaAtualizarCandidato('c1', 4, {}), null);
  });
});
