import test from 'node:test';
import assert from 'node:assert/strict';
import { construirEstadoSeed } from './estadoInicial';
import { COMANDOS } from './comandos';
import { ctxTeste } from './comandos/testeUtil';
import { comandosDaEmergencia, episodioDoProcesso, erroEmergencia, type RegistoEmergencia } from './emergencia';

const reg = (over: Partial<RegistoEmergencia> = {}): RegistoEmergencia => ({
  id: 'e1',
  idVitais: 'v1',
  idNota: 'n1',
  mecanografico: '41820',
  processo: 'UHD-2026-421',
  vitais: { pas: '118', pad: '72', fc: '88', spo2: '96', temp: '36.8' },
  valoresConfirmados: false,
  nota: 'Sem dor',
  registadoEm: '2026-12-11T08:30:00.000Z',
  ...over,
});

test('episodioDoProcesso: só com o número completo', () => {
  const { episodios } = construirEstadoSeed();
  assert.equal(episodioDoProcesso(episodios, 'uhd 2026 421')?.processo, 'UHD-2026-421');
  assert.equal(episodioDoProcesso(episodios, '421'), undefined);
  assert.equal(episodioDoProcesso(episodios, ''), undefined);
});

test('comandosDaEmergencia: gravam na ficha com a hora da medição', () => {
  const s = construirEstadoSeed();
  const ep = episodioDoProcesso(s.episodios, reg().processo)!;
  let estado = s;
  for (const c of comandosDaEmergencia(reg(), ep)) {
    const def = COMANDOS[c.nome];
    estado = def.executar(estado, def.entrada.parse(c.entrada), ctxTeste('enfermeiro_uhd')).estado;
  }
  const depois = estado.episodios.find((e) => e.id === ep.id)!;
  assert.equal(depois.sinaisVitaisAtuais.medidoEm, '2026-12-11T08:30:00.000Z');
  assert.equal(depois.notasEvolucao[0].texto, 'Sem dor');
  assert.equal(depois.notasEvolucao[0].criadaEm, '2026-12-11T08:30:00.000Z');
});

test('uma medição incompleta vai na nota, nunca como sinais vitais', () => {
  const r = reg({ vitais: { ...reg().vitais, spo2: '' }, nota: '' });
  assert.equal(erroEmergencia(r), null);
  const cs = comandosDaEmergencia(r, { id: 'ep-1' });
  assert.deepEqual(cs.map((c) => c.nome), ['escreverNota']);
  assert.match((cs[0].entrada as { texto: string }).texto, /Medição incompleta: PAS 118.*FC 88/);
});

test('erroEmergencia: pede quem, de quem, alguma medição, e confirmação de valores estranhos', () => {
  assert.match(erroEmergencia(reg({ mecanografico: ' ' }))!, /mecanográfico/);
  assert.match(erroEmergencia(reg({ processo: '' }))!, /processo/);
  assert.match(erroEmergencia(reg({ vitais: { ...reg().vitais, pas: '999' } }))!, /não aceite/);
  const estranho = { ...reg().vitais, pas: '230' };
  assert.match(erroEmergencia(reg({ vitais: estranho }))!, /Confirme a medição/);
  assert.equal(erroEmergencia(reg({ vitais: estranho, valoresConfirmados: true })), null);
});
