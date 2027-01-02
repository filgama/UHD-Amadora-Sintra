import test from 'node:test';
import assert from 'node:assert/strict';
import { ErroComando } from '../../../shared/estado';
import type { EstadoDominio } from '../../../shared/estado';
import { CONFIG_INTEGRACAO_IT_BASE, validarConfiguracaoIT } from '../../engine/policyPermissions';
import type { ConflitoSync, EventoClinicoLog, PoliticaElegibilidade } from '../../types/uhd';
import { construirEstadoSeed } from '../estadoInicial';
import { COMANDOS } from './index';
import { dataHoraLisboa } from './tempo';
import { AGORA_COMANDOS_TESTE, ctxTeste } from './testeUtil';
import { horaHHMM } from './tempo';
import {
  alterarPrescricaoServidor,
  guardarConfiguracaoIT,
  publicarPolitica,
  reporDadosPiloto,
  resolverConflito,
  MAX_DESCRICAO_PRESCRICAO_CHARS,
} from './gestao';

const clinico = ctxTeste('medico_uhd');
const dir = ctxTeste('direcao_clinica');
const it = ctxTeste('informatica_it');
const HORA = horaHHMM(AGORA_COMANDOS_TESTE);
const parse = <I>(c: { entrada: { parse(v: unknown): I } }, v: unknown) => c.entrada.parse(v);
const codigo = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof ErroComando, String(e));
    return e.codigo;
  }
  return 'sem_erro';
};
const msgErro = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as Error).message;
  }
  return '';
};
const politicaBase = (s: EstadoDominio): PoliticaElegibilidade => ({ ...s.politicaElegibilidade, nome: 'Política revista' });
const conflito = (s: EstadoDominio, id = 'conf-1'): ConflitoSync => {
  const ep = s.episodios[0];
  return {
    id,
    episodioId: ep.id,
    nomeDoente: ep.nome,
    eventoLocal: { id: 'ev-1', episodioId: ep.id, equipaId: ep.equipaId, tipo: 'administracao_terapeutica', timestamp: '09:00', criadoOffline: true } as unknown as EventoClinicoLog,
    prescricaoServidor: ep.prescricao,
    detetadoEm: '09:05',
    resolvido: false,
  };
};

test('COMANDOS contém todos os handlers que alteram estado persistido do App', () => {
  const esperados = [
    // triagem
    'gerarHL7', 'simularRegressoSU', 'atualizarCandidato', 'submeterAvaliacaoUHD',
    'confirmarPinCandidato', 'agendarVisitaNaoProgramada', 'resolverPedidoNaoProgramado',
    // terreno
    'registarCheckIn', 'registarSinaisVitais', 'registarAdministracao', 'registarColheitaSangue',
    'registarAtrasoCascata', 'registarCheckOut', 'registarMonitorizacaoVisita', 'sincronizarEventosTerreno',
    // alta
    'registarAlta', 'anularAlta',
    // rotas
    'toggleEquipaAtiva', 'otimizarRotas', 'reordenarParagem', 'transferirDoenteEquipa', 'resolverLoneWorker',
    'toggleItemMala', 'entregarAmostraLab', 'avancarEstadoEquipamento',
    // gestão
    'publicarPolitica', 'guardarConfiguracaoIT', 'alterarPrescricaoServidor', 'resolverConflito', 'reporDadosPiloto',
  ];
  for (const n of esperados) assert.ok(COMANDOS[n], `falta ${n}`);
  for (const [k, c] of Object.entries(COMANDOS)) assert.equal(c.nome, k);
});

test('publicarPolitica: nova versão + auditoria à cabeça (append-only), hora de Lisboa', () => {
  const s = construirEstadoSeed();
  const antes: EstadoDominio = { ...s, auditoriaPolitica: [{ id: 'aud-velha', versao: 'X-1', autorNome: 'A', autorCargo: 'B', timestamp: 't', resumoAlteracao: 'r' }] };
  const r = publicarPolitica.executar(antes, parse(publicarPolitica, { rascunho: politicaBase(s), resumoAlteracao: '  Ajuste do limiar  ', policyIdBase: s.politicaElegibilidade.policyId }), dir);
  assert.equal(r.estado.politicaElegibilidade.policyId, 'HFF-UHD-2026.2');
  assert.equal(r.estado.politicaElegibilidade.nome, 'Política revista');
  assert.equal(r.estado.politicaElegibilidade.atualizadoPor, `${dir.perfil.nome} (Direção Clínica UHD)`);
  assert.match(r.estado.politicaElegibilidade.atualizadoEm, /11\/12.*09:00/);
  assert.equal(r.estado.auditoriaPolitica.length, 2);
  const nova = r.estado.auditoriaPolitica[0];
  assert.equal(nova.versao, 'HFF-UHD-2026.2');
  assert.equal(nova.autorNome, dir.perfil.nome);
  assert.equal(nova.resumoAlteracao, 'Ajuste do limiar');
  assert.match(nova.id, /^aud-[0-9a-f-]{36}$/);
  assert.deepEqual(r.estado.auditoriaPolitica[1], antes.auditoriaPolitica[0]);
  assert.equal(antes.auditoriaPolitica.length, 1);
  assert.match(r.mensagem!, /HFF-UHD-2026\.2.*Radar SU reavaliado/);
});

test('publicarPolitica: resumo vazio usa o texto por omissão; sem critérios é inválido; entrada malformada recusada', () => {
  const s = construirEstadoSeed();
  const r = publicarPolitica.executar(s, parse(publicarPolitica, { rascunho: politicaBase(s), resumoAlteracao: '   ', policyIdBase: s.politicaElegibilidade.policyId }), dir);
  assert.equal(r.estado.auditoriaPolitica[0].resumoAlteracao, 'Atualização de critérios hospitalares de elegibilidade UHD.');
  assert.equal(codigo(() => publicarPolitica.executar(s, { rascunho: { ...politicaBase(s), criterios: [] }, resumoAlteracao: 'x', policyIdBase: s.politicaElegibilidade.policyId }, dir)), 'invalido');
  assert.throws(() => publicarPolitica.entrada.parse({ rascunho: { policyId: 1 }, resumoAlteracao: 'x' }));
  assert.throws(() => publicarPolitica.entrada.parse({ rascunho: politicaBase(s), resumoAlteracao: 'x'.repeat(1501) }));
});

test('publicarPolitica: rascunho feito sobre uma política que já não é a ativa → conflito (sem perder a publicação de outro)', () => {
  const s = construirEstadoSeed();
  const base = s.politicaElegibilidade.policyId;
  const primeira = publicarPolitica.executar(s, parse(publicarPolitica, { rascunho: politicaBase(s), resumoAlteracao: 'A', policyIdBase: base }), dir);
  const atrasado = parse(publicarPolitica, { rascunho: { ...politicaBase(s), nome: 'Outra' }, resumoAlteracao: 'B', policyIdBase: base });
  assert.equal(codigo(() => publicarPolitica.executar(primeira.estado, atrasado, dir)), 'conflito');
  assert.throws(() => publicarPolitica.entrada.parse({ rascunho: politicaBase(s), resumoAlteracao: 'x' }), 'exige policyIdBase');
});

test('publicarPolitica: só direção clínica com podeEditarPolitica', () => {
  for (const role of ['enfermeiro_uhd', 'medico_uhd', 'informatica_it'] as const) {
    const c = ctxTeste(role);
    assert.equal(publicarPolitica.permitido(c.perfil, c), false, role);
  }
  assert.equal(publicarPolitica.permitido(dir.perfil, dir), true);
  assert.equal(publicarPolitica.permitido({ ...dir.perfil, podeEditarPolitica: false }, dir), false);
});

const cfg = (extra: Record<string, unknown> = {}) => ({ ...CONFIG_INTEGRACAO_IT_BASE, versao: 1, ...extra });

test('guardarConfiguracaoIT: grava a configuração, atribui autor/hora no servidor e devolve mensagem', () => {
  const s = construirEstadoSeed();
  const r = guardarConfiguracaoIT.executar(s, parse(guardarConfiguracaoIT, cfg({ raioGeofenceMetros: 200, atualizadoPor: 'Falsificado' })), it);
  assert.equal(r.estado.configuracaoIT.raioGeofenceMetros, 200);
  assert.equal(r.estado.configuracaoIT.atualizadoPor, `${it.perfil.nome} (IT)`);
  assert.match(r.estado.configuracaoIT.atualizadoEm, /11\/12.*09:00/);
  assert.match(r.mensagem!, /^Configuração IT guardada \(Rede HFF: raio \d+ m/);
  assert.equal(guardarConfiguracaoIT.tipo, 'edicao_registo');
  assert.throws(() => guardarConfiguracaoIT.entrada.parse({ ...CONFIG_INTEGRACAO_IT_BASE }), 'exige versao');
});

test('guardarConfiguracaoIT: configuração inválida -> invalido com a primeira mensagem; clínico recusado', () => {
  const s = construirEstadoSeed();
  const m = msgErro(() => guardarConfiguracaoIT.executar(s, parse(guardarConfiguracaoIT, cfg({ raioGeofenceMetros: 20 })), it));
  assert.match(m, /50 m e 500 m/);
  assert.equal(codigo(() => guardarConfiguracaoIT.executar(s, cfg({ raioGeofenceMetros: 20 }) as never, it)), 'invalido');
  assert.equal(guardarConfiguracaoIT.permitido(clinico.perfil, clinico), false);
  assert.equal(guardarConfiguracaoIT.permitido(dir.perfil, dir), false);
  assert.equal(guardarConfiguracaoIT.permitido(it.perfil, it), true);
});

test('validarConfiguracaoIT: grupos AD vazios ou iguais são recusados', () => {
  for (const campo of ['grupoADInformaticaIT', 'grupoADDirecaoClinica'] as const) {
    for (const v of ['', '   ']) assert.match(validarConfiguracaoIT(cfg({ [campo]: v })) ?? '', /grupo/i, `${campo}='${v}'`);
  }
  assert.match(validarConfiguracaoIT(cfg({ grupoADDirecaoClinica: ` ${CONFIG_INTEGRACAO_IT_BASE.grupoADInformaticaIT.toUpperCase()} ` })) ?? '', /diferentes/);
  assert.equal(validarConfiguracaoIT(cfg()), null);
});

test('guardarConfiguracaoIT: recusa configuração em que o próprio IT perderia o acesso ao backoffice', () => {
  const s = construirEstadoSeed();
  const entrada = parse(guardarConfiguracaoIT, cfg({ grupoADInformaticaIT: 'GRP-OUTRO-GRUPO' }));
  assert.equal(codigo(() => guardarConfiguracaoIT.executar(s, entrada, it)), 'invalido');
  assert.match(msgErro(() => guardarConfiguracaoIT.executar(s, entrada, it)), /perderia o acesso/);
  // Mudar o nome do grupo para outro de que o utilizador também faz parte é permitido (sem distinguir maiúsculas).
  const comGrupo = { ...it, perfil: { ...it.perfil, gruposAD: [...it.perfil.gruposAD, 'GRP-Outro-Grupo'] } };
  assert.equal(guardarConfiguracaoIT.executar(s, entrada, comGrupo).estado.configuracaoIT.grupoADInformaticaIT, 'GRP-OUTRO-GRUPO');
});

const prescricaoNova = (e: EstadoDominio['episodios'][number], extra: object = {}) => ({
  episodioId: e.id,
  versaoBase: e.prescricao.versao,
  descricao: 'Ceftriaxona 1 g EV 24/24h',
  janelaInicio: '09:00',
  janelaFim: '10:30',
  ...extra,
});

test('alterarPrescricaoServidor: grava o que foi escrito, sobe a versão e só mexe nesse episódio', () => {
  const s = construirEstadoSeed();
  const alvo = s.episodios[0];
  const entrada = parse(alterarPrescricaoServidor, prescricaoNova(alvo, { descricao: '  Ceftriaxona 1 g EV 24/24h ' }));
  const r = alterarPrescricaoServidor.executar(s, entrada, clinico);
  assert.deepEqual(r.estado.episodios.find((e) => e.id === alvo.id)!.prescricao, {
    versao: alvo.prescricao.versao + 1,
    descricao: 'Ceftriaxona 1 g EV 24/24h',
    janelaInicio: '09:00',
    janelaFim: '10:30',
    atualizadoPor: clinico.perfil.nome,
    atualizadoEm: dataHoraLisboa(clinico.agora),
  });
  assert.deepEqual(r.estado.episodios.filter((e) => e.id !== alvo.id), s.episodios.filter((e) => e.id !== alvo.id));
});

test('alterarPrescricaoServidor: recusa o que não é uma alteração válida', () => {
  const s = construirEstadoSeed();
  const alvo = s.episodios[0];
  const { versao: _v, atualizadoPor: _p, atualizadoEm: _e, ...igual } = alvo.prescricao;
  const tentar = (extra: object, estado = s) =>
    codigo(() => alterarPrescricaoServidor.executar(estado, prescricaoNova(alvo, extra), clinico));
  assert.equal(tentar({ episodioId: 'nope' }), 'nao_encontrado');
  assert.equal(tentar({ versaoBase: alvo.prescricao.versao + 1 }), 'conflito');
  assert.equal(tentar({ janelaInicio: '10:30' }), 'invalido');
  assert.equal(tentar(igual), 'invalido');
  const comAlta = { ...s, episodios: s.episodios.map((e) => (e.id === alvo.id ? { ...e, estado: 'alta_concluida' as const } : e)) };
  assert.equal(tentar({}, comAlta), 'conflito');
  for (const mau of [{ descricao: ' ' }, { descricao: 'x'.repeat(MAX_DESCRICAO_PRESCRICAO_CHARS + 1) }, { janelaInicio: '25:00' }, { episodioId: 'x'.repeat(101) }]) {
    assert.throws(() => alterarPrescricaoServidor.entrada.parse(prescricaoNova(alvo, mau)), JSON.stringify(mau).slice(0, 60));
  }
  assert.equal(alterarPrescricaoServidor.permitido(it.perfil, it), false);
  assert.equal(alterarPrescricaoServidor.permitido(dir.perfil, dir), true);
});

test('resolverConflito: marca só o conflito indicado e mantém o evento imutável', () => {
  const s = construirEstadoSeed();
  const com: EstadoDominio = { ...s, conflitos: [conflito(s, 'conf-1'), conflito(s, 'conf-2')] };
  const r = resolverConflito.executar(com, parse(resolverConflito, { conflitoId: 'conf-1', decisao: 'validar_administracao_terreno' }), clinico);
  assert.equal(r.estado.conflitos[0].resolvido, true);
  assert.equal(r.estado.conflitos[0].resolucao, 'validar_administracao_terreno');
  assert.deepEqual(r.estado.conflitos[0].eventoLocal, com.conflitos[0].eventoLocal);
  assert.deepEqual(r.estado.conflitos[1], com.conflitos[1]);
  assert.equal(r.mensagem, 'Divergência de prescrição resolvida.');
});

test('resolverConflito: inexistente -> nao_encontrado; já resolvido -> invalido; decisão inválida; IT proibido', () => {
  const s = construirEstadoSeed();
  const com: EstadoDominio = { ...s, conflitos: [{ ...conflito(s), resolvido: true, resolucao: 'manter_servidor_anexar_registo' }] };
  assert.equal(codigo(() => resolverConflito.executar(com, { conflitoId: 'nope', decisao: 'manter_servidor_anexar_registo' }, clinico)), 'nao_encontrado');
  assert.equal(codigo(() => resolverConflito.executar(com, { conflitoId: 'conf-1', decisao: 'validar_administracao_terreno' }, clinico)), 'invalido');
  assert.throws(() => resolverConflito.entrada.parse({ conflitoId: 'conf-1', decisao: 'outra' }));
  assert.equal(resolverConflito.permitido(it.perfil, it), false);
});

test('reporDadosPiloto: devolve o seed e sinaliza reposicaoTotal', () => {
  const s = construirEstadoSeed();
  const sujo: EstadoDominio = { ...s, kmPoupadosHoje: 99, eventosLog: [{ id: 'e' } as unknown as EventoClinicoLog] };
  const r = reporDadosPiloto.executar(sujo, parse(reporDadosPiloto, {}), it);
  assert.deepEqual(r.estado, construirEstadoSeed());
  assert.deepEqual(r.dados, { reposicaoTotal: true });
  assert.equal(r.mensagem, 'Dados sintéticos do piloto repostos para o estado inicial.');
});

test('reporDadosPiloto: só informatica_it com modo demo', () => {
  assert.equal(reporDadosPiloto.permitido(it.perfil, it), true);
  const semDemo = ctxTeste('informatica_it', { modoDemo: false });
  assert.equal(reporDadosPiloto.permitido(semDemo.perfil, semDemo), false);
  assert.equal(reporDadosPiloto.permitido(clinico.perfil, clinico), false);
  assert.equal(reporDadosPiloto.permitido(dir.perfil, dir), false);
});

test('publicarPolitica: um critério ativo sem limite é recusado (deixava de contar sem aviso)', () => {
  const s = construirEstadoSeed();
  const rascunho = politicaBase(s);
  const i = rascunho.criterios.findIndex((c) => c.ativo && c.operador === '>=');
  const sem = (ativo: boolean) => ({
    ...rascunho,
    criterios: rascunho.criterios.map((c, n) => (n === i ? { ...c, ativo, valorMin: undefined } : c)),
  });
  const publicar = (r: typeof rascunho) =>
    publicarPolitica.executar(s, { rascunho: r, resumoAlteracao: 'x', policyIdBase: s.politicaElegibilidade.policyId }, dir);
  assert.equal(codigo(() => publicar(sem(true))), 'invalido');
  assert.equal(codigo(() => publicar(sem(false))), 'sem_erro');
});
