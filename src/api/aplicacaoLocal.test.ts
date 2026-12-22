import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import { ErroComando, type DefinicaoComando, type EstadoDominio } from '../../shared/estado';
import { aplicarPedidoLocal, descreverRecusado, reaplicarFila } from './aplicacaoLocal';
import type { PedidoFila } from './filaOffline';
import { NOTA_CHECKOUT_DEFEITO } from '../dominio/notas';
import type { PerfilUtilizador } from '../types/uhd';

const perfil = { id: 'u1', role: 'enfermeiro_uhd' } as unknown as PerfilUtilizador;
const estado = { kmPoupadosHoje: 0 } as unknown as EstadoDominio;

const somar: DefinicaoComando<{ n: number }> = {
  nome: 'somar',
  entrada: z.object({ n: z.number() }) as unknown as z.ZodType<{ n: number }>,
  tipo: 'intencao',
  permitido: () => true,
  executar: (e, { n }) => ({ estado: { ...e, kmPoupadosHoje: e.kmPoupadosHoje + n } }),
};
const falha: DefinicaoComando<unknown> = {
  nome: 'falha',
  entrada: z.object({}) as unknown as z.ZodType<unknown>,
  tipo: 'intencao',
  permitido: () => true,
  executar: () => {
    throw new ErroComando('invalido', 'não aplicável');
  },
};
const comandos = { somar, falha };
const p = (id: string, nome: string, entrada: unknown): PedidoFila => ({
  idComando: id,
  nome,
  entrada,
  criadoEm: '2026-12-11T10:00:00.000Z',
  utilizadorId: 'u1',
});

describe('aplicacaoLocal', () => {
  it('aplica um comando em fila ao estado', () => {
    assert.equal(aplicarPedidoLocal(estado, p('1', 'somar', { n: 2 }), perfil, comandos).kmPoupadosHoje, 2);
  });

  it('comando desconhecido lança ErroComando', () => {
    assert.throws(() => aplicarPedidoLocal(estado, p('1', 'x', {}), perfil, comandos), ErroComando);
  });

  it('reaplicarFila salta o que lança sem estragar os outros, por ordem', () => {
    const r = reaplicarFila(
      estado,
      [p('1', 'somar', { n: 1 }), p('2', 'falha', {}), p('3', 'somar', { n: 5 })],
      perfil,
      comandos,
    );
    assert.equal(r.kmPoupadosHoje, 6);
  });
});

describe('descreverRecusado', () => {
  it('descreve em português com doente e hora de Lisboa', () => {
    const d = descreverRecusado(
      {
        ...p('9', 'registarSinaisVitais', { episodioId: 'ep-1', registadoEm: '2026-07-01T10:30:00.000Z' }),
        estado: 400,
        codigo: 'invalido',
        mensagem: 'registadoEm demasiado antigo (mais de 72 h).',
      },
      [{ id: 'ep-1', nome: 'Maria Silva', processo: '123' }],
    );
    assert.equal(d.acao, 'Sinais vitais');
    assert.match(d.doente, /Maria Silva.*123/);
    assert.match(d.registadoEm, /11:30/);
    assert.equal(d.motivo, 'registadoEm demasiado antigo (mais de 72 h).');
  });
});

describe('descreverRecusado: texto escrito', () => {
  const recusar = (nome: string, entrada: unknown) =>
    descreverRecusado({ ...p('9', nome, entrada), estado: 409, codigo: 'conflito' }, []);

  it('check-out devolve a nota final para copiar', () => {
    assert.equal(recusar('registarCheckOut', { notaFinal: 'Penso trocado' }).texto, 'Penso trocado');
  });

  it('monitorização devolve as observações', () => {
    assert.equal(recusar('registarMonitorizacaoVisita', { dados: { observacoes: 'Doente com dor' } }).texto, 'Doente com dor');
  });

  it('sinais vitais, colheita e terapêutica devolvem o que foi registado', () => {
    const vitais = { pas: 120, pad: 70, fc: 80, spo2: 97, temp: 36.6 };
    assert.equal(recusar('registarSinaisVitais', { vitais }).texto, 'PA 120/70 · FC 80 · SpO2 97% · 36.6 °C');
    assert.equal(recusar('registarColheitaSangue', { tipoAnalise: 'PCR' }).texto, 'PCR');
    assert.equal(recusar('registarAdministracao', { nota: 'Ceftriaxona 2g' }).texto, 'Ceftriaxona 2g');
  });

  it('a nota preenchida pela app não conta como texto escrito', () => {
    assert.equal(NOTA_CHECKOUT_DEFEITO, 'Visita concluída conforme plano de cuidados.');
    assert.ok(!('texto' in recusar('registarCheckOut', { notaFinal: NOTA_CHECKOUT_DEFEITO })));
  });

  it('sem texto, o campo não existe', () => {
    assert.ok(!('texto' in recusar('registarCheckOut', { notaFinal: '  ' })));
    assert.ok(!('texto' in recusar('registarMonitorizacaoVisita', { dados: {} })));
    assert.ok(!('texto' in recusar('registarSinaisVitais', {})));
  });
});
