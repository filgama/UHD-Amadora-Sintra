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
  assert.equal(ev.sincronizado, false);
  assert.equal(r.estado.eventosLog.length, s.eventosLog.length + 1);
});

test('evento sincronizado imediato só na rede HFF com sync automática', () => {
  const s = construirEstadoSeed();
  const r = registarCheckIn.executar(s, parse(registarCheckIn, { ...base, estadoRede: 'rede_hospital_hff', episodioId: 'ep-1', modo: 'manual_override', distanciaMetros: 90 }), ctx);
  assert.equal(r.estado.eventosLog[0].sincronizado, true);
});

test('registarSinaisVitais: crítico gera alerta clínico', () => {
  const s = construirEstadoSeed();
  const vitais = { pas: 70, pad: 40, fc: 150, spo2: 80, temp: 39.5, registadoEm: 'Agora' };
  const r = registarSinaisVitais.executar(s, parse(registarSinaisVitais, { ...base, episodioId: 'ep-3', vitais }), ctx);
  assert.equal(ep(r.estado, 'ep-3').estado, 'alerta_clinico');
  assert.equal(ep(r.estado, 'ep-3').riscoPrioridade, 1);
  assert.equal(r.estado.eventosLog[0].tipo, 'sinais_vitais');
});

test('registarAdministracao: evento com basePrescricaoVersao do cliente, prescrição inalterada', () => {
  const s = construirEstadoSeed();
  s.episodios = s.episodios.map((e) => (e.id === 'ep-1' ? { ...e, prescricao: { ...e.prescricao, versao: 3 } } : e));
  const r = registarAdministracao.executar(s, parse(registarAdministracao, { ...base, episodioId: 'ep-1', nota: 'Dose 1', basePrescricaoVersao: 2 }), ctx);
  assert.equal(r.estado.eventosLog[0].basePrescricaoVersao, 2);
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
  const r = registarCheckOut.executar(s, parse(registarCheckOut, { ...base, episodioId: 'ep-2', notaFinal: 'Tudo bem', acaoEquipamento: 'recolhido_viatura' }), ctx);
  assert.equal(ep(r.estado, 'ep-2').visitaConcluidaHoje, true);
  assert.equal(ep(r.estado, 'ep-2').checkOutAt, HORA_REG);
  assert.equal(ep(r.estado, 'ep-2').notasEvolucao[0], `${HORA_REG} · Tudo bem`);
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
const equipaVazia = { medico_1: m, medico_2: m, enf_1: m, enf_2: m, ts_social: m, nutricionista: m, outro: m };
const dadosTel = (nivel: 'P1' | 'P2' | 'P4') => ({
  telefonica: {
    origem: 'iniciativa_utente_familia' as const,
    dataAvaliacao: '2026-12-11',
    horaAvaliacao: '09:00',
    nivelPrevencao: nivel,
    tipoEquipa: '' as const,
    equipa: equipaVazia,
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
  assert.match(ep(ag.estado, 'ep-3').notasEvolucao[0], new RegExp(`^${horaHHMM(ctx.agora)} · Visita não programada`));
  const rs = resolverPedidoNaoProgramado.executar(ag.estado, { pedidoId: pedido.id }, ctx);
  assert.equal(rs.estado.pedidosNaoProgramados[0].estado, 'resolvida');
  assert.equal(ep(rs.estado, 'ep-3').visitaNaoProgramadaPendente, false);
  assert.throws(() => resolverPedidoNaoProgramado.executar(s, { pedidoId: 'x' }, ctx), (e) => e instanceof ErroComando && e.codigo === 'nao_encontrado');
});

test('sincronizarEventosTerreno: base antiga gera conflito sem alterar prescrição; segunda sync não duplica', () => {
  let s = construirEstadoSeed();
  s.episodios = s.episodios.map((e) => (e.id === 'ep-1' ? { ...e, prescricao: { ...e.prescricao, versao: 2 } } : e));
  s = registarAdministracao.executar(s, parse(registarAdministracao, { ...base, modoAviao: true, estadoRede: 'offline', episodioId: 'ep-1', nota: 'Dose', basePrescricaoVersao: 1 }), ctx).estado;
  s = registarAtrasoCascata.executar(s, parse(registarAtrasoCascata, { ...base, episodioId: 'ep-1', minutos: 15 }), ctx).estado;
  const prescAntes = ep(s, 'ep-1').prescricao;
  const r1 = sincronizarEventosTerreno.executar(s, {}, ctx);
  assert.equal(r1.estado.conflitos.length, 1);
  assert.equal(r1.estado.conflitos[0].detetadoEm, ctx.agora.toISOString());
  assert.equal(r1.estado.conflitos[0].resolvido, false);
  assert.deepEqual(ep(r1.estado, 'ep-1').prescricao, prescAntes);
  assert.equal(r1.estado.eventosLog.every((e) => e.sincronizado), true);
  assert.equal(r1.dados!.totalEnviados, 2);
  assert.equal(r1.dados!.totalConflitos, 1);
  const r2 = sincronizarEventosTerreno.executar(r1.estado, {}, ctx);
  assert.equal(r2.estado.conflitos.length, 1);
  assert.equal(r2.dados!.totalEnviados, 0);
});

test('sincronizar só passa eventos não sincronizados e marca monitorizações', () => {
  let s = construirEstadoSeed();
  s = registarMonitorizacaoVisita.executar(s, parse(registarMonitorizacaoVisita, { ...base, modoAviao: true, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: dadosTel('P1') }), ctx).estado;
  assert.equal(s.monitorizacoes[0].sincronizado, false);
  const r = sincronizarEventosTerreno.executar(s, {}, ctx);
  assert.equal(r.estado.monitorizacoes[0].sincronizado, true);
  assert.equal(r.estado.eventosLog.length, s.eventosLog.length);
});
