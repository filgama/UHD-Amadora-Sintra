import test from 'node:test';
import assert from 'node:assert/strict';
import { dataLisboa } from '../../../shared/datas';
import { ErroComando } from '../../../shared/estado';
import type { EstadoDominio } from '../../../shared/estado';
import { construirEstadoSeed } from '../estadoInicial';
import { formatarResumoCuidador, gerarRascunhoAvaliacaoUHD, LABELS_TIPO_AVALIACAO_UHD } from '../../engine/uhdAssessment';
import { avaliarCandidatoDGS, POLITICA_DGS_BASE } from '../../engine/dgsRules';
import { PERFIS_PILOTO } from '../../engine/policyPermissions';
import type { CandidatoSU, RascunhoAvaliacaoUHD } from '../../types/uhd';
import { COMANDOS } from './index';
import { AGORA_COMANDOS_TESTE, ctxTeste } from './testeUtil';
import { horaHHMM } from './tempo';
import {
  atualizarCandidato,
  confirmarPinCandidato,
  gerarHL7,
  simularRegressoSU,
  submeterAvaliacaoUHD,
} from './triagem';

const hora = horaHHMM(ctxTeste('medico_uhd').agora);

function rascunhoBase(c: CandidatoSU, over: Partial<RascunhoAvaliacaoUHD> = {}): RascunhoAvaliacaoUHD {
  const base = gerarRascunhoAvaliacaoUHD({
    candidato: c,
    decisaoDGS: avaliarCandidatoDGS(c, POLITICA_DGS_BASE),
    perfilAtivo: PERFIS_PILOTO[1],
    // O mesmo «hoje» do ctx de teste: sem isto a data pré-preenchida vinha do relógio da máquina.
    hojeISO: dataLisboa(AGORA_COMANDOS_TESTE),
  } as never);
  return { ...base, ...over };
}

function rascunhoAdmissao(c: CandidatoSU): RascunhoAvaliacaoUHD {
  return rascunhoBase(c, {
    tipoAvaliacao: 'primeira_avaliacao',
    admissaoUHD: 'sim',
    dataConsentimentoInformado: '2026-12-11',
    contactoDoente: '912345678',
    cuidadorNaoAplicavelAutonomo: true,
    condicoesHabitabilidade: 'sim',
    ruaAvTravessa: 'Rua Teste',
    numeroAndar: '12 2º Esq',
    freguesiaLocalidadeCP: 'Amadora, 2700-001',
    terapeuticaDisponivel: 'sim',
    mcdtsProgramados: 'sim',
    articulacaoOutrasEspecialidades: 'sim',
    dispositivosMedicosDisponiveis: 'sim',
    estabilidadeClinica: 'sim',
    dataTransferenciaPrevista: '2026-12-12',
    tipoTransporte: 'ambulancia_sentado',
    motivosIncumprimento: [],
  });
}

function pendente(estado: EstadoDominio): CandidatoSU {
  const c = estado.candidatos.find((x) => x.estadoTriagem === 'pendente');
  assert.ok(c);
  return c;
}

test('registo: 5 comandos em COMANDOS', () => {
  for (const n of ['gerarHL7', 'simularRegressoSU', 'atualizarCandidato', 'submeterAvaliacaoUHD', 'confirmarPinCandidato'])
    assert.equal(COMANDOS[n]?.nome, n);
  assert.equal(COMANDOS.atualizarCandidato.tipo, 'edicao_registo');
});

test('gerarHL7: contador = candidatos com hl7Raw; prepend; demo-only', () => {
  const e = construirEstadoSeed();
  const n = e.candidatos.filter((c) => c.hl7Raw).length;
  const r = gerarHL7.executar(e, {}, ctxTeste('informatica_it'));
  assert.equal(r.estado.candidatos.length, e.candidatos.length + 1);
  const novo = r.estado.candidatos[0];
  assert.ok(novo.processo.endsWith(`-${n + 1}`));
  assert.equal(novo.estadoTriagem, 'pendente');
  assert.match(r.mensagem!, new RegExp(novo.hl7Tipo.replace('^', '\\^')));
  assert.equal(novo.hl7Timestamp, horaHHMM(ctxTeste('informatica_it').agora));
  assert.equal(gerarHL7.permitido(ctxTeste('informatica_it').perfil, ctxTeste('informatica_it')), true);
  const semDemo = ctxTeste('informatica_it', { modoDemo: false });
  assert.equal(gerarHL7.permitido(semDemo.perfil, semDemo), false);
});

test('simularRegressoSU: primeiro episodio ativo -> alerta_su; sem alvo -> mensagem; demo-only', () => {
  const e = construirEstadoSeed();
  const ctx = ctxTeste('informatica_it');
  const alvo = e.episodios.find((x) => x.estado !== 'alta_concluida' && x.estado !== 'alerta_su')!;
  const r = simularRegressoSU.executar(e, {}, ctx);
  const ep = r.estado.episodios.find((x) => x.id === alvo.id)!;
  assert.equal(ep.estado, 'alerta_su');
  assert.equal(ep.riscoPrioridade, 1);
  assert.equal(ep.alertaSuDetalhe, `Registado às ${hora} — visita cancelada automaticamente.`);
  assert.match(r.mensagem!, /ADT\^A04/);
  assert.match(r.mensagem!, /a caminho do hospital/);
  assert.doesNotMatch(r.mensagem!, /regresso ao SU/);
  const vazio = { ...e, episodios: e.episodios.map((x) => ({ ...x, estado: 'alta_concluida' as const })) };
  const r2 = simularRegressoSU.executar(vazio, {}, ctx);
  assert.equal(r2.estado, vazio);
  assert.match(r2.mensagem!, /Não há doentes UHD elegíveis/);
  assert.equal(simularRegressoSU.permitido(ctx.perfil, { ...ctx, modoDemo: false }), false);
});

test('atualizarCandidato: funde validacao e texto/pin da morada; identidade e HL7 vêm do estado', () => {
  const e = construirEstadoSeed();
  const c = e.candidatos[0];
  const entrada = atualizarCandidato.entrada.parse({
    id: c.id,
    versao: 1,
    nome: 'Alterado',
    processo: 'HFF-X',
    validacao: { cuidador24h: !c.validacao.cuidador24h, validacoesPersonalizadas: { extra: true } },
    moradaInternamento: { pinConfirmadoManualmente: true },
  });
  assert.equal('nome' in entrada, false);
  const r = atualizarCandidato.executar(e, entrada, ctxTeste('medico_uhd'));
  const depois = r.estado.candidatos[0];
  assert.equal(depois.nome, c.nome);
  assert.equal(depois.processo, c.processo);
  assert.deepEqual(depois.validacao, { ...c.validacao, cuidador24h: !c.validacao.cuidador24h, validacoesPersonalizadas: { extra: true } });
  assert.deepEqual(depois.moradaInternamento, { ...c.moradaInternamento, pinConfirmadoManualmente: true });
  assert.equal(r.estado.candidatos.length, e.candidatos.length);
  assert.equal(atualizarCandidato.tipo, 'edicao_registo');
  assert.equal(atualizarCandidato.entrada.safeParse({ id: c.id }).success, false);
  assert.equal(atualizarCandidato.entrada.safeParse({ id: c.id, versao: 1, validacao: { contactoValidado: 'sim' } }).success, false);
});

test('confirmarPinCandidato: igual ao handler do App', () => {
  const e = construirEstadoSeed();
  const alvo = e.candidatos[0];
  const coords = { lat: 38.75, lon: -9.23 };
  const r = confirmarPinCandidato.executar(e, { candidatoId: alvo.id, coords }, ctxTeste('enfermeiro_uhd'));
  // Replay do handler atual do App.tsx (handleConfirmarPinCandidato)
  const esperado = {
    ...e,
    candidatos: e.candidatos.map((c) =>
      c.id === alvo.id
        ? { ...c, moradaInternamento: { ...c.moradaInternamento, coords, pinConfirmadoManualmente: true } }
        : c,
    ),
  };
  assert.deepEqual(r.estado, esperado);
  assert.equal(r.mensagem, 'Pin ajustado manualmente no mapa. Morada desbloqueada para admissão e rota.');
});

test('submeterAvaliacaoUHD: admissão cria episódio (replay das transições do App)', () => {
  const e = construirEstadoSeed();
  const c = pendente(e);
  const ctx = ctxTeste('medico_uhd');
  const rasc = rascunhoAdmissao(c);
  const r = submeterAvaliacaoUHD.executar(e, { candidatoId: c.id, rascunho: rasc }, ctx);
  const ep = r.estado.episodios[0];
  assert.equal(r.estado.episodios.length, e.episodios.length + 1);
  assert.match(ep.id, /^ep-.+/);
  assert.equal(r.dados && (r.dados as { episodioId: string }).episodioId, ep.id);
  assert.equal(ep.candidatoOrigemId, c.id);
  assert.equal(ep.processo, c.processo.replace('HFF', 'UHD'));
  // Febrícula de 37,8 °C na urgência: entra logo a pedir reavaliação.
  assert.equal(ep.estado, 'reavaliacao_60m');
  assert.equal(ep.riscoPrioridade, 2);
  assert.equal(ep.diaInternamento, 1);
  assert.equal(ep.equipaId, e.equipas.find((q) => q.ativa)!.id);
  assert.equal(ep.prescricao.atualizadoEm, `11/12 ${hora}`);
  assert.equal(ep.prescricao.atualizadoPor, ctx.perfil.nome);
  assert.equal(ep.fichaSobrevivencia.andarElevador, '12 2º Esq');
  assert.equal(ep.moradaInternamento.texto, 'Rua Teste 12 2º Esq');
  assert.match(ep.notasEvolucao[0].texto, /^Admitido em UHD \(/);
  assert.equal(ep.notasEvolucao[0].autorNome, ctx.perfil.nome);
  const cand = r.estado.candidatos.find((x) => x.id === c.id)!;
  assert.equal(cand.estadoTriagem, 'admitido');
  assert.equal(cand.motivoRecusa, undefined);
  const av = r.estado.avaliacoesUHD[0];
  assert.equal(r.estado.avaliacoesUHD.length, e.avaliacoesUHD.length + 1);
  assert.equal(av.episodioId, ep.id);
  assert.equal(av.registadoEm, `11/12 ${hora}`);
  assert.equal(av.registadoPorNome, ctx.perfil.nome);
  assert.equal(r.estado.recusas.length, e.recusas.length);
  assert.match(r.mensagem!, new RegExp(`^${c.nome} admitido em cama virtual UHD \\(${LABELS_TIPO_AVALIACAO_UHD[av.tipoAvaliacao]}`));
  assert.equal(e.episodios.length, construirEstadoSeed().episodios.length); // entrada não mutada
});

test('submeterAvaliacaoUHD: reavaliação de episódio existente atualiza-o', () => {
  const e = construirEstadoSeed();
  const ep0 = e.episodios.find((x) => x.estado !== 'alta_concluida')!;
  const c = { ...pendente(e), id: ep0.candidatoOrigemId! };
  const e2 = { ...e, candidatos: [c, ...e.candidatos] };
  const r = submeterAvaliacaoUHD.executar(e2, { candidatoId: c.id, rascunho: rascunhoAdmissao(c) }, ctxTeste('medico_uhd'));
  assert.equal(r.estado.episodios.length, e.episodios.length);
  const ep = r.estado.episodios.find((x) => x.id === ep0.id)!;
  assert.equal(ep.notasEvolucao.length, ep0.notasEvolucao.length + 1);
  assert.match(ep.notasEvolucao[0].texto, /^(?!\d\d:\d\d).*atualizada por/);
  assert.equal(ep.notasEvolucao[0].perfil, 'medico');
  assert.equal(r.estado.avaliacoesUHD[0].episodioId, ep0.id);
  assert.equal(ep.dataTransferenciaPrevista, '2026-12-12');
  assert.equal(ep.tipoTransporteAdmissao, 'ambulancia_sentado');
  assert.equal(ep.outroTipoTransporte, undefined);
  assert.equal(ep.moradaInternamento.texto, 'Rua Teste 12 2º Esq');
  assert.deepEqual(ep.fichaSobrevivencia, {
    ...ep0.fichaSobrevivencia,
    andarElevador: '12 2º Esq',
    cuidadorSecundario: formatarResumoCuidador(rascunhoAdmissao(c)),
    cuidadorPrincipalResumo: formatarResumoCuidador(rascunhoAdmissao(c)),
    doenteAutonomo: true,
    pontoReferencia: rascunhoAdmissao(c).pontoReferencia.trim() || ep0.fichaSobrevivencia.pontoReferencia,
  });
});

test('submeterAvaliacaoUHD: a reavaliação conta com os sinais atuais do doente, não com os da urgência', () => {
  const e = construirEstadoSeed();
  const ep0 = e.episodios.find((x) => x.estado !== 'alta_concluida')!;
  const elegivel = e.candidatos.find((x) => avaliarCandidatoDGS(x, e.politicaElegibilidade).semaforo !== 'vermelho')!;
  const c = { ...elegivel, id: ep0.candidatoOrigemId! };
  const comSpo2 = (spo2: number): EstadoDominio => ({
    ...e,
    candidatos: [c, ...e.candidatos],
    episodios: e.episodios.map((x) =>
      x.id === ep0.id ? { ...x, sinaisVitaisAtuais: { pas: 125, pad: 75, fc: 80, spo2, temp: 36.8, registadoEm: '09:00' } } : x,
    ),
  });
  const submeter = (estado: EstadoDominio, role: 'enfermeiro_uhd' | 'medico_uhd', justificacaoExcecaoAdmissao = '') =>
    submeterAvaliacaoUHD.executar(estado, { candidatoId: c.id, rascunho: { ...rascunhoAdmissao(c), justificacaoExcecaoAdmissao } }, ctxTeste(role)).estado;
  const invalido = (err: unknown) => err instanceof ErroComando && err.codigo === 'invalido';

  assert.equal(submeter(comSpo2(97), 'enfermeiro_uhd').avaliacoesUHD[0].excecaoAdmissao, undefined);
  assert.throws(() => submeter(comSpo2(80), 'enfermeiro_uhd', 'Texto suficientemente longo.'), invalido);
  assert.throws(() => submeter(comSpo2(80), 'medico_uhd'), invalido);
  const r = submeter(comSpo2(80), 'medico_uhd', 'Mantém-se em casa por decisão da família.');
  assert.ok(r.avaliacoesUHD[0].excecaoAdmissao);
  // Os sinais do episódio servem só para avaliar: os da urgência ficam como estavam no candidato.
  assert.deepEqual(r.candidatos.find((x) => x.id === c.id)!.sinaisVitais, c.sinaisVitais);
});

test('submeterAvaliacaoUHD: um doente internado não pode ser recusado; com a unidade cheia pode ser reavaliado', () => {
  const e = construirEstadoSeed();
  const ep0 = e.episodios.find((x) => x.estado !== 'alta_concluida')!;
  const elegivel = e.candidatos.find((x) => avaliarCandidatoDGS(x, e.politicaElegibilidade).semaforo !== 'vermelho')!;
  const c = { ...elegivel, id: ep0.candidatoOrigemId! };
  const ativo = { ...ep0, estado: 'ativo' as const, sinaisVitaisAtuais: elegivel.sinaisVitais };
  const cheio: EstadoDominio = {
    ...e,
    candidatos: [c, ...e.candidatos],
    episodios: [ativo, ...Array.from({ length: 9 }, (_, i) => ({ ...ativo, id: `cheio-${i}`, candidatoOrigemId: `outro-${i}` }))],
  };
  const submeter = (candidato: CandidatoSU, over: Partial<RascunhoAvaliacaoUHD> = {}) =>
    submeterAvaliacaoUHD.executar(cheio, { candidatoId: candidato.id, rascunho: { ...rascunhoAdmissao(candidato), ...over } }, ctxTeste('medico_uhd'));

  assert.throws(
    () => submeter(c, { admissaoUHD: 'nao', motivosIncumprimento: ['criterios_clinicos'] }),
    (err) => err instanceof ErroComando && err.codigo === 'conflito' && /registe a alta/.test(err.message),
  );
  assert.equal(submeter(c).estado.episodios.length, 10);
  assert.throws(() => submeter(elegivel), (err) => err instanceof ErroComando && /vagas/.test(err.message));
});

test('submeterAvaliacaoUHD: candidato inexistente -> nao_encontrado; rascunho malformado -> erro zod', () => {
  const e = construirEstadoSeed();
  const c = pendente(e);
  assert.throws(
    () => submeterAvaliacaoUHD.executar(e, { candidatoId: 'nao-existe', rascunho: rascunhoAdmissao(c) }, ctxTeste('medico_uhd')),
    (err: unknown) => err instanceof ErroComando && err.codigo === 'nao_encontrado',
  );
  const { pontoReferencia: _p, ...semPonto } = rascunhoAdmissao(c);
  assert.equal(submeterAvaliacaoUHD.entrada.safeParse({ candidatoId: c.id, rascunho: semPonto }).success, false);
  assert.equal(submeterAvaliacaoUHD.entrada.safeParse({ candidatoId: c.id, rascunho: rascunhoAdmissao(c) }).success, true);
});

test('horaHHMM: hora de Lisboa, independente do fuso do servidor', () => {
  assert.equal(horaHHMM(new Date('2026-07-01T09:00:00Z')), '10:00');
  assert.equal(horaHHMM(new Date('2026-12-11T09:00:00Z')), '09:00');
});

test('submeterAvaliacaoUHD: recusa cria RegistoRecusa', () => {
  const e = construirEstadoSeed();
  const c = pendente(e);
  const ctx = ctxTeste('medico_uhd');
  const rasc = rascunhoBase(c, {
    tipoAvaliacao: 'primeira_avaliacao',
    admissaoUHD: 'nao',
    motivosIncumprimento: ['sem_vaga_uhd', 'outros'],
    outrosMotivosTexto: '  detalhe  ',
  });
  const r = submeterAvaliacaoUHD.executar(e, { candidatoId: c.id, rascunho: rasc }, ctx);
  const rec = r.estado.recusas[0];
  assert.equal(r.estado.recusas.length, e.recusas.length + 1);
  assert.match(rec.id, /^rec-.+/);
  assert.equal(rec.candidatoId, c.id);
  assert.equal(rec.avaliacaoId, r.estado.avaliacoesUHD[0].id);
  assert.equal(rec.motivo, 'sem_vaga_uhd');
  assert.deepEqual(rec.motivos, ['sem_vaga_uhd', 'outros']);
  assert.equal(rec.outroMotivoTexto, 'detalhe');
  assert.equal(rec.data, `11/12 ${hora}`);
  assert.equal(rec.freguesia, c.moradaInternamento.freguesia);
  const cand = r.estado.candidatos.find((x) => x.id === c.id)!;
  assert.equal(cand.estadoTriagem, 'recusado');
  assert.equal(cand.motivoRecusa, 'sem_vaga_uhd');
  assert.equal(r.estado.episodios.length, e.episodios.length);
  assert.equal(r.estado.avaliacoesUHD[0].episodioId, undefined);
  assert.match(r.mensagem!, /de não admissão registada para .* \(2 motivo\(s\) oficiais HFF\)\.$/);
});

test('submeterAvaliacaoUHD: rascunho inválido -> ErroComando invalido', () => {
  const e = construirEstadoSeed();
  const c = pendente(e);
  const rasc = rascunhoBase(c, { tipoAvaliacao: '', admissaoUHD: '' });
  assert.throws(
    () => submeterAvaliacaoUHD.executar(e, { candidatoId: c.id, rascunho: rasc }, ctxTeste('medico_uhd')),
    (err: unknown) => err instanceof ErroComando && err.codigo === 'invalido' && err.message.length > 0,
  );
});

test('permissões: clínicos sim, informática não (exceto demo)', () => {
  for (const cmd of [atualizarCandidato, submeterAvaliacaoUHD, confirmarPinCandidato]) {
    assert.equal(cmd.permitido(ctxTeste('enfermeiro_uhd').perfil, ctxTeste('enfermeiro_uhd')), true, cmd.nome);
    assert.equal(cmd.permitido(ctxTeste('informatica_it').perfil, ctxTeste('informatica_it')), false, cmd.nome);
  }
});

test('submeterAvaliacaoUHD: semáforo vermelho só admite com médico e justificação', () => {
  const e = construirEstadoSeed();
  const c = e.candidatos.find((x) => avaliarCandidatoDGS(x, e.politicaElegibilidade).semaforo === 'vermelho')!;
  const justificacaoExcecaoAdmissao = 'Decisão clínica discutida com a UCI e a família.';
  const rascunho = { ...rascunhoAdmissao(c), justificacaoExcecaoAdmissao };
  const submeter = (r: RascunhoAvaliacaoUHD, role: 'enfermeiro_uhd' | 'medico_uhd') =>
    submeterAvaliacaoUHD.executar(e, { candidatoId: c.id, rascunho: r }, ctxTeste(role));
  const invalido = (err: unknown) => err instanceof ErroComando && err.codigo === 'invalido';

  assert.throws(() => submeter(rascunho, 'enfermeiro_uhd'), invalido);
  assert.throws(() => submeter({ ...rascunho, justificacaoExcecaoAdmissao: '' }, 'medico_uhd'), invalido);
  assert.throws(() => submeter({ ...rascunho, dataConsentimentoInformado: '' }, 'medico_uhd'), invalido);

  const r = submeter(rascunho, 'medico_uhd');
  const excecao = r.estado.avaliacoesUHD[0].excecaoAdmissao!;
  assert.equal(excecao.justificacao, justificacaoExcecaoAdmissao);
  assert.equal(excecao.autorizadoPorNome, ctxTeste('medico_uhd').perfil.nome);
  assert.ok(excecao.motivos.length > 0);
  assert.match(r.estado.episodios[0].notasEvolucao[0].texto, /^Admissão por exceção clínica: /);
});

test('submeterAvaliacaoUHD: recusa data de consentimento posterior ao dia de Lisboa de ctx.agora', () => {
  const e = construirEstadoSeed();
  const c = pendente(e);
  // 23:30 UTC de 14 de julho já é dia 15 em Lisboa (hora de verão).
  const ctx = ctxTeste('medico_uhd', { agora: new Date('2027-07-14T23:30:00Z') });
  const submeter = (over: Partial<RascunhoAvaliacaoUHD>) =>
    submeterAvaliacaoUHD.executar(e, { candidatoId: c.id, rascunho: { ...rascunhoAdmissao(c), ...over } }, ctx);
  const futura = (err: unknown) =>
    err instanceof ErroComando && err.codigo === 'invalido' && /posterior a hoje/.test(err.message);
  const recusa = { admissaoUHD: 'nao', motivosIncumprimento: ['criterios_sociais'] } as const;

  assert.throws(() => submeter({ dataConsentimentoInformado: '2027-07-16' }), futura);
  assert.throws(
    () => submeter({ ...recusa, motivosIncumprimento: ['criterios_sociais'], dataConsentimentoInformado: '2027-07-16' }),
    futura,
  );
  assert.throws(
    () =>
      submeter({
        dataConsentimentoInformado: '2027-07-16',
        estabilidadeClinica: 'nao',
        justificacaoExcecaoAdmissao: 'Decisão clínica discutida com a UCI e a família.',
      }),
    futura,
  );
  const r = submeter({ dataConsentimentoInformado: '2027-07-15' });
  assert.equal(r.estado.avaliacoesUHD[0].dataConsentimentoInformado, '2027-07-15');
});

test('submeterAvaliacaoUHD: o cliente não pode enviar a exceção já autorizada', () => {
  const c = pendente(construirEstadoSeed());
  const rascunho = { ...rascunhoAdmissao(c), excecaoAdmissao: { autorizadoPorNome: 'Outro' } };
  assert.equal(submeterAvaliacaoUHD.entrada.safeParse({ candidatoId: c.id, rascunho }).success, false);
});

test('admissão por exceção com sinais críticos entra logo em alerta e com prioridade máxima', () => {
  const e = construirEstadoSeed();
  const c = pendente(e);
  const estado = { ...e, candidatos: e.candidatos.map((x) => (x.id === c.id ? { ...x, sinaisVitais: { ...x.sinaisVitais, pas: 84 } } : x)) };
  const r = submeterAvaliacaoUHD.executar(
    estado,
    { candidatoId: c.id, rascunho: { ...rascunhoAdmissao(c), justificacaoExcecaoAdmissao: 'Decisão médica partilhada com a família, com vigilância reforçada.' } },
    ctxTeste('medico_uhd'),
  );
  assert.equal(r.estado.episodios[0].estado, 'alerta_clinico');
  assert.equal(r.estado.episodios[0].riscoPrioridade, 1);
});
