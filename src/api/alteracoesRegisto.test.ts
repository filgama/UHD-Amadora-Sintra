import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarAlteracoes, calcularAlteracoes } from './alteracoesRegisto';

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

  it('aplica as alterações sobre o registo mais recente sem perder campos alterados entretanto', () => {
    const recente = {
      ...base,
      versao: 4,
      validacao: { ...base.validacao, observacoes: 'de outro comando' },
    };
    const r = aplicarAlteracoes(recente, { validacao: { telefoneContacto: '916' }, nome: 'B' });
    assert.equal(r.versao, 4);
    assert.equal(r.nome, 'B');
    assert.deepEqual(r.validacao, { contactoValidado: false, telefoneContacto: '916', observacoes: 'de outro comando' });
    assert.deepEqual(r.moradaInternamento, base.moradaInternamento);
  });

  it('alterações em sequência acumulam (sem reverter a anterior)', () => {
    const a1 = calcularAlteracoes(base, { ...base, validacao: { ...base.validacao, telefoneContacto: '916' } });
    const depois1 = aplicarAlteracoes(base, a1);
    // a segunda edição foi construída a partir do candidato antigo (o comando 1 ainda não tinha voltado)
    const a2 = calcularAlteracoes(base, { ...base, validacao: { ...base.validacao, contactoValidado: true } });
    const depois2 = aplicarAlteracoes(depois1, a2);
    assert.deepEqual(depois2.validacao, { contactoValidado: true, telefoneContacto: '916', observacoes: 'x' });
  });
});
