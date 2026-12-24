import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { eq } from 'drizzle-orm';
import type { EstadoDominio } from '../../shared/estado';
import type { Acontecimento } from '../../shared/ficha';
import { auditoriaAcessos, planosCuidados, respostasSatisfacao } from '../db/esquema';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

describe('ficha do doente e reunião', () => {
  let s: ServidorTeste;
  let id: string;
  const agora = new Date('2026-12-11T09:00:00Z');

  const entrar = async (identificador: string) =>
    assert.equal((await s.pedir('/api/sessao', { method: 'POST', json: { identificador, palavraPasse: 'abcd' } })).status, 200);
  const comando = (nome: string, entrada: unknown, idComando: string = randomUUID()) =>
    s.pedir(`/api/comandos/${nome}`, { method: 'POST', json: { idComando, entrada } });
  const ok = async (nome: string, entrada: unknown): Promise<EstadoDominio> => {
    const r = await comando(nome, entrada);
    const corpo = (await r.json()) as { estado: EstadoDominio };
    assert.equal(r.status, 200, JSON.stringify(corpo).slice(0, 300));
    return corpo.estado;
  };
  const ep = (e: EstadoDominio) => e.episodios.find((x) => x.id === id)!;
  const ficha = async () => {
    const r = await s.pedir(`/api/episodios/${id}/ficha`);
    return { r, corpo: (await r.json()) as { acontecimentos: Acontecimento[] } };
  };

  before(async () => {
    s = await iniciarServidorTeste({}, { agora: () => agora });
    await entrar('41820');
    const estado = (await (await s.pedir('/api/estado')).json()) as EstadoDominio;
    id = estado.episodios.find((e) => e.estado === 'ativo' && !e.visitaConcluidaHoje && !e.checkInAt)!.id;
  });
  after(() => s.terminar());

  it('o plano guarda-se com histórico; a segunda pessoa com a versão antiga recebe 409', async () => {
    const plano = { episodioId: id, versao: 0, problemas: 'Pneumonia', objetivos: 'Sem febre', criteriosAlta: '', previsaoAlta: '2026-12-15' };
    const e1 = await ok('atualizarPlanoCuidados', plano);
    assert.equal(ep(e1).planoCuidados?.versao, 1);
    assert.equal(ep(e1).previsaoAltaDias, 4);
    assert.equal(ep(e1).previsaoAltaConfirmada, true);
    const conflito = await comando('atualizarPlanoCuidados', { ...plano, problemas: 'Outro' });
    assert.equal(conflito.status, 409);
    assert.equal(((await conflito.json()) as { erro: string }).erro, 'conflito_versao');
    await ok('atualizarPlanoCuidados', { ...plano, versao: 1, objetivos: 'Marcha autónoma' });
    assert.equal((await s.base.db.select().from(planosCuidados).where(eq(planosCuidados.episodioId, id))).length, 2);
  });

  it('alergias, plano se piorar, decisão, tarefa e transporte sobrevivem a nova leitura e aparecem na linha do tempo', async () => {
    await ok('registarAlergias', { episodioId: id, versao: 0, estado: 'com_alergias', itens: [{ substancia: 'Penicilina', reacao: 'Urticária' }] });
    await ok('atualizarPlanoEscalada', {
      episodioId: id, versao: 0, sinaisAlarme: 'Falta de ar', oQueFazer: '112', contacto: '', desejos: '', aceitaRegresso: 'sim', limites: 'por_definir', limitesTexto: '',
    });
    const r = await ok('iniciarReuniao', { presentes: 'Equipa' });
    await ok('registarDecisaoReuniao', { episodioId: id, decisaoAnteriorId: null, visita: false, motivo: 'Consulta', previsaoAlta: '2026-12-16' });
    const t = await ok('criarTarefa', { episodioId: id, texto: 'Ligar à filha', responsavel: 'Sofia' });
    await ok('concluirTarefa', { tarefaId: t.tarefas[0].id });
    await ok('pedirTransporte', { episodioId: id, motivo: 'TAC', destino: 'HFF', tipo: 'ambulancia_maca', urgente: true });
    const f = await ok('fecharReuniao', { reuniaoId: r.reunioes[0].id, confirmarSemDecisao: true });
    assert.ok(f.reunioes[0].fechadaEm);

    const lido = (await (await s.pedir('/api/estado')).json()) as EstadoDominio;
    const e = ep(lido);
    assert.equal(e.alergias?.itens[0].substancia, 'Penicilina');
    assert.equal(e.planoEscalada?.limites, 'por_definir');
    assert.equal(e.decisaoHoje?.visita, false);
    assert.equal(e.previsaoAltaDias, 5);
    assert.equal(lido.transportes[0].passos.length, 1);

    const { r: resposta, corpo } = await ficha();
    assert.equal(resposta.headers.get('cache-control'), 'no-store');
    const titulos = corpo.acontecimentos.map((a) => a.titulo);
    for (const x of ['Admissão na UHD', 'Sinais vitais', 'Alergias', 'Plano se piorar', 'Reunião: sem visita hoje', 'Tarefa concluída', 'Transporte: pedido']) {
      assert.ok(titulos.includes(x), x);
    }
    const plano = corpo.acontecimentos.filter((a) => a.titulo === 'Plano de cuidados');
    assert.ok(plano.some((a) => a.detalhe?.includes('Objetivos: Marcha autónoma (antes: Sem febre)')));
    const instantes = corpo.acontecimentos.map((a) => a.em);
    assert.deepEqual(instantes, [...instantes].sort().reverse());
    assert.equal((await s.base.db.select().from(auditoriaAcessos).where(eq(auditoriaAcessos.acao, 'leitura_ficha'))).length, 1);
  });

  it('os campos do NEWS2 e o alvo de oxigénio ficam gravados', async () => {
    await entrar('30914');
    await ok('definirAlvoOxigenio', { episodioId: id, baixo: true, motivo: 'DPOC' });
    await ok('registarSinaisVitais', {
      registadoEm: agora.toISOString(), estadoRede: '4g_rua', modoAviao: false, episodioId: id,
      vitais: { pas: 120, pad: 70, fc: 80, spo2: 90, temp: 36.5, registadoEm: 'x', fr: 18, oxigenio: false, consciencia: 'alerta' },
    });
    const e = ep((await (await s.pedir('/api/estado')).json()) as EstadoDominio);
    const v = e.sinaisVitaisAtuais;
    assert.deepEqual([e.escalaSpo2, v.fr, v.oxigenio, v.consciencia, v.escalaSpo2], [2, 18, false, 'alerta', 2]);
    const h = (await (await s.pedir(`/api/episodios/${id}/sinais-vitais`)).json()) as { registos: { fr?: number }[] };
    assert.equal(h.registos.at(-1)!.fr, 18);
  });

  it('ida ao hospital, volta e rastreio ficam gravados; a satisfação não deixa rasto de quem respondeu', async () => {
    await ok('registarRastreioNutricional', { episodioId: id, emRisco: true, rastreioAnteriorId: null });
    const foi = ep(await ok('registarIdaSU', { episodioId: id, em: agora.toISOString(), causa: 'Queda' }));
    assert.deepEqual([foi.estado, foi.idaSu?.causa, foi.rastreioNutricional?.emRisco], ['alerta_su', 'Queda', true]);
    const voltou = ep(await ok('registarVoltaCasa', { episodioId: id }));
    assert.ok(voltou.idaSu?.voltouEm);
    const titulos = (await ficha()).corpo.acontecimentos.map((a) => a.titulo);
    for (const x of ['Foi para o hospital', 'Voltou a casa', 'Rastreio nutricional']) assert.ok(titulos.includes(x), x);

    const e = await ok('registarSatisfacao', { respondente: 'doente', nota: 5 });
    assert.deepEqual(e.respostasSatisfacao, []);
    const [r] = await s.base.db.select().from(respostasSatisfacao);
    assert.equal(r.nota, 5);
    assert.equal((await s.base.db.select().from(auditoriaAcessos).where(eq(auditoriaAcessos.entidadeId, r.id))).length, 0);
  });

  it('a decisão de um dia não passa para o dia seguinte', async () => {
    const amanha = await iniciarNoDiaSeguinte();
    assert.equal(ep(amanha).decisaoHoje, undefined);
  });
  const iniciarNoDiaSeguinte = async () => {
    agora.setUTCDate(12);
    try {
      await entrar('41820'); // A sessão de ontem já acabou.
      return (await (await s.pedir('/api/estado')).json()) as EstadoDominio;
    } finally {
      agora.setUTCDate(11);
    }
  };

  it('a Informática não vê a ficha nem recebe reuniões, tarefas ou transportes', async () => {
    await entrar('50211');
    assert.equal((await s.pedir(`/api/episodios/${id}/ficha`)).status, 403);
    const e = (await (await s.pedir('/api/estado')).json()) as EstadoDominio;
    assert.deepEqual([e.episodios, e.reunioes, e.tarefas, e.transportes], [[], [], [], []]);
  });
});
