import test from 'node:test';
import assert from 'node:assert/strict';
import { ErroComando } from '../../../shared/estado';
import type { EstadoDominio } from '../../../shared/estado';
import { construirEstadoSeed } from '../estadoInicial';
import { COMANDOS } from './index';
import { AGORA_COMANDOS_TESTE, ctxTeste } from './testeUtil';
import { horaHHMM } from './tempo';
import {
  agendarVisitaNaoProgramada,
  registarAdministracao,
  registarAtrasoCascata,
  registarCheckIn,
  registarCheckOut,
  registarColheitaSangue,
  registarMonitorizacaoVisita,
  registarSinaisVitais,
  resolverPedidoNaoProgramado,
  sincronizarEventosTerreno,
} from './terreno';

const ctx = ctxTeste('enfermeiro_uhd');
const REG = '2026-12-11T08:30:00Z'; // 08:30 Lisboa (inverno)
const HORA_REG = horaHHMM(new Date(REG));
const base = { registadoEm: REG, estadoRede: '4g_rua' as const, modoAviao: false };

const parse = <I>(c: { entrada: { parse(v: unknown): I } }, v: unknown) => c.entrada.parse(v);
const ep = (s: EstadoDominio, id: string) => s.episodios.find((e) => e.id === id)!;

test('comandos de terreno registados em COMANDOS', () => {
  for (const n of ['registarCheckIn', 'registarSinaisVitais', 'registarAdministracao', 'registarColheitaSangue',
    'registarAtrasoCascata', 'registarCheckOut', 'registarMonitorizacaoVisita', 'agendarVisitaNaoProgramada',
    'resolverPedidoNaoProgramado', 'sincronizarEventosTerreno']) assert.ok(COMANDOS[n], n);
});

test('registarCheckIn: atualiza episódio com hora de registadoEm e prepende evento', () => {
  const s = construirEstadoSeed();
  const r = registarCheckIn.executar(s, parse(registarCheckIn, { ...base, episodioId: 'ep-1', modo: 'gps_geofence', distanciaMetros: 20 }), ctx);
  assert.equal(ep(r.estado, 'ep-1').checkInAt, HORA_REG);
  assert.equal(ep(r.estado, 'ep-1').checkInModo, 'gps_geofence');
  const ev = r.estado.eventosLog[0];
  assert.equal(ev.tipo, 'check_in');
  assert.equal(ev.timestamp, HORA_REG);
  assert.equal(ev.sincronizado, true);
  assert.equal(r.estado.eventosLog.length, s.eventosLog.length + 1);
});

test('um registo só fica por enviar quando é aplicado sem rede', () => {
  const s = construirEstadoSeed();
  const r = registarCheckIn.executar(s, parse(registarCheckIn, { ...base, estadoRede: 'rede_hospital_hff', episodioId: 'ep-1', modo: 'manual_override', distanciaMetros: 90 }), ctx);
  assert.equal(r.estado.eventosLog[0].sincronizado, true);
  const semRede = registarCheckIn.executar(s, parse(registarCheckIn, { ...base, episodioId: 'ep-1', modo: 'manual_override' }), { ...ctx, semRede: true });
  assert.equal(semRede.estado.eventosLog[0].sincronizado, false);
});

test('registarSinaisVitais: crítico gera alerta clínico', () => {
  const s = construirEstadoSeed();
  const vitais = { pas: 70, pad: 40, fc: 150, spo2: 80, temp: 39.5, registadoEm: 'Agora' };
  const r = registarSinaisVitais.executar(s, parse(registarSinaisVitais, { ...base, episodioId: 'ep-3', vitais }), ctx);
  assert.equal(ep(r.estado, 'ep-3').estado, 'alerta_clinico');
  assert.equal(ep(r.estado, 'ep-3').riscoPrioridade, 1);
  assert.equal(r.estado.eventosLog[0].tipo, 'sinais_vitais');
});

test('registarSinaisVitais: medidoEm é o instante da medição (não o do envio nem o do cliente)', () => {
  const s = construirEstadoSeed();
  const vitais = { pas: 120, pad: 70, fc: 80, spo2: 97, temp: 36.8, registadoEm: '00:00', medidoEm: '2000-01-01T00:00:00.000Z' };
  const r = registarSinaisVitais.executar(s, parse(registarSinaisVitais, { ...base, registadoEm: '2026-12-11T00:00:00+00:00', episodioId: 'ep-3', vitais }), ctx);
  assert.equal(ep(r.estado, 'ep-3').sinaisVitaisAtuais.medidoEm, '2026-12-11T00:00:00.000Z');
});

const SINAIS_BONS = { pas: 125, pad: 75, fc: 80, spo2: 97, temp: 36.8, registadoEm: 'x' };
const gravarSinais = (s: EstadoDominio, vitais: object, registadoEm: string) =>
  registarSinaisVitais.executar(s, parse(registarSinaisVitais, { ...base, registadoEm, episodioId: 'ep-3', vitais: { ...SINAIS_BONS, ...vitais } }), ctx).estado;

test('registarSinaisVitais: uma leitura mais antiga que chega tarde não apaga o alerta mais recente', () => {
  const critico = gravarSinais(construirEstadoSeed(), { spo2: 86 }, '2026-12-11T08:30:00Z');
  const depois = gravarSinais(critico, {}, '2026-12-11T07:30:00Z');
  const e = ep(depois, 'ep-3');
  assert.equal(e.estado, 'alerta_clinico');
  assert.equal(e.sinaisVitaisAtuais.spo2, 86);
  assert.deepEqual(e.leiturasTardias?.map((x) => x.medidoEm), ['2026-12-11T07:30:00.000Z']);
  assert.equal(depois.eventosLog.length, critico.eventosLog.length + 1);
  // Uma leitura posterior normal continua a fechar o alerta.
  assert.equal(ep(gravarSinais(critico, {}, '2026-12-11T08:45:00Z'), 'ep-3').estado, 'ativo');
});

test('registarSinaisVitais: não apaga o aviso de que o doente vai a caminho do hospital', () => {
  const s = construirEstadoSeed();
  s.episodios = s.episodios.map((e) => (e.id === 'ep-3' ? { ...e, estado: 'alerta_su' as const } : e));
  for (const vitais of [{}, { spo2: 92 }, { spo2: 80 }]) {
    const e = ep(gravarSinais(s, vitais, REG), 'ep-3');
    assert.equal(e.estado, 'alerta_su');
    assert.equal(e.reavaliacaoAte, undefined);
    assert.equal(e.sinaisVitaisAtuais.medidoEm, '2026-12-11T08:30:00.000Z');
  }
});

test('registarSinaisVitais: um valor fora dos limites habituais só grava confirmado, e dá sempre alerta', () => {
  const s = construirEstadoSeed();
  const entrada = (v: object, valoresConfirmados?: boolean) =>
    registarSinaisVitais.entrada.safeParse({ ...base, episodioId: 'ep-3', vitais: { ...SINAIS_BONS, ...v }, valoresConfirmados });
  const gravar = (v: object, confirmado?: boolean) => registarSinaisVitais.executar(s, entrada(v, confirmado).data!, ctx).estado;

  for (const v of [{ pas: 230 }, { pad: 25 }, { fc: 210 }, { fc: 25 }, { temp: 42.5 }, { temp: 29 }]) {
    assert.throws(() => gravar(v), (e) => e instanceof ErroComando && /Confirme a medição/.test(e.message), JSON.stringify(v));
    const r = gravar(v, true);
    assert.equal(ep(r, 'ep-3').estado, 'alerta_clinico', JSON.stringify(v));
    assert.match(r.eventosLog[0].resumo, /confirmado por quem mediu/);
  }
  for (const v of [{ pas: 220 }, { pad: 30 }, { fc: 200 }, { spo2: 48 }, { temp: 42 }]) {
    assert.doesNotMatch(gravar(v).eventosLog[0].resumo, /confirmado/);
  }
  // Impossíveis de medir: nem confirmados.
  for (const v of [{ spo2: 0 }, { spo2: 101 }, { fc: 19 }, { fc: 301 }, { fc: 80.5 }, { temp: 24 }, { pas: 1200 }, { pad: 9 }]) {
    assert.ok(!entrada(v, true).success, JSON.stringify(v));
  }
});

test('comandos de terreno recusam um episódio com alta concluída', () => {
  const s = construirEstadoSeed();
  s.episodios = s.episodios.map((e) => (e.id === 'ep-3' ? { ...e, estado: 'alta_concluida' as const } : e));
  const vitais = { pas: 120, pad: 70, fc: 80, spo2: 97, temp: 36.8, registadoEm: 'Agora' };
  assert.throws(
    () => registarSinaisVitais.executar(s, parse(registarSinaisVitais, { ...base, episodioId: 'ep-3', vitais }), ctx),
    (e) => e instanceof ErroComando && e.codigo === 'conflito' && e.message === 'Este episódio já teve alta.',
  );
  assert.throws(
    () => registarCheckIn.executar(s, parse(registarCheckIn, { ...base, episodioId: 'ep-3', modo: 'gps_geofence', distanciaMetros: 5 }), ctx),
    (e) => e instanceof ErroComando && e.codigo === 'conflito',
  );
});

test('registarAdministracao: evento com basePrescricaoVersao do cliente, prescrição inalterada', () => {
  const s = construirEstadoSeed();
  s.episodios = s.episodios.map((e) => (e.id === 'ep-1' ? { ...e, prescricao: { ...e.prescricao, versao: 3 } } : e));
  const r = registarAdministracao.executar(s, parse(registarAdministracao, { ...base, episodioId: 'ep-1', nota: 'Dose 1', basePrescricaoVersao: 3 }), ctx);
  assert.equal(r.estado.eventosLog[0].basePrescricaoVersao, 3);
  assert.deepEqual(ep(r.estado, 'ep-1').prescricao, ep(s, 'ep-1').prescricao);
  assert.throws(
    () => registarAdministracao.executar(s, parse(registarAdministracao, { ...base, episodioId: 'ep-1', nota: 'x', basePrescricaoVersao: 9 }), ctx),
    (e) => e instanceof ErroComando && e.codigo === 'invalido',
  );
});

test('registarColheitaSangue: prepende amostra e evento', () => {
  const s = construirEstadoSeed();
  const r = registarColheitaSangue.executar(s, parse(registarColheitaSangue, { ...base, episodioId: 'ep-1', tipoAnalise: 'Hemograma', refrigerada: true }), ctx);
  assert.equal(r.estado.amostras[0].tipoAnalise, 'Hemograma');
  assert.equal(r.estado.amostras[0].limiteEstabilidadeMin, 180);
  assert.equal(r.estado.amostras[0].colhidaEmMs, new Date(REG).getTime());
  assert.equal(r.estado.eventosLog[0].tipo, 'colheita_sangue');
});

test('registarAtrasoCascata soma minutos', () => {
  const s = construirEstadoSeed();
  const r = registarAtrasoCascata.executar(s, parse(registarAtrasoCascata, { ...base, episodioId: 'ep-1', minutos: 30 }), ctx);
  assert.equal(ep(r.estado, 'ep-1').atrasoAcumuladoMin, ep(s, 'ep-1').atrasoAcumuladoMin + 30);
});

test('registarCheckOut: conclui visita e recolhe equipamento', () => {
  const s = construirEstadoSeed();
  const r = registarCheckOut.executar(s, parse(registarCheckOut, { ...base, episodioId: 'ep-2', notaFinal: 'Tudo bem', basePrescricaoVersao: 1, acaoEquipamento: 'recolhido_viatura' }), ctx);
  assert.equal(ep(r.estado, 'ep-2').visitaConcluidaHoje, true);
  assert.equal(ep(r.estado, 'ep-2').checkOutAt, HORA_REG);
  assert.deepEqual(ep(r.estado, 'ep-2').notasEvolucao[0], {
    texto: 'Tudo bem',
    autorId: ctx.perfil.id,
    autorNome: ctx.perfil.nome,
    perfil: 'enfermeiro',
    criadaEm: new Date(REG).toISOString(), // hora do clique, mesmo com envio posterior
  });
  assert.equal(r.estado.equipamentos.find((e) => e.id === 'eqp-1')!.estado, 'recolhido');
  assert.equal(r.estado.equipamentos.find((e) => e.id === 'eqp-3')!.estado, 'em_domicilio');
});

test('episódio inexistente → nao_encontrado; registadoEm futuro/ inválido → invalido', () => {
  const s = construirEstadoSeed();
  assert.throws(() => registarCheckIn.executar(s, parse(registarCheckIn, { ...base, episodioId: 'zzz', modo: 'gps_geofence', distanciaMetros: 1 }), ctx),
    (e) => e instanceof ErroComando && e.codigo === 'nao_encontrado');
  const futuro = new Date(AGORA_COMANDOS_TESTE.getTime() + 10 * 60_000).toISOString();
  assert.throws(() => registarAtrasoCascata.executar(s, parse(registarAtrasoCascata, { ...base, registadoEm: futuro, episodioId: 'ep-1', minutos: 15 }), ctx),
    (e) => e instanceof ErroComando && e.codigo === 'invalido');
  assert.throws(() => registarAtrasoCascata.entrada.parse({ ...base, registadoEm: 'ontem', episodioId: 'ep-1', minutos: 15 }));
});

test('permissões: só perfis clínicos', () => {
  for (const c of [registarCheckIn, registarAdministracao, sincronizarEventosTerreno, agendarVisitaNaoProgramada]) {
    assert.equal(c.permitido(ctxTeste('informatica_it').perfil, ctxTeste('informatica_it')), false, c.nome);
    assert.equal(c.permitido(ctx.perfil, ctx), true, c.nome);
  }
});

const m = { nome: '', numeroMecanografico: '' };
const equipaComEnfermeiro = { medico_1: m, medico_2: m, enf_1: { nome: 'Enf. Teste', numeroMecanografico: '1' }, enf_2: m, ts_social: m, nutricionista: m, outro: m };
const dadosPresencial = {
  presencial: {
    modalidade: 'nao_programada' as const,
    chegadaData: '2026-12-11',
    chegadaHora: '08:00',
    saidaData: '2026-12-11',
    saidaHora: '08:20',
    duracaoDeslocacao: 'ate_30_min' as const,
    tipoEquipa: 'singular' as const,
    equipa: equipaComEnfermeiro,
  } as never,
  observacoes: '',
};
const dadosTel = (nivel: 'P1' | 'P2' | 'P4') => ({
  telefonica: {
    origem: 'iniciativa_utente_familia' as const,
    dataAvaliacao: '2026-12-11',
    horaAvaliacao: '09:00',
    nivelPrevencao: nivel,
    tipoEquipa: 'singular' as const,
    equipa: equipaComEnfermeiro,
  },
  observacoes: 'Doente com dor',
});

test('registarMonitorizacaoVisita: P2 cria pedido não programado', () => {
  const s = construirEstadoSeed();
  const entrada = parse(registarMonitorizacaoVisita, { ...base, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: dadosTel('P2') });
  const r = registarMonitorizacaoVisita.executar(s, entrada, ctx);
  assert.equal(r.estado.monitorizacoes.length, s.monitorizacoes.length + 1);
  assert.equal(r.estado.pedidosNaoProgramados.length, 1);
  assert.equal(r.estado.pedidosNaoProgramados[0].nivelPrevencao, 'P2');
  assert.equal(r.estado.pedidosNaoProgramados[0].monitorizacaoId, r.estado.monitorizacoes[0].id);
  assert.equal(ep(r.estado, 'ep-3').visitaNaoProgramadaPendente, true);
  assert.equal(ep(r.estado, 'ep-3').ultimoNivelPrevencao, 'P2');
  assert.equal(r.estado.monitorizacoes[0].autorNome, ctx.perfil.nome);
  assert.equal(r.estado.eventosLog[0].tipo, 'monitorizacao_visita');
  assert.match(r.mensagem!, /Alerta P2/);
});

test('registarMonitorizacaoVisita: P1 não cria pedido; dados inválidos rejeitados', () => {
  const s = construirEstadoSeed();
  const r = registarMonitorizacaoVisita.executar(s, parse(registarMonitorizacaoVisita, { ...base, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: dadosTel('P1') }), ctx);
  assert.equal(r.estado.pedidosNaoProgramados.length, 0);
  assert.throws(() => registarMonitorizacaoVisita.entrada.parse({ ...base, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: { observacoes: 'x', extra: 1 } }));
  assert.throws(() => registarMonitorizacaoVisita.entrada.parse({ ...base, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: { observacoes: 'x'.repeat(1501) } }));
  assert.throws(() => registarMonitorizacaoVisita.executar(s, parse(registarMonitorizacaoVisita, { ...base, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: { observacoes: '' } }), ctx),
    (e) => e instanceof ErroComando && e.codigo === 'invalido');
});

test('agendar e resolver pedido não programado', () => {
  const s0 = construirEstadoSeed();
  const s = registarMonitorizacaoVisita.executar(s0, parse(registarMonitorizacaoVisita, { ...base, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: dadosTel('P4') }), ctx).estado;
  const pedido = s.pedidosNaoProgramados[0];
  const ag = agendarVisitaNaoProgramada.executar(s, { pedidoId: pedido.id }, ctx);
  assert.equal(ag.estado.pedidosNaoProgramados[0].estado, 'agendada_rota');
  assert.equal(ep(ag.estado, 'ep-3').equipaId, pedido.equipaSugeridaId);
  const nota = ep(ag.estado, 'ep-3').notasEvolucao[0];
  assert.match(nota.texto, /^Visita não programada/);
  assert.equal(nota.autorNome, ctx.perfil.nome);
  assert.equal(nota.criadaEm, ctx.agora.toISOString());
  const rs = resolverPedidoNaoProgramado.executar(ag.estado, { pedidoId: pedido.id }, ctx);
  assert.equal(rs.estado.pedidosNaoProgramados[0].estado, 'resolvida');
  assert.equal(ep(rs.estado, 'ep-3').visitaNaoProgramadaPendente, false);
  assert.throws(() => resolverPedidoNaoProgramado.executar(s, { pedidoId: 'x' }, ctx), (e) => e instanceof ErroComando && e.codigo === 'nao_encontrado');
});

test('resolver pedido de episódio já com alta: fecha o pedido sem reabrir o episódio', () => {
  const s0 = construirEstadoSeed();
  const s1 = registarMonitorizacaoVisita.executar(s0, parse(registarMonitorizacaoVisita, { ...base, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: dadosTel('P4') }), ctx).estado;
  const s = { ...s1, episodios: s1.episodios.map((e) => (e.id === 'ep-3' ? { ...e, estado: 'alta_concluida' as const } : e)) };
  const pedido = s.pedidosNaoProgramados[0];
  assert.throws(() => agendarVisitaNaoProgramada.executar(s, { pedidoId: pedido.id }, ctx), (e) => e instanceof ErroComando && e.codigo === 'conflito');
  const rs = resolverPedidoNaoProgramado.executar(s, { pedidoId: pedido.id }, ctx);
  assert.equal(rs.estado.pedidosNaoProgramados[0].estado, 'resolvida');
  assert.equal(ep(rs.estado, 'ep-3').estado, 'alta_concluida');
});

const eventoPendenteAntigo = (s: EstadoDominio, id = 'ev-old-1') => ({
  id, episodioId: 'ep-1', equipaId: 'eq-a', tipo: 'administracao_terapeutica' as const, timestamp: '08:00',
  criadoOffline: true, sincronizado: false, basePrescricaoVersao: 1, payload: {}, resumo: 'Dose',
});
const comPrescricao2 = (s: EstadoDominio): EstadoDominio => ({
  ...s,
  episodios: s.episodios.map((e) => (e.id === 'ep-1' ? { ...e, prescricao: { ...e.prescricao, versao: 2 } } : e)),
});

test('sincronizarEventosTerreno: base antiga gera conflito sem alterar prescrição; segunda sync não duplica', () => {
  let s = comPrescricao2(construirEstadoSeed());
  s = { ...s, eventosLog: [eventoPendenteAntigo(s), ...s.eventosLog] };
  const prescAntes = ep(s, 'ep-1').prescricao;
  const r1 = sincronizarEventosTerreno.executar(s, {}, ctx);
  assert.equal(r1.estado.conflitos.length, 1);
  assert.equal(r1.estado.conflitos[0].detetadoEm, ctx.agora.toISOString());
  assert.deepEqual(ep(r1.estado, 'ep-1').prescricao, prescAntes);
  assert.equal(r1.estado.eventosLog.every((e) => e.sincronizado), true);
  const r2 = sincronizarEventosTerreno.executar(r1.estado, {}, ctx);
  assert.equal(r2.estado.conflitos.length, 1);
  assert.equal(r2.dados!.totalEnviados, 0);
});

test('sincronizarEventosTerreno: conflito já existente para o evento não é duplicado', () => {
  let s = comPrescricao2(construirEstadoSeed());
  const ev = eventoPendenteAntigo(s);
  s = { ...s, eventosLog: [ev, ...s.eventosLog] };
  const existente = {
    id: `conf-${ev.id}`, episodioId: 'ep-1', nomeDoente: 'x', eventoLocal: { ...ev, sincronizado: true },
    prescricaoServidor: ep(s, 'ep-1').prescricao, detetadoEm: '2026-12-10T10:00:00.000Z', resolvido: false,
  };
  s = { ...s, conflitos: [existente] };
  const r = sincronizarEventosTerreno.executar(s, {}, ctx);
  assert.equal(r.estado.conflitos.length, 1);
  assert.equal(r.estado.conflitos[0].detetadoEm, '2026-12-10T10:00:00.000Z');
  assert.equal(r.dados!.totalConflitos, 0);
  assert.equal(r.estado.eventosLog[0].sincronizado, true);
});

test('sincronizarEventosTerreno: origem automatica usa o prefixo da rede HFF', () => {
  let s = construirEstadoSeed();
  s = { ...s, eventosLog: [eventoPendenteAntigo(s), ...s.eventosLog] };
  const r = sincronizarEventosTerreno.executar(s, parse(sincronizarEventosTerreno, { origem: 'automatica' }), ctx);
  assert.match(r.mensagem!, /^Rede interna HFF detetada — sincronização automática concluída/);
  const m = sincronizarEventosTerreno.executar(s, parse(sincronizarEventosTerreno, {}), ctx);
  assert.match(m.mensagem!, /^Sincronização manual concluída/);
});

test('administração com base antiga: conflito imediato mesmo com estadoRede rede_hospital_hff', () => {
  const s = comPrescricao2(construirEstadoSeed());
  const r = registarAdministracao.executar(s, parse(registarAdministracao, { ...base, estadoRede: 'rede_hospital_hff', episodioId: 'ep-1', nota: 'Dose', basePrescricaoVersao: 1 }), ctx);
  assert.equal(r.estado.conflitos.length, 1);
  const ev = r.estado.eventosLog[0];
  assert.equal(r.estado.conflitos[0].id, `conf-${ev.id}`);
  assert.equal(r.estado.conflitos[0].detetadoEm, ctx.agora.toISOString());
  assert.equal(r.estado.conflitos[0].resolvido, false);
  assert.equal(ev.sincronizado, true);
  assert.deepEqual(ep(r.estado, 'ep-1').prescricao, ep(s, 'ep-1').prescricao);
});

test('administração/check-out com base atual: sem conflito, sincronizado', () => {
  const s = comPrescricao2(construirEstadoSeed());
  const a = registarAdministracao.executar(s, parse(registarAdministracao, { ...base, modoAviao: true, estadoRede: 'offline', episodioId: 'ep-1', nota: 'Dose', basePrescricaoVersao: 2 }), ctx);
  assert.equal(a.estado.conflitos.length, 0);
  assert.equal(a.estado.eventosLog[0].sincronizado, true);
  assert.equal(a.estado.eventosLog[0].criadoOffline, true);
  const c = registarCheckOut.executar(s, parse(registarCheckOut, { ...base, episodioId: 'ep-1', notaFinal: 'ok', basePrescricaoVersao: 1 }), ctx);
  assert.equal(c.estado.conflitos.length, 1);
  assert.equal(c.estado.eventosLog[0].sincronizado, true);
  assert.equal(ep(c.estado, 'ep-1').visitaConcluidaHoje, true);
});

test('basePrescricaoVersao obrigatória; estadoRede e modoAviao obrigatórios', () => {
  assert.throws(() => registarAdministracao.entrada.parse({ ...base, episodioId: 'ep-1', nota: 'x' }));
  assert.throws(() => registarCheckOut.entrada.parse({ ...base, episodioId: 'ep-1', notaFinal: 'x' }));
  assert.throws(() => registarAtrasoCascata.entrada.parse({ registadoEm: REG, episodioId: 'ep-1', minutos: 15 }));
});

test('sinais vitais fora dos limites fisiológicos rejeitados', () => {
  const v = { pas: 120, pad: 80, fc: 70, spo2: 97, temp: 36.5, registadoEm: 'Agora' };
  assert.ok(registarSinaisVitais.entrada.parse({ ...base, episodioId: 'ep-1', vitais: v }));
  for (const mau of [{ spo2: 150 }, { temp: 80 }, { pas: -1 }, { fc: 999 }, { lactato: 99 }, { pcr: 5000 }, { registadoEm: 'x'.repeat(51) }]) {
    assert.throws(() => registarSinaisVitais.entrada.parse({ ...base, episodioId: 'ep-1', vitais: { ...v, ...mau } }), JSON.stringify(mau));
  }
});

test('registadoEm demasiado antigo (> 72 h) rejeitado', () => {
  const s = construirEstadoSeed();
  const antigo = new Date(AGORA_COMANDOS_TESTE.getTime() - 73 * 3600_000).toISOString();
  assert.throws(() => registarAtrasoCascata.executar(s, parse(registarAtrasoCascata, { ...base, registadoEm: antigo, episodioId: 'ep-1', minutos: 15 }), ctx),
    (e) => e instanceof ErroComando && e.codigo === 'invalido');
  const ok = new Date(AGORA_COMANDOS_TESTE.getTime() - 71 * 3600_000).toISOString();
  assert.ok(registarAtrasoCascata.executar(s, parse(registarAtrasoCascata, { ...base, registadoEm: ok, episodioId: 'ep-1', minutos: 15 }), ctx));
});

test('ids longos rejeitados e não ecoados em mensagens', () => {
  assert.throws(() => registarCheckIn.entrada.parse({ ...base, episodioId: 'x'.repeat(101), modo: 'gps_geofence', distanciaMetros: 1 }));
  assert.throws(() => resolverPedidoNaoProgramado.entrada.parse({ pedidoId: 'x'.repeat(101) }));
});

test('sincronizar só passa eventos não sincronizados e marca monitorizações', () => {
  let s = construirEstadoSeed();
  s = registarMonitorizacaoVisita.executar(s, parse(registarMonitorizacaoVisita, { ...base, modoAviao: true, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: dadosTel('P1') }), { ...ctx, semRede: true }).estado;
  assert.equal(s.monitorizacoes[0].sincronizado, false);
  const r = sincronizarEventosTerreno.executar(s, {}, ctx);
  assert.equal(r.estado.monitorizacoes[0].sincronizado, true);
  assert.equal(r.estado.eventosLog.length, s.eventosLog.length);
});

// ------------------------------------------------------- registos de outro dia

const ONTEM = '2026-12-10T14:00:00Z';
const HOJE_CAMPOS = ['visitaConcluidaHoje', 'checkInAt', 'checkInModo', 'checkOutAt', 'atrasoAcumuladoMin', 'loneWorkerOverdue'] as const;
const camposDeHoje = (s: EstadoDominio) => HOJE_CAMPOS.map((c) => ep(s, 'ep-1')[c]);

const visitaEm = (registadoEm: string, ctxUsado = ctx) => {
  const s = construirEstadoSeed();
  const comum = { ...base, registadoEm, episodioId: 'ep-1' };
  const vp = ep(s, 'ep-1').prescricao.versao;
  return {
    s,
    chegada: registarCheckIn.executar(s, parse(registarCheckIn, { ...comum, modo: 'manual_override', distanciaMetros: 90 }), ctxUsado),
    atraso: registarAtrasoCascata.executar(s, parse(registarAtrasoCascata, { ...comum, minutos: 30 }), ctxUsado),
    saida: registarCheckOut.executar(s, parse(registarCheckOut, { ...comum, basePrescricaoVersao: vp, notaFinal: 'Nota de ontem' }), ctxUsado),
  };
};

test('chegada, atraso e saída de ontem não mexem nos campos de hoje, e dizem em que dia ficaram', () => {
  const { s, chegada, atraso, saida } = visitaEm(ONTEM);
  for (const r of [chegada, atraso, saida]) {
    assert.deepEqual(camposDeHoje(r.estado), camposDeHoje(s));
    assert.match(r.mensagem ?? '', /dia 10\/12/);
    assert.equal(r.estado.eventosLog.length, s.eventosLog.length + 1);
  }
  const hora = horaHHMM(new Date(ONTEM));
  assert.deepEqual(ep(chegada.estado, 'ep-1').visitasTardias, [{ data: '2026-12-10', checkInAt: hora, checkInModo: 'manual_override' }]);
  assert.deepEqual(ep(atraso.estado, 'ep-1').visitasTardias, [{ data: '2026-12-10', atrasoMin: 30 }]);
  assert.deepEqual(ep(saida.estado, 'ep-1').visitasTardias, [{ data: '2026-12-10', concluida: true, checkOutAt: hora }]);
  assert.equal(ep(saida.estado, 'ep-1').notasEvolucao[0].texto, 'Nota de ontem');
});

test('no mesmo dia continuam a contar para hoje, sem mensagem nem registo tardio', () => {
  const { s, chegada, atraso, saida } = visitaEm(REG);
  assert.equal(ep(chegada.estado, 'ep-1').checkInAt, HORA_REG);
  assert.equal(ep(atraso.estado, 'ep-1').atrasoAcumuladoMin, ep(s, 'ep-1').atrasoAcumuladoMin + 30);
  assert.equal(ep(saida.estado, 'ep-1').visitaConcluidaHoje, true);
  for (const r of [chegada, atraso, saida]) {
    assert.equal(r.mensagem, undefined);
    assert.equal(ep(r.estado, 'ep-1').visitasTardias, undefined);
  }
});

test('o dia é o de Lisboa, não o do relógio em UTC (hora de verão)', () => {
  // 23:30 UTC de 10/07 já é dia 11 em Lisboa, o mesmo dia de `agora`.
  const { chegada } = visitaEm('2026-07-10T23:30:00Z', ctxTeste('enfermeiro_uhd', { agora: new Date('2026-07-11T08:00:00Z') }));
  assert.equal(ep(chegada.estado, 'ep-1').visitasTardias, undefined);
  assert.equal(ep(chegada.estado, 'ep-1').checkInAt, '00:30');
});

test('monitorização de uma visita não programada de ontem não fecha o pedido aberto', () => {
  const s = construirEstadoSeed();
  s.episodios = s.episodios.map((e) => (e.id === 'ep-1' ? { ...e, visitaNaoProgramadaPendente: true } : e));
  s.pedidosNaoProgramados = [{ id: 'ped-x', episodioId: 'ep-1', estado: 'pendente' } as EstadoDominio['pedidosNaoProgramados'][number]];
  const registar = (registadoEm: string) =>
    registarMonitorizacaoVisita.executar(
      s,
      {
        ...base,
        registadoEm,
        episodioId: 'ep-1',
        contextoOrigem: 'terreno',
        dados: dadosPresencial,
      },
      ctx,
    );
  const ontem = registar(ONTEM);
  assert.equal(ontem.estado.pedidosNaoProgramados[0].estado, 'pendente');
  assert.equal(ep(ontem.estado, 'ep-1').visitaNaoProgramadaPendente, true);
  assert.match(ontem.mensagem ?? '', /10\/12.*continua aberto/);
  assert.match(ontem.estado.monitorizacoes[0].registadoEm, /^10\/12 /);
  const hoje = registar(REG);
  assert.equal(hoje.estado.pedidosNaoProgramados[0].estado, 'resolvida');
  assert.equal(ep(hoje.estado, 'ep-1').visitaNaoProgramadaPendente, false);
});

test('registarCheckIn: por GPS exige a distância medida; à mão não', () => {
  assert.throws(() => registarCheckIn.entrada.parse({ ...base, episodioId: 'ep-1', modo: 'gps_geofence' }));
  assert.ok(registarCheckIn.entrada.parse({ ...base, episodioId: 'ep-1', modo: 'manual_override' }));
});

test('registarMonitorizacaoVisita: o servidor recusa dados incompletos', () => {
  const s = construirEstadoSeed();
  const entrada = { ...base, episodioId: 'ep-1', contextoOrigem: 'terreno' as const, dados: { presencial: { ...(dadosPresencial.presencial as object), saidaHora: '' } as never, observacoes: '' } };
  assert.throws(() => registarMonitorizacaoVisita.executar(s, entrada, ctx), (e) => e instanceof ErroComando && /saída/.test(e.message));
});

test('visita não programada depois de uma visita feita: a primeira não se perde', () => {
  const s0 = construirEstadoSeed();
  s0.episodios = s0.episodios.map((e) => (e.id === 'ep-3' ? { ...e, visitaConcluidaHoje: true, checkInAt: '08:00', checkOutAt: '08:20' } : e));
  // A equipa sugerida deixa de estar disponível antes de agendar.
  const s = registarMonitorizacaoVisita.executar(s0, parse(registarMonitorizacaoVisita, { ...base, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: dadosTel('P4') }), ctx).estado;
  const pedido = s.pedidosNaoProgramados[0];
  s.equipas = s.equipas.map((q) => ({ ...q, ativa: q.id !== pedido.equipaSugeridaId }));
  const e = ep(agendarVisitaNaoProgramada.executar(s, { pedidoId: pedido.id }, ctx).estado, 'ep-3');
  assert.equal(e.numeroVisitaHoje, 2);
  assert.equal(e.visitaConcluidaHoje, false);
  assert.equal(e.checkInAt, undefined);
  assert.notEqual(e.equipaId, pedido.equipaSugeridaId);
});

test('prioridade desce quando os sinais voltam ao normal e quando o pedido se resolve', () => {
  const critico = gravarSinais(construirEstadoSeed(), { spo2: 86 }, REG);
  assert.equal(ep(critico, 'ep-3').riscoPrioridade, 1);
  assert.notEqual(ep(gravarSinais(critico, {}, '2026-12-11T08:45:00Z'), 'ep-3').riscoPrioridade, 1);
  const s = registarMonitorizacaoVisita.executar(construirEstadoSeed(), parse(registarMonitorizacaoVisita, { ...base, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: dadosTel('P4') }), ctx).estado;
  const antes = ep(s, 'ep-3').riscoPrioridade;
  const depois = ep(resolverPedidoNaoProgramado.executar(s, { pedidoId: s.pedidosNaoProgramados[0].id }, ctx).estado, 'ep-3').riscoPrioridade;
  assert.ok(depois > antes, `${antes} -> ${depois}`);
});
