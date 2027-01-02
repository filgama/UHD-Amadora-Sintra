import { leituraTardiaRecente } from '../vitaisUi';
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
  for (const mau of [{ spo2: 150 }, { temp: 80 }, { pas: -1 }, { fc: 999 }, { fc: 10 }, { pad: 201 }, { spo2: 49 }, { temp: 29 }, { pas: 120.5 }, { lactato: 99 }, { pcr: 5000 }, { registadoEm: 'x'.repeat(51) }]) {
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
  s = registarMonitorizacaoVisita.executar(s, parse(registarMonitorizacaoVisita, { ...base, modoAviao: true, episodioId: 'ep-3', contextoOrigem: 'terreno', dados: dadosTel('P1') }), ctx).estado;
  assert.equal(s.monitorizacoes[0].sincronizado, true);
  // Registos gravados por uma versão anterior, que os deixava por sincronizar.
  s = { ...s, monitorizacoes: s.monitorizacoes.map((m) => ({ ...m, sincronizado: false })), eventosLog: s.eventosLog.map((e) => ({ ...e, sincronizado: false })) };
  const r = sincronizarEventosTerreno.executar(s, {}, ctx);
  assert.equal(r.estado.monitorizacoes[0].sincronizado, true);
  assert.ok(r.estado.eventosLog.every((e) => e.sincronizado));
  assert.equal(r.estado.eventosLog.length, s.eventosLog.length);
});

const VITAIS = { pas: 120, pad: 70, fc: 80, spo2: 97, temp: 36.8, registadoEm: 'Agora' };
const medir = (s: EstadoDominio, registadoEm: string, extra: object = {}, id = 'ep-3') =>
  registarSinaisVitais.executar(s, parse(registarSinaisVitais, { ...base, registadoEm, episodioId: id, vitais: { ...VITAIS, ...extra } }), ctx).estado;

test('uma leitura antiga que chega depois só entra no histórico', () => {
  const s = medir(construirEstadoSeed(), '2026-12-11T08:30:00Z');
  const r = medir(s, '2026-12-11T05:00:00Z', { pas: 80, spo2: 85 });
  const { leiturasTardias, ...resto } = ep(r, 'ep-3');
  assert.deepEqual(resto, ep(s, 'ep-3'));
  assert.deepEqual(leiturasTardias, [{ ...VITAIS, pas: 80, spo2: 85, medidoEm: '2026-12-11T05:00:00.000Z' }]);
  assert.match(r.eventosLog[0].resumo, /PA 80\/70/);
});

test('sinais normalizados: o risco volta ao da admissão, salvo com visita não programada pendente', () => {
  const alerta = medir(construirEstadoSeed(), '2026-12-11T08:00:00Z', { pas: 80 });
  assert.equal(ep(alerta, 'ep-3').riscoPrioridade, 1);
  assert.equal(ep(medir(alerta, REG), 'ep-3').riscoPrioridade, 3);
  const pendente = { ...alerta, episodios: alerta.episodios.map((e) => ({ ...e, visitaNaoProgramadaPendente: true })) };
  assert.equal(ep(medir(pendente, REG), 'ep-3').riscoPrioridade, 1);
});

test('sinais vitais não apagam o aviso «a caminho do hospital»', () => {
  const s = construirEstadoSeed();
  s.episodios = s.episodios.map((e) => (e.id === 'ep-3' ? { ...e, estado: 'alerta_su' as const, riscoPrioridade: 1 as const } : e));
  const r = ep(medir(s, REG), 'ep-3');
  assert.deepEqual([r.estado, r.riscoPrioridade, r.sinaisVitaisAtuais.pas], ['alerta_su', 1, 120]);
});

test('registos de ontem enviados hoje não mexem na visita de hoje', () => {
  const s = construirEstadoSeed();
  const ontem = { ...base, registadoEm: '2026-12-10T15:00:00Z', episodioId: 'ep-3' };
  const chegada = registarCheckIn.executar(s, parse(registarCheckIn, { ...ontem, modo: 'manual_override' }), ctx).estado;
  const atraso = registarAtrasoCascata.executar(chegada, parse(registarAtrasoCascata, { ...ontem, minutos: 30 }), ctx).estado;
  const r = registarCheckOut.executar(atraso, parse(registarCheckOut, { ...ontem, notaFinal: 'Nota de ontem', basePrescricaoVersao: 1 }), ctx).estado;
  const { notasEvolucao: [nota, ...antigas], ...resto } = ep(r, 'ep-3');
  const { notasEvolucao, ...original } = ep(s, 'ep-3');
  assert.deepEqual(resto, original);
  assert.deepEqual(antigas, notasEvolucao);
  assert.equal(nota.texto, 'Nota de ontem');
  assert.equal(r.eventosLog.length, s.eventosLog.length + 3);
});

test('chegada: sem GPS é manual; por GPS exige a distância; volta a permitir o alerta de segurança', () => {
  const s = construirEstadoSeed();
  s.episodios = s.episodios.map((e) => ({ ...e, loneWorkerOverdue: false }));
  const r = registarCheckIn.executar(s, parse(registarCheckIn, { ...base, episodioId: 'ep-3', modo: 'manual_override' }), ctx).estado;
  assert.equal(ep(r, 'ep-3').loneWorkerOverdue, undefined);
  assert.equal(r.eventosLog[0].resumo, 'Chegada registada manualmente (sem GPS)');
  assert.deepEqual(r.eventosLog[0].payload, { modo: 'manual_override' });
  assert.throws(() => registarCheckIn.entrada.parse({ ...base, episodioId: 'ep-3', modo: 'gps_geofence' }));
});

test('concluir a visita exige uma nota escrita', () => {
  for (const notaFinal of ['', '   ']) {
    assert.throws(() => registarCheckOut.entrada.parse({ ...base, episodioId: 'ep-3', notaFinal, basePrescricaoVersao: 1 }));
  }
});

test('relógio adiantado: a hora fica a do servidor e não esconde a leitura crítica seguinte', () => {
  const adiantado = new Date(AGORA_COMANDOS_TESTE.getTime() + 4 * 60_000).toISOString();
  const s = medir(construirEstadoSeed(), adiantado);
  assert.equal(ep(s, 'ep-3').sinaisVitaisAtuais.medidoEm, AGORA_COMANDOS_TESTE.toISOString());
  assert.equal(ep(medir(s, AGORA_COMANDOS_TESTE.toISOString(), { pas: 80 }), 'ep-3').estado, 'alerta_clinico');
});

test('uma leitura tardia avisa quem a envia e fica assinalada na ficha durante 24 h', () => {
  const s = medir(construirEstadoSeed(), '2026-12-11T08:30:00Z');
  assert.equal(leituraTardiaRecente(s.eventosLog, 'ep-3', ctx.agora), null);
  const entrada = { ...base, registadoEm: '2026-12-11T05:00:00Z', episodioId: 'ep-3', vitais: { ...VITAIS, spo2: 85 } };
  const r = registarSinaisVitais.executar(s, parse(registarSinaisVitais, entrada), ctx);
  assert.match(r.mensagem ?? '', /05:00 guardada no histórico/);
  const t = leituraTardiaRecente(r.estado.eventosLog, 'ep-3', ctx.agora);
  assert.equal(t?.vitais.spo2, 85);
  assert.equal(t?.foraDoNormal, true);
  assert.equal(leituraTardiaRecente(r.estado.eventosLog, 'ep-1', ctx.agora), null);
  assert.equal(leituraTardiaRecente(r.estado.eventosLog, 'ep-3', new Date(ctx.agora.getTime() + 25 * 3_600_000)), null);
});
