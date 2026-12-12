import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FormularioMetricas, TabelaPergunta } from '../../shared/metricas';
import { criarBaseTeste, type BaseTeste } from '../test/bdTeste';
import { avaliacoesUhd, doentes, episodiosUhd, equipas, monitorizacoesVisita, moradasInternamento } from '../db/esquema';
import { prepararBase } from '../estado/repositorio';
import { calcularFormularios } from './formularios';

const AGORA = new Date('2027-02-15T12:00:00Z');
let seq = 0;

async function baseVazia(): Promise<BaseTeste> {
  const bd = await criarBaseTeste();
  await prepararBase(bd.db, AGORA, { seedDemo: false });
  return bd;
}

async function criarEpisodio(bd: BaseTeste): Promise<{ id: string; doenteId: string }> {
  const n = ++seq;
  const [eq] = await bd.db
    .insert(equipas)
    .values({ nome: `Eq ${n}`, viatura: 'V', turno: 'Manha', horaSaida: '08:00', horaFimTurno: '16:00', ativa: true, telefone: '1', ultimaLat: 38.7, ultimaLon: -9.2 })
    .returning({ id: equipas.id });
  const [d] = await bd.db
    .insert(doentes)
    .values({ processo: `P${n}`, nome: `Doente ${n}`, dataNascimento: '1950-01-01', sexo: 'F', moradaFiscalHl7: 'x' })
    .returning({ id: doentes.id });
  const [m] = await bd.db
    .insert(moradasInternamento)
    .values({ texto: 'Rua', codigoPostal: '2700-000', freguesia: 'F', concelho: 'Amadora', lat: 38.7, lon: -9.2, confiancaGeocoder: 'alta', pinConfirmadoManualmente: false })
    .returning({ id: moradasInternamento.id });
  const [e] = await bd.db
    .insert(episodiosUhd)
    .values({
      doenteId: d.id, moradaId: m.id, equipaId: eq.id, diagnostico: 'd', dataAdmissao: '2026-01-02', dataAltaPrevista: '2026-01-02',
      estado: 'ativo', riscoPrioridade: 1, competenciaNecessaria: 'medico', duracaoVisitaMin: 30,
    })
    .returning({ id: episodiosUhd.id });
  return { id: e.id, doenteId: d.id };
}

async function criarAvaliacao(bd: BaseTeste, o: { processo: string; criadoEm: string; admissao?: 'sim' | 'nao'; dados?: Record<string, unknown> }) {
  await bd.db.insert(avaliacoesUhd).values({
    candidatoId: `c${++seq}`, processo: o.processo, nomeDoente: 'N', diagnostico: 'd', registadoEmRotulo: 'x',
    registadoPorNome: 'a', registadoPorMecanografico: '1', tipoAvaliacao: 'primeira_avaliacao', admissaoUhd: o.admissao ?? 'sim',
    dados: o.dados ?? {}, criadoEm: new Date(o.criadoEm),
  });
}

async function criarMonitorizacao(bd: BaseTeste, episodioId: string, criadoEm: string, dados: Record<string, unknown>) {
  await bd.db.insert(monitorizacoesVisita).values({
    episodioId, contextoOrigem: 'terreno', autorNome: 'a', autorNumeroMecanografico: '1', registadoEmRotulo: 'x',
    criadoOffline: false, sincronizado: true, incluiPresencial: true, incluiTelefonica: false, nivelPrevencao: null, dados,
    criadoEm: new Date(criadoEm),
  });
}

const form = (r: FormularioMetricas[], chave: FormularioMetricas['chave']) => r.find((f) => f.chave === chave)!;
const pergunta = (f: FormularioMetricas, campo: string): TabelaPergunta => f.perguntas.find((p) => p.campo === campo)!;
const resp = (t: TabelaPergunta, valor: string) => t.linhas.find((l) => l.valor === valor)!;

test('conta respostas sim/não no mês e no acumulado', async () => {
  const bd = await baseVazia();
  try {
    await criarAvaliacao(bd, { processo: 'A', criadoEm: '2026-04-10T10:00:00Z', dados: { estabilidadeClinica: 'sim' } });
    await criarAvaliacao(bd, { processo: 'B', criadoEm: '2026-04-20T10:00:00Z', dados: { estabilidadeClinica: 'nao' } });
    await criarAvaliacao(bd, { processo: 'C', criadoEm: '2026-02-20T10:00:00Z', dados: { estabilidadeClinica: 'sim' } });
    await criarAvaliacao(bd, { processo: 'D', criadoEm: '2026-05-02T10:00:00Z', dados: { estabilidadeClinica: 'sim' } });
    const f = form(await calcularFormularios(bd.db, 2026, 4, AGORA), 'avaliacao_uhd');
    const p = pergunta(f, 'estabilidadeClinica');
    assert.equal(p.multipla, false);
    assert.equal(resp(p, 'sim').rotulo, 'Sim');
    assert.equal(resp(p, 'nao').rotulo, 'Não');
    assert.equal(resp(p, 'sim').registosMes, 1);
    assert.equal(resp(p, 'sim').registosAcum, 2);
    assert.equal(resp(p, 'nao').registosMes, 1);
    assert.equal(resp(p, 'nao').registosAcum, 1);
    assert.equal(f.totais.registosMes, 2);
    assert.equal(f.totais.registosAcum, 3);
    assert.equal(f.serieRegistos.length, 12);
    assert.deepEqual(f.serieRegistos.slice(0, 6), [0, 1, 0, 2, 1, 0]);
  } finally {
    await bd.terminar();
  }
});

test('motivosIncumprimento com dois valores conta nos dois e marca multipla', async () => {
  const bd = await baseVazia();
  try {
    await criarAvaliacao(bd, {
      processo: 'A', criadoEm: '2026-04-10T10:00:00Z', admissao: 'nao',
      dados: { motivosIncumprimento: ['criterios_sociais', 'sem_vaga_uhd'] },
    });
    const f = form(await calcularFormularios(bd.db, 2026, 4, AGORA), 'avaliacao_uhd');
    const p = pergunta(f, 'motivosIncumprimento');
    assert.equal(p.multipla, true);
    assert.equal(resp(p, 'criterios_sociais').registosMes, 1);
    assert.equal(resp(p, 'sem_vaga_uhd').registosMes, 1);
    assert.equal(resp(p, 'sem_vaga_uhd').doentesAcum, 1);
    assert.equal(f.totais.registosMes, 1);
    assert.equal(p.semResposta.registosMes, 0);
  } finally {
    await bd.terminar();
  }
});

test('presencial ausente conta em Sem resposta', async () => {
  const bd = await baseVazia();
  try {
    const e = await criarEpisodio(bd);
    await criarMonitorizacao(bd, e.id, '2026-04-10T10:00:00Z', { telefonica: { origem: 'entre_equipa_uhd', tipoEquipa: '' }, observacoes: '' });
    await criarMonitorizacao(bd, e.id, '2026-04-11T10:00:00Z', { presencial: { modalidade: 'programada' }, observacoes: '' });
    const f = form(await calcularFormularios(bd.db, 2026, 4, AGORA), 'monitorizacao_visita');
    const mod = pergunta(f, 'presencial.modalidade');
    assert.equal(mod.semResposta.registosMes, 1);
    assert.equal(resp(mod, 'programada').registosMes, 1);
    assert.equal(pergunta(f, 'telefonica.tipoEquipa').semResposta.registosMes, 2); // '' e telefonica/campo ausente
    assert.equal(resp(pergunta(f, 'telefonica.origem'), 'entre_equipa_uhd').registosMes, 1);
    assert.equal(f.totais.doentesMes, 1);
  } finally {
    await bd.terminar();
  }
});

test('doentes distintos: duas avaliações do mesmo processo contam 1 doente', async () => {
  const bd = await baseVazia();
  try {
    await criarAvaliacao(bd, { processo: 'X', criadoEm: '2026-04-10T10:00:00Z', dados: { terapeuticaDisponivel: 'sim' } });
    await criarAvaliacao(bd, { processo: 'X', criadoEm: '2026-04-12T10:00:00Z', dados: { terapeuticaDisponivel: 'sim' } });
    await criarAvaliacao(bd, { processo: 'Y', criadoEm: '2026-03-12T10:00:00Z', dados: { terapeuticaDisponivel: 'sim' } });
    const f = form(await calcularFormularios(bd.db, 2026, 4, AGORA), 'avaliacao_uhd');
    const l = resp(pergunta(f, 'terapeuticaDisponivel'), 'sim');
    assert.equal(l.registosMes, 2);
    assert.equal(l.doentesMes, 1);
    assert.equal(l.registosAcum, 3);
    assert.equal(l.doentesAcum, 2);
    assert.deepEqual(f.totais, { registosMes: 2, registosAcum: 3, doentesMes: 1, doentesAcum: 2 });
  } finally {
    await bd.terminar();
  }
});

test('valor desconhecido aparece com o próprio valor', async () => {
  const bd = await baseVazia();
  try {
    await criarAvaliacao(bd, { processo: 'A', criadoEm: '2026-04-10T10:00:00Z', dados: { tipoTransporte: 'helicoptero' } });
    const f = form(await calcularFormularios(bd.db, 2026, 4, AGORA), 'avaliacao_uhd');
    const l = resp(pergunta(f, 'tipoTransporte'), 'helicoptero');
    assert.equal(l.rotulo, 'helicoptero');
    assert.equal(l.registosMes, 1);
  } finally {
    await bd.terminar();
  }
});

test('mês futuro não falha e devolve zeros', async () => {
  const bd = await baseVazia();
  try {
    await criarAvaliacao(bd, { processo: 'A', criadoEm: '2026-04-10T10:00:00Z', dados: { terapeuticaDisponivel: 'sim' } });
    const r = await calcularFormularios(bd.db, 2027, 6, AGORA);
    const f = form(r, 'avaliacao_uhd');
    assert.equal(f.totais.registosMes, 0);
    assert.equal(f.totais.registosAcum, 0);
    assert.equal(f.serieRegistos.length, 12);
    assert.equal(resp(pergunta(f, 'terapeuticaDisponivel'), 'sim').registosMes, 0);
  } finally {
    await bd.terminar();
  }
});
