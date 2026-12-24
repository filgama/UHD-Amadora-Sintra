import test from 'node:test';
import assert from 'node:assert/strict';
import type { EstadoDominio } from '../../../shared/estado';
import { gerarMalaEquipa } from '../../engine/clinicalOps';
import { calcularRotasAtuais, otimizarRotasVRP } from '../../engine/geoRouting';
import { naRota } from '../../engine/rota';
import type { EpisodioUHD, RoleUtilizador } from '../../types/uhd';
import { construirEstadoSeed } from '../estadoInicial';
import { COMANDOS } from './index';
import { ctxTeste } from './testeUtil';

const seed = (over: Partial<EpisodioUHD> = {}): { s: EstadoDominio; id: string } => {
  const s = construirEstadoSeed();
  const id = s.episodios[0].id;
  return {
    id,
    s: {
      ...s,
      episodios: s.episodios.map((e, i) =>
        i === 0
          ? { ...e, estado: 'ativo', visitaNaoProgramadaPendente: undefined, visitaConcluidaHoje: false, checkInAt: undefined, checkOutAt: undefined, ...over }
          : e,
      ),
    },
  };
};
const correr = (s: EstadoDominio, nome: string, entrada: unknown, role: RoleUtilizador = 'enfermeiro_uhd', agora?: Date) => {
  const def = COMANDOS[nome];
  const ctx = ctxTeste(role, agora ? { agora } : {});
  assert.ok(def.permitido(ctx.perfil, ctx), `${nome} permitido a ${role}`);
  return def.executar(s, def.entrada.parse(entrada), ctx).estado;
};
const ep = (s: EstadoDominio, id: string) => s.episodios.find((e) => e.id === id)!;
const comReuniao = (s: EstadoDominio) => correr(s, 'iniciarReuniao', { presentes: 'Equipa' });
const decidir = (s: EstadoDominio, id: string, e: object, role?: RoleUtilizador) =>
  correr(s, 'registarDecisaoReuniao', { episodioId: id, decisaoAnteriorId: ep(s, id).decisaoHoje?.id ?? null, visita: true, ...e }, role);

const escalada = (episodioId: string, over: object = {}) => ({
  episodioId, versao: 0, sinaisAlarme: 'Falta de ar', oQueFazer: 'Ligar', contacto: '', desejos: '', aceitaRegresso: 'sim', limites: 'por_definir', limitesTexto: '', ...over,
});

test('a Informática não usa nenhum comando da ficha nem da reunião', () => {
  for (const nome of ['escreverNota', 'registarAlergias', 'atualizarPlanoCuidados', 'atualizarPlanoEscalada', 'iniciarReuniao', 'registarDecisaoReuniao', 'fecharReuniao', 'criarTarefa', 'concluirTarefa', 'pedirTransporte', 'atualizarTransporte']) {
    const ctx = ctxTeste('informatica_it');
    assert.equal(COMANDOS[nome].permitido(ctx.perfil, ctx), false, nome);
  }
});

test('alergias: «com alergias» obriga a dizer quais, e as escritas não se perdem ao escolher «sem»', () => {
  const { s, id } = seed();
  assert.equal(ep(s, id).alergias, undefined);
  assert.throws(() => correr(s, 'registarAlergias', { episodioId: id, versao: 0, estado: 'com_alergias', itens: [] }), /pelo menos uma/);
  assert.throws(() => correr(s, 'registarAlergias', { episodioId: id, versao: 0, estado: 'sem_alergias', itens: [{ substancia: 'Penicilina', reacao: '' }] }), /confirme/);
  const d = correr(s, 'registarAlergias', { episodioId: id, versao: 0, estado: 'com_alergias', itens: [{ substancia: 'Penicilina', reacao: 'Urticária' }] });
  assert.equal(ep(d, id).alergias?.versao, 1);
  assert.equal(COMANDOS.registarAlergias.versaoAtual!(d, { episodioId: id }), 1);
  assert.equal(COMANDOS.registarAlergias.versaoAtual!(d, { episodioId: 'nao-existe' }), undefined);
});

test('plano de cuidados: rever a data confirma-a; uma data passada é recusada; o alerta não se perde', () => {
  const { s, id } = seed({ estado: 'alerta_clinico', previsaoAltaDias: 4 });
  const base = { episodioId: id, versao: 0, problemas: 'P', objetivos: '', criteriosAlta: '' };
  assert.throws(() => correr(s, 'atualizarPlanoCuidados', { ...base, previsaoAlta: '2026-12-10' }), /já passou/);
  const d = ep(correr(s, 'atualizarPlanoCuidados', { ...base, previsaoAlta: '2026-12-11' }), id);
  assert.deepEqual([d.previsaoAltaDias, d.previsaoAltaConfirmada, d.altaHoje, d.estado], [0, true, true, 'alerta_clinico']);
  // Mudar só o resto não confirma uma data que ninguém reviu, mesmo que já tenha passado.
  const { s: s2, id: id2 } = seed({ previsaoAltaDias: -2, previsaoAltaConfirmada: undefined });
  const mantida = ep(correr(s2, 'atualizarPlanoCuidados', { ...base, episodioId: id2 }), id2);
  assert.deepEqual([mantida.previsaoAltaDias, mantida.previsaoAltaConfirmada, mantida.planoCuidados?.problemas], [-2, undefined, 'P']);
  const semData = ep(correr(s, 'atualizarPlanoCuidados', { ...base, previsaoAlta: null }), id);
  assert.deepEqual([semData.previsaoAltaDias, semData.previsaoAltaConfirmada], [null, undefined]);
});

test('limites ao tratamento: só um médico os define, altera ou retira', () => {
  const { s, id } = seed();
  const comLimites = escalada(id, { limites: 'com_limites', limitesTexto: 'Não ventilar' });
  assert.throws(() => correr(s, 'atualizarPlanoEscalada', comLimites), /Só um médico/);
  assert.throws(() => correr(s, 'atualizarPlanoEscalada', escalada(id, { limites: 'sem_limites' })), /Só um médico/);
  assert.throws(() => correr(s, 'atualizarPlanoEscalada', escalada(id, { limites: 'com_limites' }), 'medico_uhd'), /quais são/);
  const d = correr(s, 'atualizarPlanoEscalada', comLimites, 'medico_uhd');
  const decididoPor = ep(d, id).planoEscalada!.limitesPor;
  assert.ok(decididoPor);
  // A enfermagem altera o resto e a decisão do médico fica com o nome dele.
  const depois = ep(correr(d, 'atualizarPlanoEscalada', { ...comLimites, versao: 1, contacto: '912' }), id).planoEscalada!;
  assert.deepEqual([depois.contacto, depois.limitesPor, depois.versao], ['912', decididoPor, 2]);
  assert.throws(() => correr(d, 'atualizarPlanoEscalada', escalada(id, { versao: 1 })), /Só um médico/);
});

test('depois da alta a ficha não se altera, mas uma nota que chegou tarde não se perde', () => {
  const { s, id } = seed({ estado: 'alta_concluida' });
  assert.throws(() => correr(s, 'registarAlergias', { episodioId: id, versao: 0, estado: 'sem_alergias', itens: [] }), /já teve alta/);
  assert.equal(ep(correr(s, 'escreverNota', { episodioId: id, texto: 'Tarde', registadoEm: '2026-12-11T09:00:00Z', estadoRede: 'offline', modoAviao: false }), id).notasEvolucao[0].texto, 'Tarde');
});

test('reunião: uma por dia, e fechar com doentes por decidir pede confirmação', () => {
  const { s } = seed();
  const r1 = comReuniao(s);
  assert.equal(correr(r1, 'iniciarReuniao', { presentes: 'Outros' }, 'medico_uhd').reunioes.length, 1);
  const reuniaoId = r1.reunioes[0].id;
  assert.throws(() => correr(r1, 'fecharReuniao', { reuniaoId }), /sem decisão/);
  const f = correr(r1, 'fecharReuniao', { reuniaoId, confirmarSemDecisao: true });
  assert.equal(f.reunioes[0].semDecisao.length, s.episodios.filter((e) => e.estado !== 'alta_concluida').length);
  assert.throws(() => correr(f, 'fecharReuniao', { reuniaoId, confirmarSemDecisao: true }), /já foi fechada/);
});

test('sem decisão o doente fica na rota; só um «não» com motivo o retira da rota, da mala e do otimizador', () => {
  const { s, id } = seed();
  assert.throws(() => decidir(s, id, {}), /Inicie primeiro/);
  const r = comReuniao(s);
  assert.ok(naRota(ep(r, id)));
  assert.throws(() => decidir(r, id, { visita: false }), /motivo/);
  const d = decidir(r, id, { visita: false, motivo: 'Consulta no hospital' });
  assert.equal(naRota(ep(d, id)), false);
  const eqp = ep(d, id).equipaId;
  assert.ok(!calcularRotasAtuais(d.equipas, d.episodios).some((x) => x.paragens.some((p) => p.episodioId === id)));
  assert.ok(!otimizarRotasVRP(d.equipas, d.episodios).rotasDepois.some((x) => x.paragens.some((p) => p.episodioId === id)));
  assert.ok(!gerarMalaEquipa(eqp, d.episodios).some((i) => i.doentesRef.includes(ep(d, id).nome)));
  assert.ok(naRota(ep(decidir(d, id, { visita: true }), id)));
});

test('doente em alerta: só um médico decide que não há visita, e um alerta novo volta a pô-lo na rota', () => {
  const { s, id } = seed({ estado: 'alerta_clinico' });
  const r = comReuniao(s);
  assert.throws(() => decidir(r, id, { visita: false, motivo: 'x' }), /só um médico/);
  const d = decidir(r, id, { visita: false, motivo: 'Vai à urgência' }, 'medico_uhd');
  assert.equal(naRota(ep(d, id)), false);
  const e = ep(d, id);
  assert.ok(naRota({ ...e, sinaisVitaisAtuais: { ...e.sinaisVitaisAtuais, medidoEm: '2026-12-11T12:00:00Z' } }));
  // Decisão tomada com o doente estável: qualquer alerta posterior o devolve à rota.
  const estavel = seed();
  const semAlerta = ep(decidir(comReuniao(estavel.s), estavel.id, { visita: false, motivo: 'x' }), estavel.id);
  assert.ok(naRota({ ...semAlerta, estado: 'alerta_clinico' }));
  assert.ok(naRota({ ...semAlerta, checkInAt: '10:00' }));
});

test('uma visita não programada acrescentada depois do «não» devolve o doente à rota', () => {
  const { s, id } = seed();
  const d = decidir(comReuniao(s), id, { visita: false, motivo: 'x' });
  const e = ep(d, id);
  const comPedido: EstadoDominio = {
    ...d,
    pedidosNaoProgramados: [{
      id: 'p1', episodioId: id, nomeDoente: e.nome, freguesia: '', monitorizacaoId: 'm', nivelPrevencao: 'P4', competenciaRequerida: 'medico',
      equipaSugeridaId: e.equipaId, equipaSugeridaNome: '', tempoDeslocacaoEstMin: 10, motivoResumo: '', criadoEm: '', estado: 'pendente',
    }],
  };
  const depois = ep(correr(comPedido, 'agendarVisitaNaoProgramada', { pedidoId: 'p1' }), id);
  assert.equal(depois.decisaoHoje?.visita, true);
  assert.ok(naRota(depois));
});

test('decisões: quem não viu a do colega é avisado; depois de fechada fica assinalada', () => {
  const { s, id } = seed();
  const r = comReuniao(s);
  const d = decidir(r, id, { nota: 'A' });
  assert.throws(() => correr(d, 'registarDecisaoReuniao', { episodioId: id, decisaoAnteriorId: null, visita: true }), /já decidiu/);
  const f = correr(d, 'fecharReuniao', { reuniaoId: r.reunioes[0].id, confirmarSemDecisao: true });
  assert.equal(ep(decidir(f, id, { nota: 'B' }), id).decisaoHoje?.depoisDeFechada, true);
});

test('uma visita já começada não se cancela nem muda de equipa', () => {
  const { s, id } = seed({ checkInAt: '09:00' });
  const r = comReuniao(s);
  const outra = s.equipas.find((e) => e.ativa && e.id !== ep(s, id).equipaId)!;
  assert.throws(() => decidir(r, id, { visita: false, motivo: 'x' }), /já começou/);
  assert.throws(() => decidir(r, id, { equipaId: outra.id }), /já começou/);
});

test('tarefas: concluir guarda quem, e só uma vez', () => {
  const { s, id } = seed();
  const c = correr(s, 'criarTarefa', { episodioId: id, texto: 'Ligar à filha', responsavel: 'Sofia' });
  const f = correr(c, 'concluirTarefa', { tarefaId: c.tarefas[0].id }, 'medico_uhd');
  assert.ok(f.tarefas[0].concluidaPor);
  assert.throws(() => correr(f, 'concluirTarefa', { tarefaId: f.tarefas[0].id }), /já foi concluída/);
});

test('transporte: avança um passo de cada vez e dois cliques não avançam dois', () => {
  const { s, id } = seed();
  const p = correr(s, 'pedirTransporte', { episodioId: id, motivo: 'TAC', destino: 'HFF', tipo: 'ambulancia_maca', urgente: false });
  const transporteId = p.transportes[0].id;
  const passo = (x: EstadoDominio, de: string, para: string) => correr(x, 'atualizarTransporte', { transporteId, de, para });
  assert.throws(() => passo(p, 'pedido', 'concluido'), /não pode passar/);
  const c = passo(p, 'pedido', 'confirmado');
  assert.throws(() => passo(c, 'pedido', 'confirmado'), /já mudou/);
  const x = passo(c, 'confirmado', 'cancelado');
  assert.throws(() => passo(x, 'cancelado', 'pedido'), /não pode passar/);
  assert.equal(x.transportes[0].passos.length, 3);
});

test('NEWS2: os campos novos são opcionais e a escala vem do episódio, nunca do cliente', () => {
  const { s, id } = seed();
  const base = { registadoEm: '2026-12-11T09:00:00Z', estadoRede: '4g_rua', modoAviao: false, episodioId: id };
  const vitais = { pas: 120, pad: 70, fc: 80, spo2: 90, temp: 36.5, registadoEm: 'x' };
  // Registo feito sem rede com a versão anterior da aplicação.
  const antigo = ep(correr(s, 'registarSinaisVitais', { ...base, vitais: { ...vitais, escalaSpo2: 2 } }), id).sinaisVitaisAtuais;
  assert.deepEqual([antigo.fr, antigo.escalaSpo2], [undefined, undefined]);
  assert.throws(() => correr(s, 'registarSinaisVitais', { ...base, vitais: { ...vitais, fr: 0 } }));
  const enf = ctxTeste('enfermeiro_uhd');
  assert.equal(COMANDOS.definirAlvoOxigenio.permitido(enf.perfil, enf), false);
  const alvo = correr(s, 'definirAlvoOxigenio', { episodioId: id, baixo: true, motivo: 'DPOC com hipercapnia' }, 'medico_uhd');
  assert.match(ep(alvo, id).notasEvolucao[0].texto, /88 a 92%.*DPOC/);
  assert.throws(() => correr(alvo, 'definirAlvoOxigenio', { episodioId: id, baixo: true, motivo: 'x' }, 'medico_uhd'), /já estava/);
  const novo = ep(correr(alvo, 'registarSinaisVitais', { ...base, vitais: { ...vitais, fr: 16, oxigenio: true, consciencia: 'alerta' } }), id);
  assert.deepEqual([novo.sinaisVitaisAtuais.fr, novo.sinaisVitaisAtuais.oxigenio, novo.sinaisVitaisAtuais.escalaSpo2], [16, true, 2]);
});

test('NEWS2 alto não cria alerta nem muda a prioridade: só se mostra', () => {
  const { s, id } = seed();
  const r = ep(
    correr(s, 'registarSinaisVitais', {
      registadoEm: '2026-12-11T09:00:00Z', estadoRede: '4g_rua', modoAviao: false, episodioId: id,
      vitais: { pas: 120, pad: 70, fc: 80, spo2: 97, temp: 36.5, registadoEm: 'x', fr: 30, oxigenio: true, consciencia: 'confusao' },
    }),
    id,
  );
  assert.deepEqual([r.estado, r.riscoPrioridade], ['ativo', 3]);
});
