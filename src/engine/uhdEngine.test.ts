import test from 'node:test';
import type { RascunhoAvaliacaoUHD } from '../types/uhd';
import { corrigirMorada, lerLocalidade, localizacaoFiavel } from './uhdAssessment';
import assert from 'node:assert/strict';
import { avaliarCandidatoDGS, DGS_POLICY_JSON, POLITICA_DGS_BASE } from './dgsRules';
import {
  aplicarAlteracaoPolitica,
  autenticarUtilizadorAD,
  CONFIG_INTEGRACAO_IT_BASE,
  GRUPOS_AD_RBAC,
  PERFIS_PILOTO,
  podeAcederBackofficeIT,
  podeEditarPoliticaElegibilidade,
  resolverRBACPorGruposAD,
  validarConfiguracaoIT,
  validarNovoCriterio,
} from './policyPermissions';
import {
  calcularRotasAtuais,
  gerarDeepLinksNavegacao,
  otimizarRotasVRP,
  simularImpactoWhatIf,
  verificarGeofenceOffline,
} from './geoRouting';
import {
  calcularEstabilidadeAmostra,
  calcularMetricasGestao,
  classificarSinaisVitais,
  gerarMalaEquipa,
  proximoEstadoEquipamento,
  sincronizarEventosOffline,
} from './clinicalOps';
import {
  SEED_AMOSTRAS,
  SEED_CANDIDATOS_SU,
  SEED_EPISODIOS_UHD,
  SEED_EQUIPAS,
  SEED_RECUSAS,
} from '../data/seedAmadoraSintra';
import {
  avaliarEscalonamentoP2P4,
  calcularMetricasMonitorizacao,
  criarEquipaSlotsVazia,
  gerarRascunhoMonitorizacao,
  inferirTipoEquipaAvaliacao,
  mapearMinutosParaEscalaoDeslocacao,
  SEED_MONITORIZACOES_INICIAIS,
  validarRascunhoMonitorizacao,
} from './visitMonitoring';
import {
  avaliarEstadoInatividade,
  formatarContagemRegressiva,
  resolverPoliticaTimeoutAtiva,
  validarPoliticaTimeoutIT,
  validarReautenticacaoSessao,
} from './sessionTimeout';
import { motivoPinRecusado } from '../../shared/pin';
import {
  avaliarDecisaoSincronizacaoHibrida,
  avaliarProximidadeHospitalHFF,
  COORDS_CENARIOS_TERRENO,
  validarConfiguracaoSyncHFF,
} from './hospitalSync';
import {
  construirRegistoAvaliacaoUHD,
  decomporMoradaInternamento,
  formatarResumoCuidador,
  gerarRascunhoAvaliacaoUHD,
  normalizarMotivoRecusaLegado,
  ORDEM_MOTIVOS_INCUMPRIMENTO_HFF,
  validarRascunhoAvaliacaoUHD,
} from './uhdAssessment';

test('DGS Rules Engine classifies eligible, pending, and excluded candidates accurately', () => {
  const elegivel = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-1')!;
  const resVerde = avaliarCandidatoDGS(elegivel);
  assert.equal(resVerde.semaforo, 'verde');
  assert.equal(resVerde.policyVersion, DGS_POLICY_JSON.policyId);
  assert.equal(resVerde.failedRules.length, 0);

  const geocoderBaixo = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-2')!;
  const resAmarelo = avaliarCandidatoDGS(geocoderBaixo);
  assert.equal(resAmarelo.semaforo, 'amarelo');
  assert.ok(
    resAmarelo.pendingRules.some((r) => r.id === 'dgs-geocoder-pin'),
    'Low-confidence geocoder address must block green until manual pin confirmed'
  );

  const excluidoSepsis = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-5')!;
  const resVermelho = avaliarCandidatoDGS(excluidoSepsis);
  assert.equal(resVermelho.semaforo, 'vermelho');
  assert.ok(resVermelho.failedRules.length >= 2);
});

test('Offline Haversine Geofence respects 180m tolerance radius and flags drift beyond it', () => {
  const alvo = { lat: 38.7652, lon: -9.2398 };
  const perto = { lat: 38.7659, lon: -9.2391 }; // ~98m
  const longe = { lat: 38.7685, lon: -9.2398 }; // ~367m

  const ok = verificarGeofenceOffline(perto, alvo, 180);
  assert.equal(ok.dentroDoRaio, true);
  assert.ok(ok.distanciaMetros < 180);

  const fora = verificarGeofenceOffline(longe, alvo, 180);
  assert.equal(fora.dentroDoRaio, false);
  assert.ok(fora.distanciaMetros > 180);
});

test('Privacy navigation deep links contain ONLY latitude and longitude', () => {
  const links = gerarDeepLinksNavegacao({ lat: 38.7556, lon: -9.2361 });
  assert.equal(links.wazeUrl, 'https://waze.com/ul?ll=38.755600,-9.236100&navigate=yes');
  assert.equal(
    links.googleMapsUrl,
    'https://www.google.com/maps/dir/?api=1&destination=38.755600,-9.236100'
  );
  assert.ok(!links.wazeUrl.includes('Ribeiro'));
});

test('VRP Route Optimizer assigns all active episodes to active teams and reduces or maintains violations', () => {
  const res = otimizarRotasVRP(SEED_EQUIPAS, SEED_EPISODIOS_UHD, 1.0);
  const totalParagens = res.rotasDepois.reduce((acc, r) => acc + r.paragens.length, 0);
  assert.equal(totalParagens, SEED_EPISODIOS_UHD.length);

  const rotas = calcularRotasAtuais(SEED_EQUIPAS, res.episodiosOtimizados, 1.0);
  assert.equal(rotas.length, 2); // Equipa A e Equipa B ativas
  assert.ok(rotas.every((r) => r.distanciaTotalKm > 0));
});

test('What-If Simulator computes positive marginal minute and kilometer deltas for peripheral and core candidates', () => {
  const colares = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-3')!;
  const decColares = avaliarCandidatoDGS(colares);
  assert.equal(decColares.semaforo, 'amarelo');
  assert.ok(decColares.tempoConducaoMin > 30 && decColares.tempoConducaoMin <= 45);

  const simColares = simularImpactoWhatIf(colares, SEED_EQUIPAS, SEED_EPISODIOS_UHD, 1.15);
  assert.ok(simColares.deltaMinutos >= colares.duracaoVisitaMin);
  assert.ok(simColares.deltaKm > 0);
  assert.ok(simColares.resumo.includes('min'));

  const cacem = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-1')!;
  const simCacem = simularImpactoWhatIf(cacem, SEED_EQUIPAS, SEED_EPISODIOS_UHD, 1.1);
  assert.ok(simCacem.deltaMinutos >= cacem.duracaoVisitaMin);
  assert.ok(simCacem.deltaKm > 0);
});

test('Erasmus 60-minute vital sign rule distinguishes normal, mild deviation, and critical', () => {
  const normal = classificarSinaisVitais({
    pas: 124,
    pad: 74,
    fc: 76,
    spo2: 97,
    temp: 36.7,
    registadoEm: '09:00',
  });
  assert.equal(normal.nivel, 'normal');

  const ligeiro = classificarSinaisVitais({
    pas: 112,
    pad: 68,
    fc: 108,
    spo2: 93,
    temp: 37.9,
    registadoEm: '09:00',
  });
  assert.equal(ligeiro.nivel, 'desvio_ligeiro');
  assert.ok(ligeiro.acaoRecomendada.includes('60 minutos'));

  const critico = classificarSinaisVitais({
    pas: 84,
    pad: 52,
    fc: 130,
    spo2: 88,
    temp: 39.2,
    registadoEm: '09:00',
  });
  assert.equal(critico.nivel, 'critico');
});

test('classificarSinaisVitais: a PAD sozinha também gera alerta', () => {
  const nivel = (pad: number) =>
    classificarSinaisVitais({ pas: 150, pad, fc: 80, spo2: 97, temp: 36.8, registadoEm: '09:00' }).nivel;
  assert.deepEqual([49, 110, 130].map(nivel), ['critico', 'critico', 'critico']);
  assert.deepEqual([100, 109].map(nivel), ['desvio_ligeiro', 'desvio_ligeiro']);
  assert.deepEqual([50, 75, 99].map(nivel), ['normal', 'normal', 'normal']);
});

test('classificarSinaisVitais: 120/60 é normal e uma PAS acima de 150 pede reavaliação', () => {
  const nivel = (pas: number, pad = 60) =>
    classificarSinaisVitais({ pas, pad, fc: 80, spo2: 97, temp: 36.5, registadoEm: '09:00' }).nivel;
  assert.deepEqual([120, 150].map((v) => nivel(v)), ['normal', 'normal']);
  assert.deepEqual([151, 180].map((v) => nivel(v)), ['desvio_ligeiro', 'desvio_ligeiro']);
  assert.deepEqual([nivel(181), nivel(120, 49)], ['critico', 'critico']);
});

test('classificarSinaisVitais: a FC é normal entre 60 e 120', () => {
  const nivel = (fc: number) =>
    classificarSinaisVitais({ pas: 125, pad: 75, fc, spo2: 97, temp: 36.5, registadoEm: '09:00' }).nivel;
  assert.deepEqual([60, 120].map(nivel), ['normal', 'normal']);
  assert.deepEqual([50, 59, 121, 125].map(nivel), Array(4).fill('desvio_ligeiro'));
  assert.deepEqual([49, 126].map(nivel), ['critico', 'critico']);
});

test('Smart Bag aggregates consumables per team and Reverse Logistics advances states accurately', () => {
  const malaA = gerarMalaEquipa('eq-a', SEED_EPISODIOS_UHD);
  assert.ok(malaA.length >= 5);
  const cateter = malaA.find((i) => i.nome.includes('Cateter'));
  assert.ok(cateter && cateter.quantidade >= 2);

  assert.equal(proximoEstadoEquipamento('em_domicilio'), 'recolhido');
  assert.equal(proximoEstadoEquipamento('recolhido'), 'higienizacao_qa');
  assert.equal(proximoEstadoEquipamento('higienizacao_qa'), 'pronto');

  const est = calcularEstabilidadeAmostra(SEED_AMOSTRAS[1], SEED_AMOSTRAS[1].colhidaEmMs + 95 * 60000);
  assert.equal(est.estadoTempo, 'atencao');
  assert.equal(est.minutosRestantes, 25);
});

test('Append-only offline sync detects server prescription conflicts without overwriting', () => {
  const epAtualizado = SEED_EPISODIOS_UHD.map((e) =>
    e.id === 'ep-1'
      ? {
          ...e,
          prescricao: {
            ...e.prescricao,
            versao: 2,
            descricao: 'Alterado no servidor: Cefuroxima 1.5g EV',
          },
        }
      : e
  );

  const syncRes = sincronizarEventosOffline(
    [
      {
        id: 'ev-off-1',
        episodioId: 'ep-1',
        equipaId: 'eq-a',
        tipo: 'administracao_terapeutica',
        timestamp: '09:10',
        criadoOffline: true,
        sincronizado: false,
        basePrescricaoVersao: 1,
        payload: { administrado: 'Ceftriaxona 2g EV' },
        resumo: 'Administração registada offline (versão prescrição v1)',
      },
    ],
    epAtualizado
  );

  assert.equal(syncRes.eventosSincronizados.length, 1);
  assert.equal(syncRes.novosConflitos.length, 1);
  assert.equal(syncRes.novosConflitos[0].episodioId, 'ep-1');
});

test('RBAC blocks nurses and doctors from altering eligibility policy and allows Clinical Director', () => {
  const enfermeira = PERFIS_PILOTO.find((p) => p.role === 'enfermeiro_uhd')!;
  const medico = PERFIS_PILOTO.find((p) => p.role === 'medico_uhd')!;
  const direcao = PERFIS_PILOTO.find((p) => p.role === 'direcao_clinica')!;

  assert.equal(podeEditarPoliticaElegibilidade(enfermeira), false);
  assert.equal(podeEditarPoliticaElegibilidade(medico), false);
  assert.equal(podeEditarPoliticaElegibilidade(direcao), true);

  const negado = aplicarAlteracaoPolitica(
    POLITICA_DGS_BASE,
    POLITICA_DGS_BASE,
    enfermeira,
    'Tentativa não autorizada'
  );
  assert.equal(negado.ok, false);

  const aprovado = aplicarAlteracaoPolitica(
    POLITICA_DGS_BASE,
    POLITICA_DGS_BASE,
    direcao,
    'Ajuste institucional de critérios'
  );
  assert.equal(aprovado.ok, true);
  if (aprovado.ok) {
    assert.equal(aprovado.politicaPublicada.policyId, 'HFF-UHD-2026.2');
    assert.equal(aprovado.entradaAuditoria.autorNome, direcao.nome);
  }
});

test('Dynamic policy supports adding new criteria, altering thresholds, and removing criteria live', () => {
  const manuel = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-1')!; // PCR 11.2
  assert.equal(avaliarCandidatoDGS(manuel, POLITICA_DGS_BASE).semaforo, 'verde');

  // 1. Add hospital-specific PCR <= 10 exclusion criterion
  const politicaComPCR = {
    ...POLITICA_DGS_BASE,
    policyId: 'HFF-UHD-2026.2',
    criterios: [
      ...POLITICA_DGS_BASE.criterios,
      {
        id: 'hosp-pcr-max',
        categoria: 'estabilidade' as const,
        label: 'PCR máximo admissão direta',
        descricao: 'Preferência interna do serviço',
        parametro: 'pcr' as const,
        operador: '<=' as const,
        valorMin: 10,
        unidade: 'mg/dL',
        severidadeFalha: 'exclusao' as const,
        ativo: true,
        origem: 'hospital' as const,
      },
    ],
  };
  const resComPCR = avaliarCandidatoDGS(manuel, politicaComPCR);
  assert.equal(resComPCR.semaforo, 'vermelho');
  assert.ok(resComPCR.failedRules.some((r) => r.id === 'hosp-pcr-max'));

  // 2. Remove geocoder pin criterion -> Fernanda's geocoder warning disappears
  const fernanda = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-2')!;
  const politicaSemPin = {
    ...POLITICA_DGS_BASE,
    criterios: POLITICA_DGS_BASE.criterios.filter((c) => c.id !== 'dgs-geocoder-pin'),
  };
  const resSemPin = avaliarCandidatoDGS(fernanda, politicaSemPin);
  assert.ok(!resSemPin.pendingRules.some((r) => r.id === 'dgs-geocoder-pin'));

  // 3. Validate malformed new criterion fails validation cleanly
  assert.ok(validarNovoCriterio({ label: 'AB', parametro: 'pcr', operador: '<=' }) !== null);
  assert.equal(
    validarNovoCriterio({
      label: 'PCR máximo',
      parametro: 'pcr',
      operador: '<=',
      valorMin: 15,
    }),
    null
  );
});

test('RBAC grants Backoffice IT exclusively to Informática Hospitalar and prevents IT from editing clinical criteria', () => {
  const enfermeira = PERFIS_PILOTO.find((p) => p.role === 'enfermeiro_uhd')!;
  const medico = PERFIS_PILOTO.find((p) => p.role === 'medico_uhd')!;
  const direcao = PERFIS_PILOTO.find((p) => p.role === 'direcao_clinica')!;
  const itAdmin = PERFIS_PILOTO.find((p) => p.role === 'informatica_it')!;

  assert.equal(podeAcederBackofficeIT(enfermeira), false);
  assert.equal(podeAcederBackofficeIT(medico), false);
  assert.equal(podeAcederBackofficeIT(direcao), false);
  assert.equal(podeAcederBackofficeIT(itAdmin), true);

  // Separation of duties: IT manages integrations/HL7, not clinical eligibility thresholds
  assert.equal(podeEditarPoliticaElegibilidade(itAdmin), false);
  const negadoIT = aplicarAlteracaoPolitica(
    POLITICA_DGS_BASE,
    POLITICA_DGS_BASE,
    itAdmin,
    'Tentativa IT'
  );
  assert.equal(negadoIT.ok, false);

  assert.equal(validarConfiguracaoIT(CONFIG_INTEGRACAO_IT_BASE), null);
  assert.ok(
    validarConfiguracaoIT({ ...CONFIG_INTEGRACAO_IT_BASE, raioGeofenceMetros: 20 }) !== null
  );
});

test('Active Directory authentication validates credentials and maps AD Security Groups to RBAC roles', () => {
  // Rejects empty identifier or short password
  assert.equal(autenticarUtilizadorAD('', '1234').ok, false);
  assert.equal(autenticarUtilizadorAD('sofia.antunes', '12').ok, false);
  assert.equal(autenticarUtilizadorAD('utilizador.inexistente', '1234').ok, false);

  // Resolves clinical nurse via UPN
  const enf = autenticarUtilizadorAD('sofia.antunes@ulsas.min-saude.pt', 'demo-ad-pass');
  assert.equal(enf.ok, true);
  if (enf.ok) {
    assert.equal(enf.sessao.perfil.role, 'enfermeiro_uhd');
    assert.equal(enf.sessao.perfil.podeEditarPolitica, false);
    assert.equal(enf.sessao.perfil.podeAcederBackoffice, false);
  }

  // Resolves Clinical Director via sAMAccountName
  const dir = autenticarUtilizadorAD('ULSAS\\helena.vasconcelos', 'demo-ad-pass');
  assert.equal(dir.ok, true);
  if (dir.ok) {
    assert.equal(dir.sessao.perfil.role, 'direcao_clinica');
    assert.equal(dir.sessao.perfil.podeEditarPolitica, true);
    assert.equal(dir.sessao.perfil.podeAcederBackoffice, false);
  }

  // Resolves IT via mecanographic number or SSO
  const it = autenticarUtilizadorAD('50211', '', 'AD_SSO_OIDC');
  assert.equal(it.ok, true);
  if (it.ok) {
    assert.equal(it.sessao.perfil.role, 'informatica_it');
    assert.equal(it.sessao.perfil.podeAcederBackoffice, true);
    assert.equal(it.sessao.perfil.podeEditarPolitica, false);
  }

  // Denies users with no authorized UHD AD security groups
  const semGrupo = resolverRBACPorGruposAD(['CN=Hospital_Geral,DC=ulsas,DC=local']);
  assert.equal(semGrupo.autorizado, false);

  const grupoDir = resolverRBACPorGruposAD([GRUPOS_AD_RBAC.direcaoClinica]);
  assert.equal(grupoDir.autorizado, true);
  assert.equal(grupoDir.podeEditarPolitica, true);
});

test('HFF Visit Monitoring enforces conditional P1-P4 rule, time order, and 1500-char limit', () => {
  const enfermeira = PERFIS_PILOTO.find((p) => p.role === 'enfermeiro_uhd')!;
  const ep = SEED_EPISODIOS_UHD[0];
  const eq = SEED_EQUIPAS[0];

  // Telefónica por iniciativa utente/família exige P1-P4
  const rascunhoTel = gerarRascunhoMonitorizacao({
    contexto: 'camas_virtuais',
    episodio: ep,
    perfilAtivo: enfermeira,
    equipaTurno: eq,
  });
  rascunhoTel.telefonica.origem = 'iniciativa_utente_familia';
  rascunhoTel.telefonica.nivelPrevencao = '';
  const invalidoSemNivel = validarRascunhoMonitorizacao(rascunhoTel);
  assert.equal(invalidoSemNivel.valido, false);
  assert.ok(invalidoSemNivel.errosPorCampo['telefonica.nivelPrevencao']);

  // Mesma chamada mas por iniciativa equipa UHD -> P1-P4 é opcional e passa
  rascunhoTel.telefonica.origem = 'iniciativa_equipa_uhd';
  const validoEquipa = validarRascunhoMonitorizacao(rascunhoTel);
  assert.equal(validoEquipa.valido, true);

  // Presencial com saída anterior à chegada deve falhar
  const rascunhoPres = gerarRascunhoMonitorizacao({
    contexto: 'terreno',
    episodio: { ...ep, checkInAt: '10:30' },
    perfilAtivo: enfermeira,
    equipaTurno: eq,
  });
  rascunhoPres.presencial.chegadaData = '2026-12-11';
  rascunhoPres.presencial.chegadaHora = '10:30';
  rascunhoPres.presencial.saidaData = '2026-12-11';
  rascunhoPres.presencial.saidaHora = '09:45';
  const invalidoHora = validarRascunhoMonitorizacao(rascunhoPres);
  assert.equal(invalidoHora.valido, false);
  assert.ok(invalidoHora.errosPorCampo['presencial.saida']);

  // Corrigir saída e exceder 1500 caracteres
  rascunhoPres.presencial.saidaHora = '11:05';
  rascunhoPres.observacoes = 'A'.repeat(1501);
  assert.equal(validarRascunhoMonitorizacao(rascunhoPres).valido, false);

  rascunhoPres.observacoes = 'Visita concluída sem intercorrências.';
  assert.equal(validarRascunhoMonitorizacao(rascunhoPres).valido, true);
});

test('Visit Monitoring pre-filling infers travel bands, singular vs conjunta team, and AD mecanographic numbers', () => {
  assert.equal(mapearMinutosParaEscalaoDeslocacao(12), '10_15');
  assert.equal(mapearMinutosParaEscalaoDeslocacao(18), '15_20');
  assert.equal(mapearMinutosParaEscalaoDeslocacao(27), '20_30');
  assert.equal(mapearMinutosParaEscalaoDeslocacao(39), '30_60');

  const soEnfermagem = criarEquipaSlotsVazia();
  soEnfermagem.enf_1 = { nome: 'Enf.ª Sofia Antunes', numeroMecanografico: '41820' };
  soEnfermagem.enf_2 = { nome: 'Enf.º Rui Carvalho', numeroMecanografico: '42108' };
  assert.equal(inferirTipoEquipaAvaliacao(soEnfermagem), 'singular');

  const multidisciplinar = {
    ...soEnfermagem,
    medico_1: { nome: 'Dr. Tiago Mendes', numeroMecanografico: '30914' },
  };
  assert.equal(inferirTipoEquipaAvaliacao(multidisciplinar), 'conjunta');

  const enfermeira = PERFIS_PILOTO.find((p) => p.role === 'enfermeiro_uhd')!;
  const rascunhoTerreno = gerarRascunhoMonitorizacao({
    contexto: 'terreno',
    episodio: { ...SEED_EPISODIOS_UHD[0], checkInAt: '09:15', checkInModo: 'gps_geofence' },
    perfilAtivo: enfermeira,
    equipaTurno: SEED_EQUIPAS[0], // Equipa A tem Enf.ª Sofia + Dr. Tiago
  });
  assert.equal(rascunhoTerreno.incluiPresencial, true);
  assert.equal(rascunhoTerreno.presencial.chegadaHora, '09:15');
  assert.equal(rascunhoTerreno.presencial.tipoEquipa, 'conjunta');
  assert.equal(rascunhoTerreno.presencial.equipa.enf_1.numeroMecanografico, '41820');
  assert.equal(rascunhoTerreno.presencial.equipa.medico_1.numeroMecanografico, '30914');
});

test('P2 and P4 phone escalations recommend competent teams and feed management KPIs accurately', () => {
  const ep = SEED_EPISODIOS_UHD[0];
  const baseRegisto = {
    id: 'mon-test-p4',
    episodioId: ep.id,
    nomeDoente: ep.nome,
    registadoEm: 'Hoje 11:00',
    contextoOrigem: 'camas_virtuais' as const,
    autorNome: 'Enf.ª Sofia Antunes',
    autorNumeroMecanografico: '41820',
    criadoOffline: false,
    sincronizado: true,
    incluiPresencial: false,
    incluiTelefonica: true,
    observacoes: 'Agravação de dispneia ao esforço; requer avaliação médica.',
  };

  // P1 não gera visita não programada
  const p1 = avaliarEscalonamentoP2P4(
    {
      ...baseRegisto,
      telefonica: {
        origem: 'iniciativa_utente_familia',
        dataAvaliacao: '2026-12-11',
        horaAvaliacao: '11:00',
        nivelPrevencao: 'P1',
        tipoEquipa: 'singular',
        equipa: criarEquipaSlotsVazia(),
      },
    },
    ep,
    SEED_EQUIPAS
  );
  assert.equal(p1, null);

  // P4 exige médico e recomenda uma equipa ativa com competência médica
  const p4 = avaliarEscalonamentoP2P4(
    {
      ...baseRegisto,
      telefonica: {
        origem: 'iniciativa_utente_familia',
        dataAvaliacao: '2026-12-11',
        horaAvaliacao: '11:00',
        nivelPrevencao: 'P4',
        tipoEquipa: 'singular',
        equipa: criarEquipaSlotsVazia(),
      },
    },
    ep,
    SEED_EQUIPAS
  );
  assert.ok(p4 !== null);
  assert.equal(p4.nivelPrevencao, 'P4');
  assert.equal(p4.competenciaRequerida, 'medico');
  const eqSugerida = SEED_EQUIPAS.find((e) => e.id === p4.equipaSugeridaId);
  assert.ok(eqSugerida?.competencias.includes('medico'));

  const kpis = calcularMetricasMonitorizacao(SEED_MONITORIZACOES_INICIAIS, [p4]);
  assert.equal(kpis.totalRegistos, SEED_MONITORIZACOES_INICIAIS.length);
  assert.equal(kpis.contagemPrevencao.P1, 1);
  assert.equal(kpis.contagemPrevencao.P2, 1);
  assert.equal(kpis.contagemPrevencao.P3, 1);
  assert.equal(kpis.taxaResolucaoTelefonicaPct, 67);
  assert.equal(kpis.pedidosNaoProgramadosPendentes, 1);
});

test('Session Timeout policy resolves 30m clinical, 15m Backoffice IT, and 15m Modo Terreno PIN', () => {
  const enfermeira = PERFIS_PILOTO.find((p) => p.role === 'enfermeiro_uhd')!;
  const direcao = PERFIS_PILOTO.find((p) => p.role === 'direcao_clinica')!;
  const itAdmin = PERFIS_PILOTO.find((p) => p.role === 'informatica_it')!;

  const polClinica = resolverPoliticaTimeoutAtiva(enfermeira, false, CONFIG_INTEGRACAO_IT_BASE);
  assert.equal(polClinica.limiteMinutos, 30);
  assert.equal(polClinica.avisoSegundos, 60);
  assert.equal(polClinica.metodoDesbloqueio, 'ad_reauth');

  const polDirecao = resolverPoliticaTimeoutAtiva(direcao, false, CONFIG_INTEGRACAO_IT_BASE);
  assert.equal(polDirecao.limiteMinutos, 30);
  assert.equal(polDirecao.metodoDesbloqueio, 'ad_reauth');

  const polIT = resolverPoliticaTimeoutAtiva(itAdmin, false, CONFIG_INTEGRACAO_IT_BASE);
  assert.equal(polIT.limiteMinutos, 15);
  assert.equal(polIT.metodoDesbloqueio, 'ad_reauth');
  assert.equal(polIT.motivoInatividade, 'inatividade_it');

  const polTerreno = resolverPoliticaTimeoutAtiva(enfermeira, true, CONFIG_INTEGRACAO_IT_BASE);
  assert.equal(polTerreno.limiteMinutos, 15);
  assert.equal(polTerreno.metodoDesbloqueio, 'pin_terreno');
  assert.equal(polTerreno.motivoInatividade, 'inatividade_terreno');
});

test('Session Timeout state machine transitions ativa -> aviso (60s) -> bloqueada across real timestamps', () => {
  const enfermeira = PERFIS_PILOTO.find((p) => p.role === 'enfermeiro_uhd')!;
  const pol = resolverPoliticaTimeoutAtiva(enfermeira, false, CONFIG_INTEGRACAO_IT_BASE);
  const t0 = 1_700_000_000_000;

  // 10 minutes elapsed -> still ativa (20m remaining)
  const sAtiva = avaliarEstadoInatividade(t0, t0 + 10 * 60_000, pol);
  assert.equal(sAtiva.estado, 'ativa');
  assert.equal(sAtiva.segundosRestantes, 1200);

  // 29 min 05 sec elapsed -> aviso (55s remaining)
  const sAviso = avaliarEstadoInatividade(t0, t0 + 29 * 60_000 + 5_000, pol);
  assert.equal(sAviso.estado, 'aviso');
  assert.equal(sAviso.segundosRestantes, 55);
  assert.equal(formatarContagemRegressiva(sAviso.segundosRestantes), '00:55');

  // Sleeping tab wakes up 45 min later -> straight to bloqueada
  const sBloqueada = avaliarEstadoInatividade(t0, t0 + 45 * 60_000, pol);
  assert.equal(sBloqueada.estado, 'bloqueada');
  assert.equal(sBloqueada.segundosRestantes, 0);
});

test('Session Timeout IT bounds validation and PIN/AD unlock validation enforce safe constraints', () => {
  const enfermeira = PERFIS_PILOTO.find((p) => p.role === 'enfermeiro_uhd')!;

  assert.equal(validarConfiguracaoIT(CONFIG_INTEGRACAO_IT_BASE), null);
  assert.ok(
    validarPoliticaTimeoutIT({
      ...CONFIG_INTEGRACAO_IT_BASE,
      timeoutClinicoMinutos: 2,
    }) !== null
  );
  assert.ok(
    validarPoliticaTimeoutIT({
      ...CONFIG_INTEGRACAO_IT_BASE,
      timeoutBackofficeITMinutos: 90,
    }) !== null
  );
  assert.ok(
    validarPoliticaTimeoutIT({
      ...CONFIG_INTEGRACAO_IT_BASE,
      avisoPreTimeoutSegundos: 5,
    }) !== null
  );

  // PIN pessoal: recusa formatos errados e os óbvios, incluindo o antigo PIN comum do piloto
  for (const mau of ['', '12', '1234567', '12a4', ' 4821', '0000', '999999', '1234', '4321', '456789', '7890', '2026']) {
    assert.notEqual(motivoPinRecusado(mau), null, mau);
  }
  for (const bom of ['4821', '1357', '90210', '204867']) assert.equal(motivoPinRecusado(bom), null, bom);

  // AD re-authentication validation
  assert.equal(validarReautenticacaoSessao(enfermeira, '12', 'AD_CREDENCIAL_DOMINIO').ok, false);
  assert.equal(
    validarReautenticacaoSessao(enfermeira, 'Hff2026!', 'AD_CREDENCIAL_DOMINIO').ok,
    true
  );
  assert.equal(validarReautenticacaoSessao(enfermeira, '', 'AD_SSO_OIDC').ok, true);
});

test('HFF hospital geofence distinguishes field route vs hospital perimeter and respects custom IT radius', () => {
  const emRota = avaliarProximidadeHospitalHFF(COORDS_CENARIOS_TERRENO.em_rota_amadora, 250);
  assert.equal(emRota.dentroPerimetroHFF, false);
  assert.ok(emRota.distanciaMetros > 3000);
  assert.ok(emRota.distanciaFormatada.includes('km'));

  const parqueHFF = avaliarProximidadeHospitalHFF(COORDS_CENARIOS_TERRENO.parque_hff, 250);
  assert.equal(parqueHFF.dentroPerimetroHFF, true);
  assert.ok(parqueHFF.distanciaMetros > 80 && parqueHFF.distanciaMetros < 180);
  assert.ok(parqueHFF.distanciaFormatada.endsWith(' m'));

  // Tighter IT geofence radius (100m) excludes parking lot (~113m) while including interior (~14m)
  const parqueRaioCurto = avaliarProximidadeHospitalHFF(COORDS_CENARIOS_TERRENO.parque_hff, 100);
  assert.equal(parqueRaioCurto.dentroPerimetroHFF, false);

  const interiorRaioCurto = avaliarProximidadeHospitalHFF(
    COORDS_CENARIOS_TERRENO.interior_hff,
    100
  );
  assert.equal(interiorRaioCurto.dentroPerimetroHFF, true);
});

test('Hybrid hospital sync decision triggers GPS alert at HFF perimeter, auto-syncs on HFF Wi-Fi, and pauses when locked or disabled', () => {
  const cfg = CONFIG_INTEGRACAO_IT_BASE;

  // Empty queue -> sincronizado
  const semPendentes = avaliarDecisaoSincronizacaoHibrida({
    estadoRede: '4g_rua',
    coordsDispositivo: COORDS_CENARIOS_TERRENO.parque_hff,
    pendentesCount: 0,
    sessaoBloqueada: false,
    config: cfg,
  });
  assert.equal(semPendentes.decisao, 'sincronizado');
  assert.equal(semPendentes.deveDispararAutoSync, false);
  assert.equal(semPendentes.deveMostrarAvisoGeofence, false);

  // In route on 4G with pending records -> aguardar_rede_hff
  const emRota = avaliarDecisaoSincronizacaoHibrida({
    estadoRede: '4g_rua',
    coordsDispositivo: COORDS_CENARIOS_TERRENO.em_rota_amadora,
    pendentesCount: 2,
    sessaoBloqueada: false,
    config: cfg,
  });
  assert.equal(emRota.decisao, 'aguardar_rede_hff');
  assert.equal(emRota.deveMostrarAvisoGeofence, false);

  // Arrived at HFF GPS perimeter on 4G/offline with pending records -> aviso_geofence_hff
  const chegadaGPS = avaliarDecisaoSincronizacaoHibrida({
    estadoRede: '4g_rua',
    coordsDispositivo: COORDS_CENARIOS_TERRENO.parque_hff,
    pendentesCount: 2,
    sessaoBloqueada: false,
    config: cfg,
  });
  assert.equal(chegadaGPS.decisao, 'aviso_geofence_hff');
  assert.equal(chegadaGPS.deveMostrarAvisoGeofence, true);
  assert.equal(chegadaGPS.deveDispararAutoSync, false);

  // Connected to HFF internal network -> auto_sync_rede_hff
  const redeHFF = avaliarDecisaoSincronizacaoHibrida({
    estadoRede: 'rede_hospital_hff',
    coordsDispositivo: COORDS_CENARIOS_TERRENO.interior_hff,
    pendentesCount: 2,
    sessaoBloqueada: false,
    config: cfg,
  });
  assert.equal(redeHFF.decisao, 'auto_sync_rede_hff');
  assert.equal(redeHFF.deveDispararAutoSync, true);

  // Paused safely when RGPD lock screen is active
  const bloqueada = avaliarDecisaoSincronizacaoHibrida({
    estadoRede: 'rede_hospital_hff',
    coordsDispositivo: COORDS_CENARIOS_TERRENO.interior_hff,
    pendentesCount: 2,
    sessaoBloqueada: true,
    config: cfg,
  });
  assert.equal(bloqueada.decisao, 'rede_hff_manual');
  assert.equal(bloqueada.deveDispararAutoSync, false);

  // Respects IT toggle disabling automatic sync
  const autoSyncDesligado = avaliarDecisaoSincronizacaoHibrida({
    estadoRede: 'rede_hospital_hff',
    coordsDispositivo: COORDS_CENARIOS_TERRENO.interior_hff,
    pendentesCount: 2,
    sessaoBloqueada: false,
    config: { ...cfg, sincronizacaoAutomaticaRedeHFF: false },
  });
  assert.equal(autoSyncDesligado.decisao, 'rede_hff_manual');
  assert.equal(autoSyncDesligado.deveDispararAutoSync, false);
});

test('IT hospital sync config validation enforces valid http/https health endpoint, radius, and interval bounds', () => {
  assert.equal(validarConfiguracaoSyncHFF(CONFIG_INTEGRACAO_IT_BASE), null);
  assert.equal(validarConfiguracaoIT(CONFIG_INTEGRACAO_IT_BASE), null);

  assert.ok(
    validarConfiguracaoSyncHFF({
      ...CONFIG_INTEGRACAO_IT_BASE,
      endpointHealthRedeHFF: 'ftp://uhd-api.ulsas.local/health',
    }) !== null
  );
  assert.ok(
    validarConfiguracaoSyncHFF({
      ...CONFIG_INTEGRACAO_IT_BASE,
      endpointHealthRedeHFF: 'not-a-valid-url',
    }) !== null
  );
  assert.ok(
    validarConfiguracaoSyncHFF({
      ...CONFIG_INTEGRACAO_IT_BASE,
      raioGeofenceHospitalMetros: 50,
    }) !== null
  );
  assert.ok(
    validarConfiguracaoSyncHFF({
      ...CONFIG_INTEGRACAO_IT_BASE,
      raioGeofenceHospitalMetros: 1500,
    }) !== null
  );
  assert.ok(
    validarConfiguracaoSyncHFF({
      ...CONFIG_INTEGRACAO_IT_BASE,
      intervaloCheckRedeSegundos: 5,
    }) !== null
  );
  assert.ok(
    validarConfiguracaoIT({
      ...CONFIG_INTEGRACAO_IT_BASE,
      intervaloCheckRedeSegundos: 500,
    }) !== null
  );
});

test('Avaliação UHD pre-fills decomposed address, DGS clinical stability, AD evaluator, and Reavaliação inheritance', () => {
  const manuel = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-1')!;
  const decManuel = avaliarCandidatoDGS(manuel, POLITICA_DGS_BASE);
  const enfermeira = PERFIS_PILOTO.find((p) => p.role === 'enfermeiro_uhd')!;
  const medico = PERFIS_PILOTO.find((p) => p.role === 'medico_uhd')!;

  const morada = decomporMoradaInternamento(manuel);
  assert.equal(morada.ruaAvTravessa, 'Av. dos Bons Amigos');
  assert.equal(morada.numeroAndar, '54 4º Esq');
  assert.ok(morada.freguesiaLocalidadeCP.includes('2735-078'));

  const rascunho1 = gerarRascunhoAvaliacaoUHD({
    candidato: manuel,
    decisaoDGS: decManuel,
    perfilAtivo: enfermeira,
    vagasDisponiveis: 4,
    hojeISO: '2026-12-11',
  });
  assert.equal(rascunho1.tipoAvaliacao, 'primeira_avaliacao');
  assert.equal(rascunho1.admissaoUHD, 'sim');
  // Nada do que é decisão de quem avalia vem respondido.
  assert.equal(rascunho1.estabilidadeClinica, '');
  assert.equal(rascunho1.dataConsentimentoInformado, '');
  assert.equal(rascunho1.terapeuticaDisponivel, '');
  assert.equal(rascunho1.avaliadorEnfermeiro.nome, enfermeira.nome);
  assert.equal(rascunho1.avaliadorEnfermeiro.numeroMecanografico, enfermeira.numeroMecanografico);
  assert.equal(rascunho1.avaliadorMedico.nome, '');

  // Previous evaluation persisted -> Reavaliação inherits reference point & caregiver, and populates Médico AD
  rascunho1.pontoReferencia = 'Frente à Farmácia do Cacém';
  rascunho1.cuidadorNome = 'Ana Ribeiro';
  rascunho1.cuidadorParentesco = 'filho_a';
  rascunho1.cuidadorTelemovel = '916 204 511';
  const regAnterior = construirRegistoAvaliacaoUHD({
    candidato: manuel,
    rascunho: rascunho1,
    decisaoDGS: decManuel,
    perfilAtivo: enfermeira,
    registadoEm: 'Hoje 09:30',
  });

  const reav = gerarRascunhoAvaliacaoUHD({
    candidato: manuel,
    decisaoDGS: decManuel,
    perfilAtivo: medico,
    avaliacaoAnterior: regAnterior,
    vagasDisponiveis: 4,
    hojeISO: '2026-12-11',
  });
  assert.equal(reav.tipoAvaliacao, 'reavaliacao');
  assert.equal(reav.pontoReferencia, 'Frente à Farmácia do Cacém');
  assert.equal(reav.cuidadorNome, 'Ana Ribeiro');
  assert.equal(reav.avaliadorMedico.nome, medico.nome);
  // A outra profissão escreve-se à mão: ninguém fica indicado sem se confirmar.
  assert.equal(reav.avaliadorEnfermeiro.nome, '');
});

test('Avaliação UHD enforces exact HFF conditional rules: 9 starred fields required on Sim, optional on Não with 11 official reasons', () => {
  const sepsis = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-5')!;
  const decSepsis = avaliarCandidatoDGS(sepsis, POLITICA_DGS_BASE);
  const medico = PERFIS_PILOTO.find((p) => p.role === 'medico_uhd')!;

  const rascunho = gerarRascunhoAvaliacaoUHD({
    candidato: sepsis,
    decisaoDGS: decSepsis,
    perfilAtivo: medico,
    vagasDisponiveis: 3,
    hojeISO: '2026-12-11',
  });

  const contexto = { decisaoDGS: decSepsis, perfilAtivo: medico, hoje: '2026-12-11' };

  // For red DGS candidate, defaults to Não with criterios_clinicos suggested; clearing all 9 starred fields still validates!
  assert.equal(rascunho.admissaoUHD, 'nao');
  assert.ok(rascunho.motivosIncumprimento.includes('criterios_clinicos'));
  rascunho.condicoesHabitabilidade = '';
  rascunho.ruaAvTravessa = '';
  rascunho.numeroAndar = '';
  rascunho.freguesiaLocalidadeCP = '';
  rascunho.terapeuticaDisponivel = '';
  rascunho.mcdtsProgramados = '';
  rascunho.articulacaoOutrasEspecialidades = '';
  rascunho.dispositivosMedicosDisponiveis = '';
  rascunho.estabilidadeClinica = '';

  assert.equal(validarRascunhoAvaliacaoUHD(rascunho, 3, contexto).valido, true);

  // Removing all refusal reasons fails on Não
  rascunho.motivosIncumprimento = [];
  const semMotivos = validarRascunhoAvaliacaoUHD(rascunho, 3, contexto);
  assert.equal(semMotivos.valido, false);
  assert.ok(semMotivos.errosPorCampo.motivosIncumprimento);

  // Selecting 'outros' without text fails
  rascunho.motivosIncumprimento = ['outros'];
  rascunho.outrosMotivosTexto = '';
  const semOutrosTexto = validarRascunhoAvaliacaoUHD(rascunho, 3, contexto);
  assert.equal(semOutrosTexto.valido, false);
  assert.ok(semOutrosTexto.errosPorCampo.outrosMotivosTexto);

  // Switching to Admissão = Sim enforces the 9 starred fields + consent date + exception justification
  rascunho.admissaoUHD = 'sim';
  const simIncompleto = validarRascunhoAvaliacaoUHD(rascunho, 3, contexto);
  assert.equal(simIncompleto.valido, false);
  assert.equal(Object.keys(simIncompleto.errosPorCampo).length, 11);

  // Completing all 9 fields + Outro transport without specification fails on outroTipoTransporte
  rascunho.condicoesHabitabilidade = 'sim';
  rascunho.ruaAvTravessa = 'Rua Cidade de Praga';
  rascunho.numeroAndar = '9 1º Dto';
  rascunho.freguesiaLocalidadeCP = 'Algueirão-Mem Martins, Sintra, 2725-261';
  rascunho.terapeuticaDisponivel = 'sim';
  rascunho.mcdtsProgramados = 'sim';
  rascunho.articulacaoOutrasEspecialidades = 'sim';
  rascunho.dispositivosMedicosDisponiveis = 'sim';
  rascunho.estabilidadeClinica = 'sim';
  rascunho.dataConsentimentoInformado = '2026-12-11';
  rascunho.justificacaoExcecaoAdmissao = 'Decisão conjunta com a UCI e a família.';
  rascunho.tipoTransporte = 'outro';
  rascunho.outroTipoTransporte = '';

  const simSemOutroTransp = validarRascunhoAvaliacaoUHD(rascunho, 3, contexto);
  assert.equal(simSemOutroTransp.valido, false);
  assert.ok(simSemOutroTransp.errosPorCampo.outroTipoTransporte);

  // Zero beds blocks Admissão = Sim
  rascunho.outroTipoTransporte = 'Viatura institucional ULS';
  assert.equal(validarRascunhoAvaliacaoUHD(rascunho, 0, contexto).valido, false);
  assert.equal(validarRascunhoAvaliacaoUHD(rascunho, 3, contexto).valido, true);
});

test('11 official HFF refusal reasons support legacy migration, multi-reason KPI aggregation, and caregiver/autonomous summary', () => {
  assert.equal(ORDEM_MOTIVOS_INCUMPRIMENTO_HFF.length, 11);
  assert.equal(normalizarMotivoRecusaLegado('sem_cuidador_24h'), 'criterios_sociais');
  assert.equal(normalizarMotivoRecusaLegado('fora_isocrona'), 'criterios_geograficos');
  assert.equal(normalizarMotivoRecusaLegado('instabilidade_clinica'), 'criterios_clinicos');
  assert.equal(normalizarMotivoRecusaLegado('recusa_doente_familia'), 'voluntariedade_nao_comprovada');
  assert.equal(normalizarMotivoRecusaLegado('sem_capacidade_uhd'), 'sem_vaga_uhd');

  const kpis = calcularMetricasGestao(SEED_EPISODIOS_UHD, SEED_CANDIDATOS_SU, SEED_RECUSAS, 14.6);
  // rec-1 (criterios_sociais) + rec-2 (criterios_sociais + incapacidade_fisica_emocional) = 2 criterios_sociais & 1 incapacidade_fisica_emocional
  assert.equal(kpis.motivosContagem.criterios_sociais, 2);
  assert.equal(kpis.motivosContagem.incapacidade_fisica_emocional, 1);
  assert.equal(kpis.motivosContagem.exequibilidade_nao_garantida, 1);
  assert.equal(kpis.motivosContagem.criterios_clinicos, 1);
  assert.equal(kpis.motivosContagem.sem_vaga_uhd, 1);

  assert.equal(
    formatarResumoCuidador({
      cuidadorNaoAplicavelAutonomo: true,
      cuidadorNome: 'Ignorado',
      cuidadorParentesco: 'filho_a',
      cuidadorTelemovel: '911000000',
      cuidadorTelefone: '',
      contactoDoente: '916 204 511',
    }),
    'Doente autónomo · Tel. 916 204 511'
  );

  assert.equal(
    formatarResumoCuidador({
      cuidadorNaoAplicavelAutonomo: false,
      cuidadorNome: 'Marta Silveira',
      cuidadorParentesco: 'filho_a',
      cuidadorTelemovel: '918 440 212',
      cuidadorTelefone: '',
      contactoDoente: '918 440 210',
    }),
    'Marta Silveira (Filho(a)) · 918 440 212'
  );
});

function rascunhoElegivel(perfilAtivo = PERFIS_PILOTO[0]) {
  const candidato = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-1')!;
  const decisaoDGS = avaliarCandidatoDGS(candidato);
  const rascunho = {
    ...gerarRascunhoAvaliacaoUHD({ candidato, decisaoDGS, perfilAtivo, vagasDisponiveis: 3, hojeISO: '2026-12-11' }),
    dataConsentimentoInformado: '2026-12-11',
    terapeuticaDisponivel: 'sim' as const,
    mcdtsProgramados: 'sim' as const,
    articulacaoOutrasEspecialidades: 'sim' as const,
    dispositivosMedicosDisponiveis: 'sim' as const,
    estabilidadeClinica: 'sim',
  } satisfies RascunhoAvaliacaoUHD as RascunhoAvaliacaoUHD;
  return { candidato, decisaoDGS, rascunho };
}

test('Admissão com semáforo vermelho exige médico e justificação, e fica registada', () => {
  const candidato = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-5')!;
  const decisaoDGS = avaliarCandidatoDGS(candidato);
  assert.equal(decisaoDGS.semaforo, 'vermelho');
  // Todas as respostas favoráveis: só o semáforo impede a admissão
  const rascunho = {
    ...rascunhoElegivel().rascunho,
    justificacaoExcecaoAdmissao: 'Decisão clínica fundamentada e discutida em equipa.',
  };

  for (const perfilAtivo of PERFIS_PILOTO) {
    const autorizado = ['medico_uhd', 'direcao_clinica'].includes(perfilAtivo.role);
    const com = validarRascunhoAvaliacaoUHD(rascunho, 3, { decisaoDGS, perfilAtivo, hoje: '2026-12-11' });
    assert.equal(com.valido, autorizado, perfilAtivo.role);
    for (const justificacaoExcecaoAdmissao of ['', ' '.repeat(40), 'ok']) {
      const sem = validarRascunhoAvaliacaoUHD(
        { ...rascunho, justificacaoExcecaoAdmissao },
        3,
        { decisaoDGS, perfilAtivo, hoje: '2026-12-11' }
      );
      assert.deepEqual(Object.keys(sem.errosPorCampo), ['justificacaoExcecaoAdmissao']);
    }
  }

  const medico = PERFIS_PILOTO.find((p) => p.role === 'medico_uhd')!;
  const registo = construirRegistoAvaliacaoUHD({
    candidato,
    rascunho,
    decisaoDGS,
    perfilAtivo: medico,
    registadoEm: 'Hoje 10:00',
  });
  assert.equal(registo.excecaoAdmissao?.motivos.length, decisaoDGS.failedRules.length);
  assert.equal(registo.excecaoAdmissao?.autorizadoPorMecanografico, medico.numeroMecanografico);
  assert.equal(registo.excecaoAdmissao?.justificacao, rascunho.justificacaoExcecaoAdmissao);
});

test('Cada critério respondido Não trava a admissão por não médicos, mesmo com semáforo verde', () => {
  const { candidato, decisaoDGS, rascunho } = rascunhoElegivel();
  const contexto = { decisaoDGS, perfilAtivo: PERFIS_PILOTO[0], hoje: '2026-12-11' };
  assert.equal(decisaoDGS.semaforo, 'verde');
  assert.equal(validarRascunhoAvaliacaoUHD(rascunho, 3, contexto).valido, true);
  assert.equal(
    construirRegistoAvaliacaoUHD({ candidato, rascunho, registadoEm: 'Hoje', ...contexto })
      .excecaoAdmissao,
    undefined
  );

  for (const campo of [
    'condicoesHabitabilidade',
    'terapeuticaDisponivel',
    'mcdtsProgramados',
    'articulacaoOutrasEspecialidades',
    'dispositivosMedicosDisponiveis',
    'estabilidadeClinica',
  ] as const) {
    const res = validarRascunhoAvaliacaoUHD({ ...rascunho, [campo]: 'nao' }, 3, contexto);
    assert.ok(res.errosPorCampo.justificacaoExcecaoAdmissao, campo);
  }
});

test('Consentimento informado é obrigatório para admitir, sem exceção médica', () => {
  const medico = PERFIS_PILOTO.find((p) => p.role === 'medico_uhd')!;
  const { decisaoDGS, rascunho } = rascunhoElegivel(medico);
  const res = validarRascunhoAvaliacaoUHD(
    {
      ...rascunho,
      dataConsentimentoInformado: '',
      justificacaoExcecaoAdmissao: 'Justificação clínica suficientemente longa.',
    },
    3,
    { decisaoDGS, perfilAtivo: medico, hoje: '2026-12-11' }
  );
  assert.deepEqual(Object.keys(res.errosPorCampo), ['dataConsentimentoInformado']);
});

test('Data do consentimento informado: não pode ser posterior a hoje, nem por exceção médica', () => {
  const medico = PERFIS_PILOTO.find((p) => p.role === 'medico_uhd')!;
  const { decisaoDGS, rascunho } = rascunhoElegivel(medico);
  const contexto = { decisaoDGS, perfilAtivo: medico, hoje: '2026-12-11' };
  const erroDe = (dataConsentimentoInformado: string, extra: Partial<typeof rascunho> = {}) =>
    validarRascunhoAvaliacaoUHD({ ...rascunho, ...extra, dataConsentimentoInformado }, 3, contexto)
      .errosPorCampo.dataConsentimentoInformado;

  assert.equal(erroDe('2026-12-10'), undefined);
  assert.equal(erroDe('2026-12-11'), undefined);
  for (const futura of ['2026-12-12', '2027-01-01']) {
    assert.match(erroDe(futura) ?? '', /posterior a hoje/);
    // Recusa também na não admissão, sem decisão tomada e com justificação de exceção
    assert.match(
      erroDe(futura, { admissaoUHD: 'nao', motivosIncumprimento: ['criterios_sociais'] }) ?? '',
      /posterior a hoje/
    );
    assert.match(erroDe(futura, { admissaoUHD: '' }) ?? '', /posterior a hoje/);
    assert.match(
      erroDe(futura, {
        estabilidadeClinica: 'nao',
        justificacaoExcecaoAdmissao: 'Justificação clínica suficientemente longa.',
      }) ?? '',
      /posterior a hoje/
    );
  }
  for (const invalida of ['10/12/2026', '2026-02-30', '2026-1-5', '20261-12-01', 'ontem']) {
    assert.match(erroDe(invalida) ?? '', /não é válida/, invalida);
  }
  // Na não admissão a data continua a ser opcional
  assert.equal(
    erroDe('', { admissaoUHD: 'nao', motivosIncumprimento: ['criterios_sociais'] }),
    undefined
  );
});

test('Sinais vitais em falta ficam por validar e a estabilidade não é pré-preenchida', () => {
  const { candidato } = rascunhoElegivel();
  for (const campo of ['pas', 'fc', 'spo2', 'temp', 'lactato'] as const) {
    for (const valor of [undefined, null, Number.NaN]) {
      const semValor = {
        ...candidato,
        sinaisVitais: { ...candidato.sinaisVitais, [campo]: valor },
      } as typeof candidato;
      const decisaoDGS = avaliarCandidatoDGS(semValor);
      assert.equal(decisaoDGS.semaforo, 'amarelo', `${campo}=${valor}`);
      assert.equal(decisaoDGS.pendingRules[0].semDados, true);
      const rascunho = gerarRascunhoAvaliacaoUHD({
        candidato: semValor,
        decisaoDGS,
        perfilAtivo: PERFIS_PILOTO[0],
        vagasDisponiveis: 3,
      });
      assert.equal(rascunho.estabilidadeClinica, '');
    }
  }
});


test('calcularMetricasGestao: dias de cama só somam episódios ativos (alta_concluida não altera)', () => {
  const base = calcularMetricasGestao(SEED_EPISODIOS_UHD, SEED_CANDIDATOS_SU, SEED_RECUSAS, 14.6).diasEmCasa;
  const modelo = SEED_EPISODIOS_UHD[0]!;
  const comAlta = [...SEED_EPISODIOS_UHD, { ...modelo, id: 'ep-alta-teste', estado: 'alta_concluida' as const, diaInternamento: 200 }];
  assert.equal(calcularMetricasGestao(comAlta, SEED_CANDIDATOS_SU, SEED_RECUSAS, 14.6).diasEmCasa, base);
  const comAtivo = [...SEED_EPISODIOS_UHD, { ...modelo, id: 'ep-ativo-teste', estado: 'ativo' as const, diaInternamento: 7 }];
  assert.equal(calcularMetricasGestao(comAtivo, SEED_CANDIDATOS_SU, SEED_RECUSAS, 14.6).diasEmCasa, base + 7);
});

test('lerLocalidade: nunca supõe o concelho antigo quando a freguesia muda', () => {
  const atual = SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-1')!.moradaInternamento;
  assert.equal(lerLocalidade('Queluz, Sintra, 2745-001', atual).concelho, 'Sintra');
  assert.equal(lerLocalidade('Benfica, Lisboa', atual).concelho, 'Outro');
  assert.equal(lerLocalidade('Outra Freguesia', atual).concelho, undefined);
  assert.equal(lerLocalidade(atual.freguesia, atual).concelho, atual.concelho);
});

test('corrigirMorada: outra rua deixa a localização por confirmar; o mesmo texto não', () => {
  const atual = { ...SEED_CANDIDATOS_SU.find((c) => c.id === 'cand-1')!.moradaInternamento, pinConfirmadoManualmente: true };
  assert.equal(localizacaoFiavel(corrigirMorada(atual, { texto: atual.texto })), true);
  assert.equal(localizacaoFiavel(corrigirMorada(atual, { texto: 'Rua Completamente Diferente, 9' })), false);
});
