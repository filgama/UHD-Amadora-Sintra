import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { eq } from 'drizzle-orm';
import { dataLisboa } from '../../shared/datas';
import type { EstadoDominio } from '../../shared/estado';
import { COMANDOS } from '../../src/dominio/comandos';
import { avaliarCandidatoDGS, POLITICA_DGS_BASE } from '../../src/engine/dgsRules';
import { PERFIS_PILOTO } from '../../src/engine/policyPermissions';
import { gerarRascunhoAvaliacaoUHD } from '../../src/engine/uhdAssessment';
import type { CandidatoSU } from '../../src/types/uhd';
import { CAPACIDADE_MAX_CAMAS } from '../../shared/constantes';
import { auditoriaAcessos, comandosProcessados } from '../db/esquema';
import { estadoSeedDemo } from '../estado/seed';
import { iniciarServidorTeste, type ServidorTeste } from './testeApp';

type Pedir = (caminho: string, init?: RequestInit & { json?: unknown }) => Promise<Response>;

/** Cliente com o seu próprio cookie de sessão (vários utilizadores no mesmo servidor). */
async function cliente(s: ServidorTeste, identificador: string): Promise<Pedir> {
  let cookie = '';
  const pedir: Pedir = async (caminho, { json, ...init } = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('cookie', cookie);
    if (json !== undefined) headers.set('content-type', 'application/json');
    const r = await fetch(s.url + caminho, { ...init, headers, body: json !== undefined ? JSON.stringify(json) : init.body });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0]!;
    return r;
  };
  const r = await pedir('/api/sessao', { method: 'POST', json: { identificador, palavraPasse: 'abcd' } });
  assert.equal(r.status, 200);
  return pedir;
}

const comando = (pedir: Pedir, nome: string, entrada: unknown, idComando: string = randomUUID()) =>
  pedir(`/api/comandos/${nome}`, { method: 'POST', json: { idComando, entrada } });

const baseTerreno = () => ({ registadoEm: new Date().toISOString(), estadoRede: '4g_rua', modoAviao: false });
const vitais = (fc: number, pas = 120) => ({ pas, pad: 70, fc, spo2: 97, temp: 36.8, registadoEm: 'Agora' });

describe('POST /api/comandos/:nome', () => {
  let s: ServidorTeste;
  let enf: Pedir;
  let it_: Pedir;
  const contar = async (tabela: string) => (await s.base.pool.query(`select count(*)::int n from ${tabela}`)).rows[0].n as number;
  const estadoAtual = async (pedir: Pedir) => (await (await pedir('/api/estado')).json()) as EstadoDominio;

  before(async () => {
    s = await iniciarServidorTeste();
    enf = await cliente(s, '41820');
    it_ = await cliente(s, '50211');
  });
  after(async () => {
    await s.terminar();
  });

  it('check-out de ontem que chega hoje: não conta para hoje, fica na linha de ontem, e o reenvio não duplica', async () => {
    const antes = await estadoAtual(enf);
    const alvo = antes.episodios.find((e) => e.estado !== 'alta_concluida' && !e.visitaConcluidaHoje)!;
    const ontem = new Date(Date.now() - 24 * 3600_000);
    const entrada = {
      ...baseTerreno(),
      registadoEm: ontem.toISOString(),
      episodioId: alvo.id,
      basePrescricaoVersao: alvo.prescricao.versao,
      notaFinal: 'Saída de ontem',
    };
    const id = randomUUID();
    const r = await comando(enf, 'registarCheckOut', entrada, id);
    assert.equal(r.status, 200);
    const corpo = (await r.json()) as { estado: EstadoDominio; mensagem?: string };
    assert.match(corpo.mensagem ?? '', /ficou no dia/);
    const depois = corpo.estado.episodios.find((e) => e.id === alvo.id)!;
    assert.equal(depois.visitaConcluidaHoje, false);
    assert.equal(depois.checkOutAt, undefined);
    const linha = async () =>
      (
        await s.base.pool.query('select concluida, check_out_at from visitas where episodio_id = $1 and data = $2', [
          alvo.id,
          dataLisboa(ontem),
        ])
      ).rows;
    assert.equal((await linha()).length, 1);
    assert.equal((await linha())[0].concluida, true);
    const eventos = await contar('eventos_clinicos');
    assert.equal((await comando(enf, 'registarCheckOut', entrada, id)).status, 200);
    assert.equal(await contar('eventos_clinicos'), eventos);
    assert.equal((await linha()).length, 1);
  });

  it('admissão com semáforo vermelho: 4xx para enfermagem; médico com justificação fica gravado', async () => {
    const med = await cliente(s, '30914');
    const antes = await estadoAtual(med);
    const c = antes.candidatos.find(
      (x) => x.estadoTriagem === 'pendente' && avaliarCandidatoDGS(x, antes.politicaElegibilidade).semaforo === 'vermelho'
    )!;
    const rascunho = gerarRascunhoAvaliacaoUHD({
      candidato: c,
      decisaoDGS: avaliarCandidatoDGS(c, antes.politicaElegibilidade),
      perfilAtivo: PERFIS_PILOTO[1]!,
      vagasDisponiveis: 1,
    });
    const entrada = {
      candidatoId: c.id,
      rascunho: {
        ...rascunho,
        admissaoUHD: 'sim',
        dataConsentimentoInformado: '2026-12-11',
        condicoesHabitabilidade: 'sim',
      freguesiaLocalidadeCP: 'Amadora, 2700-001',
      terapeuticaDisponivel: 'sim',
        mcdtsProgramados: 'sim',
        articulacaoOutrasEspecialidades: 'sim',
        dispositivosMedicosDisponiveis: 'sim',
        justificacaoExcecaoAdmissao: 'Decisão clínica discutida com a UCI e a família.',
      },
    };
    const recusada = await comando(enf, 'submeterAvaliacaoUHD', entrada);
    assert.ok(recusada.status >= 400 && recusada.status < 500, String(recusada.status));
    assert.match(await recusada.text(), /Só um médico/);
    assert.equal((await estadoAtual(med)).avaliacoesUHD.length, antes.avaliacoesUHD.length);

    const aceite = await comando(med, 'submeterAvaliacaoUHD', entrada);
    assert.equal(aceite.status, 200, await aceite.clone().text());
    const registo = (await estadoAtual(med)).avaliacoesUHD.find((a) => a.candidatoId === c.id)!;
    assert.equal(registo.excecaoAdmissao?.autorizadoPorMecanografico, '30914');
    assert.equal(registo.excecaoAdmissao?.justificacao, entrada.rascunho.justificacaoExcecaoAdmissao);
  });

  it('todos os comandos edicao_registo declaram versaoAtual', () => {
    for (const c of Object.values(COMANDOS)) {
      if (c.tipo === 'edicao_registo') assert.equal(typeof c.versaoAtual, 'function', c.nome);
    }
  });

  it('sem sessão devolve 401', async () => {
    const r = await fetch(`${s.url}/api/comandos/registarSinaisVitais`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idComando: randomUUID(), entrada: {} }),
    });
    assert.equal(r.status, 401);
  });

  it('registarSinaisVitais como enfermeiro → 200, estado devolvido, GET /api/estado mostra os sinais e audita', async () => {
    const antes = await contar('sinais_vitais');
    const r = await comando(enf, 'registarSinaisVitais', { ...baseTerreno(), episodioId: 'ep-3', vitais: vitais(77) });
    assert.equal(r.status, 200);
    const corpo = await r.json();
    assert.equal(corpo.estado.episodios.find((e: { id: string }) => e.id === 'ep-3').sinaisVitaisAtuais.fc, 77);
    const estado = await estadoAtual(enf);
    assert.equal(estado.episodios.find((e) => e.id === 'ep-3')!.sinaisVitaisAtuais.fc, 77);
    assert.equal(await contar('sinais_vitais'), antes + 1);
    const audit = await s.base.db.select().from(auditoriaAcessos).where(eq(auditoriaAcessos.acao, 'comando:registarSinaisVitais'));
    assert.ok(audit.some((l) => l.entidadeId === 'ep-3' && l.utilizadorId === 'usr-enf'));
  });

  it('registarSinaisVitais num episódio com alta → 409 e data_alta/estado ficam intactos', async () => {
    const lerEp = async () => (await s.base.pool.query(`select estado, data_alta::text d from episodios_uhd where id = 'hist-ep-000'`)).rows[0];
    const antes = await lerEp();
    assert.equal(antes.estado, 'alta_concluida');
    assert.ok(antes.d);
    const sinais = await contar('sinais_vitais');
    const r = await comando(enf, 'registarSinaisVitais', { ...baseTerreno(), episodioId: 'hist-ep-000', vitais: vitais(80) });
    assert.equal(r.status, 409);
    assert.deepEqual(await lerEp(), antes);
    assert.equal(await contar('sinais_vitais'), sinais);
  });

  it('registarAlta: IT → 403; alta grava data_alta; repetida → 409 com a mensagem', async () => {
    const lerEp = async () =>
      (await s.base.pool.query(`select estado, data_alta::text d, alta_registada_por_id por from episodios_uhd where id = 'ep-2'`)).rows[0];
    const data = dataLisboa(new Date());
    const entrada = { episodioId: 'ep-2', data, tipoFecho: 'alta_clinica', destino: 'csp' };
    const proibido = await comando(it_, 'registarAlta', entrada);
    assert.equal(proibido.status, 403);
    assert.equal((await lerEp()).d, null);
    assert.equal((await comando(enf, 'registarAlta', entrada)).status, 200);
    assert.deepEqual(await lerEp(), { estado: 'alta_concluida', d: data, por: 'usr-enf' });
    const repetida = await comando(enf, 'registarAlta', entrada);
    assert.equal(repetida.status, 409);
    assert.deepEqual(await repetida.json(), { erro: 'conflito', mensagem: 'Este episódio já teve alta.' });
    assert.equal((await comando(enf, 'anularAlta', { episodioId: 'ep-2' })).status, 200);
    assert.deepEqual(await lerEp(), { estado: 'ativo', d: null, por: null });
  });

  it('mesmo idComando repetido → 200 e só 1 linha nova em sinais_vitais', async () => {
    const id = randomUUID();
    const entrada = { ...baseTerreno(), episodioId: 'ep-4', vitais: vitais(81) };
    const antes = await contar('sinais_vitais');
    const eventosAntes = await contar('eventos_clinicos');
    const r1 = await comando(enf, 'registarSinaisVitais', entrada, id);
    const r2 = await comando(enf, 'registarSinaisVitais', entrada, id);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    const corpo2 = await r2.json();
    assert.equal(corpo2.estado.episodios.find((e: { id: string }) => e.id === 'ep-4').sinaisVitaisAtuais.fc, 81);
    assert.equal(await contar('sinais_vitais'), antes + 1);
    // Os sinais repetidos não geram linha nova por si; o evento clínico prova que não houve reexecução.
    assert.equal(await contar('eventos_clinicos'), eventosAntes + 1);
  });

  it('mesmo idComando enviado em simultâneo → exatamente uma execução', async () => {
    const id = randomUUID();
    const entrada = { ...baseTerreno(), episodioId: 'ep-6', vitais: vitais(83) };
    const sinaisAntes = await contar('sinais_vitais');
    const eventosAntes = await contar('eventos_clinicos');
    const rs = await Promise.all([1, 2, 3].map(() => comando(enf, 'registarSinaisVitais', entrada, id)));
    assert.deepEqual(rs.map((r) => r.status), [200, 200, 200]);
    assert.equal(await contar('sinais_vitais'), sinaisAntes + 1);
    assert.equal(await contar('eventos_clinicos'), eventosAntes + 1);
    const linhas = await s.base.db.select().from(comandosProcessados).where(eq(comandosProcessados.idComando, id));
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0]!.utilizadorId, 'usr-enf');
    assert.equal(linhas[0]!.nome, 'registarSinaisVitais');
  });

  it('idComando de outro utilizador → 409 sem executar', async () => {
    const med = await cliente(s, '30914');
    const id = randomUUID();
    assert.equal((await comando(enf, 'registarSinaisVitais', { ...baseTerreno(), episodioId: 'ep-3', vitais: vitais(70) }, id)).status, 200);
    const antes = await contar('sinais_vitais');
    const r = await comando(med, 'registarSinaisVitais', { ...baseTerreno(), episodioId: 'ep-3', vitais: vitais(71) }, id);
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { erro: 'id_comando_reutilizado' });
    assert.equal(await contar('sinais_vitais'), antes);
  });

  it('perfil informatica_it a registarSinaisVitais → 403, nada gravado', async () => {
    const antes = await contar('sinais_vitais');
    const r = await comando(it_, 'registarSinaisVitais', { ...baseTerreno(), episodioId: 'ep-3', vitais: vitais(90) });
    assert.equal(r.status, 403);
    assert.deepEqual(await r.json(), { erro: 'proibido' });
    assert.equal(await contar('sinais_vitais'), antes);
    assert.equal(await contar('comandos_processados where utilizador_id = \'usr-it\''), 0);
  });

  it('comando desconhecido → 404 (incluindo nomes do protótipo)', async () => {
    for (const nome of ['naoExiste', 'toString', '__proto__']) {
      const r = await comando(enf, nome, {});
      assert.equal(r.status, 404, nome);
      assert.deepEqual(await r.json(), { erro: 'comando_desconhecido' });
    }
  });

  it('entrada inválida (zod) → 400 com detalhes; idComando não-uuid → 400', async () => {
    const r = await comando(enf, 'registarSinaisVitais', { episodioId: 'ep-3' });
    assert.equal(r.status, 400);
    const corpo = await r.json();
    assert.equal(corpo.erro, 'pedido_invalido');
    assert.ok(Array.isArray(corpo.detalhes) && corpo.detalhes.length > 0);
    assert.ok(!JSON.stringify(corpo).includes('stack'));
    const r2 = await comando(enf, 'registarSinaisVitais', { ...baseTerreno(), episodioId: 'ep-3', vitais: vitais(70) }, 'abc');
    assert.equal(r2.status, 400);
    assert.equal((await r2.json()).erro, 'pedido_invalido');
  });

  it('ErroComando nao_encontrado → 404 com mensagem', async () => {
    const r = await comando(enf, 'registarCheckIn', { ...baseTerreno(), episodioId: 'ep-nao-existe', modo: 'gps_geofence', distanciaMetros: 10 });
    assert.equal(r.status, 404);
    const corpo = await r.json();
    assert.equal(corpo.erro, 'nao_encontrado');
    assert.match(corpo.mensagem, /não encontrado/);
  });

  it('violação de CHECK do PostgreSQL → 400, nada gravado', async () => {
    // Os limites do zod e da base são os mesmos: uma restrição só deste teste faz a base recusar.
    await s.base.pool.query('alter table sinais_vitais add constraint so_teste check (fc <> 71) not valid');
    const antes = await contar('sinais_vitais');
    const eventosAntes = await contar('eventos_clinicos');
    const r = await comando(enf, 'registarSinaisVitais', { ...baseTerreno(), episodioId: 'ep-3', vitais: vitais(71) });
    await s.base.pool.query('alter table sinais_vitais drop constraint so_teste');
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { erro: 'restricao_violada' });
    assert.equal(await contar('sinais_vitais'), antes);
    assert.equal(await contar('eventos_clinicos'), eventosAntes);
  });

  // O brief pedia "sem data de transferência", mas o domínio trata essa data como opcional (validarRascunhoAvaliacaoUHD
  // não a exige; App.tsx grava `|| undefined` e o histórico mostra "Hoje"). Usa-se um campo que o domínio exige.
  it('submeterAvaliacaoUHD com admissão "sim" e sem condições de habitabilidade → 400 (ErroComando invalido)', async () => {
    const estado = await estadoAtual(enf);
    const c = estado.candidatos.find((x) => x.estadoTriagem === 'pendente') as CandidatoSU;
    assert.ok(c);
    const base = gerarRascunhoAvaliacaoUHD({
      candidato: c,
      decisaoDGS: avaliarCandidatoDGS(c, POLITICA_DGS_BASE),
      perfilAtivo: PERFIS_PILOTO[1],
    } as never);
    const rascunho = {
      ...base,
      tipoAvaliacao: 'primeira_avaliacao',
      admissaoUHD: 'sim',
      dataConsentimentoInformado: '2026-12-11',
      contactoDoente: '912345678',
      cuidadorNaoAplicavelAutonomo: true,
      condicoesHabitabilidade: '',
      ruaAvTravessa: 'Rua Teste',
      numeroAndar: '12 2º Esq',
        terapeuticaDisponivel: 'sim',
      mcdtsProgramados: 'sim',
      articulacaoOutrasEspecialidades: 'sim',
      dispositivosMedicosDisponiveis: 'sim',
      estabilidadeClinica: 'sim',
      dataTransferenciaPrevista: '2026-12-12',
      tipoTransporte: 'ambulancia_sentado',
      motivosIncumprimento: [],
    };
    const antes = await contar('avaliacoes_uhd');
    const r = await comando(enf, 'submeterAvaliacaoUHD', { candidatoId: c.id, rascunho });
    assert.equal(r.status, 400);
    const corpo = await r.json();
    assert.equal(corpo.erro, 'invalido');
    assert.match(corpo.mensagem, /habitabilidade/);
    assert.equal(await contar('avaliacoes_uhd'), antes);
  });

  it('atualizarCandidato: versão atual → 200 com versao incrementada; versão antiga → 409', async () => {
    const estado = await estadoAtual(enf);
    const c = estado.candidatos[0]!;
    const v = c.versao!;
    const r = await comando(enf, 'atualizarCandidato', { id: c.id, versao: v, validacao: { observacoes: 'nota nova' } });
    assert.equal(r.status, 200);
    const depois = (await r.json()).estado.candidatos.find((x: CandidatoSU) => x.id === c.id);
    assert.equal(depois.versao, v + 1);
    assert.equal(depois.validacao.observacoes, 'nota nova');
    const antes = await contar('auditoria_acessos where acao = \'comando:atualizarCandidato\'');
    const r2 = await comando(enf, 'atualizarCandidato', { id: c.id, versao: v, validacao: { observacoes: 'outra' } });
    assert.equal(r2.status, 409);
    assert.deepEqual(await r2.json(), { erro: 'conflito_versao' });
    assert.equal(await contar('auditoria_acessos where acao = \'comando:atualizarCandidato\''), antes);
  });

  it('atualizarCandidato com validacao malformada → 400, nada gravado', async () => {
    const c = (await estadoAtual(enf)).candidatos[0]!;
    for (const validacao of ['x', { cuidador24h: 'sim' }, { telefoneContacto: 912 }, { validacoesPersonalizadas: [true] }]) {
      const r = await comando(enf, 'atualizarCandidato', { id: c.id, versao: c.versao, validacao });
      assert.equal(r.status, 400, JSON.stringify(validacao));
    }
    const r = await comando(enf, 'atualizarCandidato', { id: c.id, versao: c.versao, moradaInternamento: { texto: 7 } });
    assert.equal(r.status, 400);
    assert.equal((await estadoAtual(enf)).candidatos[0]!.versao, c.versao);
  });

  it('atualizarCandidato não altera identidade, HL7 nem estado de triagem do doente', async () => {
    const c = (await estadoAtual(enf)).candidatos[1]!;
    const doentesAntes = (await s.base.pool.query('select id, processo, nome from doentes order by id')).rows;
    const r = await comando(enf, 'atualizarCandidato', {
      id: c.id,
      versao: c.versao,
      processo: 'HFF-OUTRO-DOENTE',
      nome: 'Nome Forjado',
      hl7Raw: 'MSH|forjado',
      estadoTriagem: 'admitido',
      validacao: { contactoValidado: true, telefoneContacto: '910000000' },
      moradaInternamento: { texto: 'Rua Nova 1', coords: { lat: 0, lon: 0 } },
    });
    assert.equal(r.status, 200);
    const depois = (await estadoAtual(enf)).candidatos.find((x) => x.id === c.id)!;
    assert.equal(depois.processo, c.processo);
    assert.equal(depois.nome, c.nome);
    assert.equal(depois.hl7Raw, c.hl7Raw);
    assert.equal(depois.estadoTriagem, c.estadoTriagem);
    assert.deepEqual(depois.moradaInternamento.coords, c.moradaInternamento.coords);
    assert.equal(depois.moradaInternamento.texto, 'Rua Nova 1');
    assert.equal(depois.validacao.telefoneContacto, '910000000');
    assert.equal(depois.validacao.contactoValidado, true);
    assert.equal(depois.validacao.observacoes, c.validacao.observacoes);
    assert.deepEqual((await s.base.pool.query('select id, processo, nome from doentes order by id')).rows, doentesAntes);
  });

  it('atualizarCandidato de candidato inexistente → 404', async () => {
    const r = await comando(enf, 'atualizarCandidato', { id: 'cand-nao-existe', versao: 1, validacao: { observacoes: 'x' } });
    assert.equal(r.status, 404);
  });

  it('guardarConfiguracaoIT com versao diferente da guardada → 409', async () => {
    const { configuracaoIT } = await estadoAtual(it_);
    const r = await comando(it_, 'guardarConfiguracaoIT', { ...configuracaoIT, versao: configuracaoIT.versao! + 1 });
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { erro: 'conflito_versao' });
    const ok = await comando(it_, 'guardarConfiguracaoIT', { ...configuracaoIT, versao: configuracaoIT.versao!, raioGeofenceMetros: 200 });
    assert.equal(ok.status, 200);
    const corpo = await ok.json();
    assert.equal(corpo.estado.configuracaoIT.versao, configuracaoIT.versao! + 1);
    assert.match(corpo.mensagem, /Configuração IT guardada/);
  });

  it('guardarConfiguracaoIT que tiraria o acesso IT ao próprio utilizador → 400, nada gravado', async () => {
    const { configuracaoIT } = await estadoAtual(it_);
    const r = await comando(it_, 'guardarConfiguracaoIT', { ...configuracaoIT, grupoADInformaticaIT: 'GRP-INEXISTENTE' });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).erro, 'invalido');
    const vazio = await comando(it_, 'guardarConfiguracaoIT', { ...configuracaoIT, grupoADDirecaoClinica: ' ' });
    assert.equal(vazio.status, 400);
    assert.equal((await estadoAtual(it_)).configuracaoIT.versao, configuracaoIT.versao);
  });

  it('publicarPolitica sobre uma política que entretanto deixou de ser a ativa → 409', async () => {
    const dir = await cliente(s, '21405');
    const { politicaElegibilidade: p } = await estadoAtual(dir);
    const ok = await comando(dir, 'publicarPolitica', { rascunho: { ...p, nome: 'Revista A' }, resumoAlteracao: 'A', policyIdBase: p.policyId });
    assert.equal(ok.status, 200);
    const r = await comando(dir, 'publicarPolitica', { rascunho: { ...p, nome: 'Revista B' }, resumoAlteracao: 'B', policyIdBase: p.policyId });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).erro, 'conflito');
    assert.equal((await estadoAtual(dir)).politicaElegibilidade.nome, 'Revista A');
  });

  it('dois registarCheckIn em paralelo para episódios diferentes → ambos 200', async () => {
    const rs = await Promise.all(
      ['ep-1', 'ep-2'].map((episodioId) =>
        comando(enf, 'registarCheckIn', { ...baseTerreno(), episodioId, modo: 'gps_geofence', distanciaMetros: 15 }),
      ),
    );
    assert.deepEqual(rs.map((r) => r.status), [200, 200]);
    const estado = await estadoAtual(enf);
    for (const id of ['ep-1', 'ep-2']) assert.equal(estado.episodios.find((e) => e.id === id)!.checkInModo, 'gps_geofence');
  });

  it('intenções concorrentes sobre o mesmo episódio → repetidas após conflito de versão, todas 200', async () => {
    // 3 pedidos: cada um só pode perder para os outros 2 commits, logo 3 tentativas chegam sempre.
    const eventosAntes = await contar('eventos_clinicos');
    const rs = await Promise.all(
      [10, 20, 30].map((distanciaMetros) =>
        comando(enf, 'registarCheckIn', { ...baseTerreno(), episodioId: 'ep-5', modo: 'manual_override', distanciaMetros }),
      ),
    );
    assert.deepEqual(rs.map((r) => r.status), [200, 200, 200]);
    assert.equal(await contar('eventos_clinicos'), eventosAntes + 3);
  });

  it('reporDadosPiloto com MODO_DEMO=false → 403', async () => {
    const r = await comando(it_, 'reporDadosPiloto', {});
    assert.equal(r.status, 403);
  });

  it('erros inesperados → 500 genérico, sem dados do pedido no registo', async () => {
    s.motivos.length = 0;
    await s.base.pool.query('alter table eventos_clinicos rename to eventos_clinicos_x');
    try {
      const r = await comando(enf, 'registarSinaisVitais', { ...baseTerreno(), episodioId: 'ep-3', vitais: vitais(66) });
      assert.equal(r.status, 500);
      assert.deepEqual(await r.json(), { erro: 'erro_interno' });
    } finally {
      await s.base.pool.query('alter table eventos_clinicos_x rename to eventos_clinicos');
    }
    assert.equal(s.motivos.length, 1);
    assert.ok(!s.motivos[0]!.includes('ep-3'));
  });
});

describe('POST /api/comandos/reporDadosPiloto com MODO_DEMO=true', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste({ modoDemo: true });
  });
  after(async () => {
    await s.terminar();
  });

  it('informatica_it repõe o seed e recebe o estado reposto', async () => {
    const enf = await cliente(s, '41820');
    const it_ = await cliente(s, '50211');
    assert.equal((await comando(enf, 'registarSinaisVitais', { ...baseTerreno(), episodioId: 'ep-3', vitais: vitais(77) })).status, 200);
    assert.equal((await comando(enf, 'reporDadosPiloto', {})).status, 403);
    const r = await comando(it_, 'reporDadosPiloto', {});
    assert.equal(r.status, 200);
    const corpo = await r.json();
    const seed = estadoSeedDemo();
    // A Informática não recebe doentes: o que ficou reposto vê-se com um perfil clínico.
    assert.deepEqual([corpo.estado.episodios, corpo.estado.candidatos, corpo.estado.eventosLog], [[], [], []]);
    const reposto = (await (await (await cliente(s, '41820'))('/api/estado')).json()) as EstadoDominio;
    assert.equal(reposto.eventosLog.length, seed.eventosLog.length);
    assert.equal(corpo.dados.reposicaoTotal, true);
    assert.equal(reposto.episodios.find((e: { id: string }) => e.id === 'ep-3')!.sinaisVitaisAtuais.fc, seed.episodios.find((e) => e.id === 'ep-3')!.sinaisVitaisAtuais.fc);
    assert.ok(reposto.episodios.every((e: { versao?: number }) => typeof e.versao === 'number'));
  });
});

function rascunhoAdmissao(c: CandidatoSU) {
  const base = gerarRascunhoAvaliacaoUHD({ candidato: c, decisaoDGS: avaliarCandidatoDGS(c, POLITICA_DGS_BASE), perfilAtivo: PERFIS_PILOTO[1] } as never);
  return {
    ...base,
    tipoAvaliacao: 'primeira_avaliacao',
    admissaoUHD: 'sim',
    dataConsentimentoInformado: '2026-12-11',
    contactoDoente: '912345678',
    cuidadorNaoAplicavelAutonomo: true,
    condicoesHabitabilidade: 'sim',
    ruaAvTravessa: 'Rua Teste',
    numeroAndar: '12 2º Esq',
    terapeuticaDisponivel: 'sim',
    mcdtsProgramados: 'sim',
    articulacaoOutrasEspecialidades: 'sim',
    dispositivosMedicosDisponiveis: 'sim',
    estabilidadeClinica: 'sim',
    dataTransferenciaPrevista: '2026-12-12',
    tipoTransporte: 'ambulancia_sentado',
    motivosIncumprimento: [],
  };
}

describe('POST /api/comandos: invariantes entre registos sob concorrência', () => {
  let s: ServidorTeste;
  before(async () => {
    s = await iniciarServidorTeste();
  });
  after(async () => {
    await s.terminar();
  });

  it('duas admissões em simultâneo com uma só cama livre → uma 200, outra 400 (capacidade)', async () => {
    const med = await cliente(s, '30914');
    const med2 = await cliente(s, '30914');
    const estado = (await (await med('/api/estado')).json()) as EstadoDominio;
    const ocupadas = () => s.base.pool.query(`select count(*)::int n from episodios_uhd where estado <> 'alta_concluida'`).then((r) => r.rows[0].n as number);
    const pendentes = estado.candidatos.filter((c) => c.estadoTriagem === 'pendente');
    // Encher até restar exatamente uma cama.
    for (const c of pendentes.slice(0, CAPACIDADE_MAX_CAMAS - 1 - (await ocupadas()))) {
      const r = await comando(med, 'submeterAvaliacaoUHD', { candidatoId: c.id, rascunho: rascunhoAdmissao(c) });
      assert.equal(r.status, 200, `${c.id}: ${await r.clone().text()}`);
    }
    assert.equal(await ocupadas(), CAPACIDADE_MAX_CAMAS - 1);
    const [a, b] = pendentes.slice(-2);
    assert.ok(a && b && a.id !== b.id);
    const rs = await Promise.all([
      comando(med, 'submeterAvaliacaoUHD', { candidatoId: a.id, rascunho: rascunhoAdmissao(a) }),
      comando(med2, 'submeterAvaliacaoUHD', { candidatoId: b.id, rascunho: rascunhoAdmissao(b) }),
    ]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 400]);
    const recusado = rs.find((r) => r.status === 400)!;
    assert.equal((await recusado.json()).erro, 'invalido');
    assert.ok((await ocupadas()) <= CAPACIDADE_MAX_CAMAS);
  });
});

describe('POST /api/comandos: data do consentimento decidida pelo relógio do servidor (dia de Lisboa)', () => {
  let s: ServidorTeste;
  let agora = new Date('2027-07-14T22:59:00Z');
  before(async () => {
    s = await iniciarServidorTeste({}, { agora: () => agora });
  });
  after(async () => {
    await s.terminar();
  });

  const casos = [
    // Verão (UTC+1): às 23:30 UTC já é o dia seguinte em Lisboa.
    { nome: 'verão, 23:59 em Lisboa', instante: '2027-07-14T22:59:00Z', data: '2027-07-15', aceite: false },
    { nome: 'verão, 00:30 em Lisboa', instante: '2027-07-14T23:30:00Z', data: '2027-07-15', aceite: true },
    { nome: 'verão, 00:30 em Lisboa, dia seguinte', instante: '2027-07-14T23:30:00Z', data: '2027-07-16', aceite: false },
    // Inverno (UTC+0).
    { nome: 'inverno, 23:59 em Lisboa', instante: '2027-01-14T23:59:00Z', data: '2027-01-15', aceite: false },
    { nome: 'inverno, 00:00 em Lisboa', instante: '2027-01-15T00:00:00Z', data: '2027-01-15', aceite: true },
  ];

  for (const [i, caso] of casos.entries()) {
    it(`${caso.nome}: consentimento ${caso.data} → ${caso.aceite ? 'aceite' : 'recusado'}`, async () => {
      agora = new Date(caso.instante);
      const med = await cliente(s, '30914');
      const lerEstado = async () => (await (await med('/api/estado')).json()) as EstadoDominio;
      const antes = await lerEstado();
      const c = antes.candidatos.filter((x) => x.estadoTriagem === 'pendente')[0]!;
      // Recusa de admissão: não depende de vagas e a data também tem de ser validada.
      const rascunho = {
        ...rascunhoAdmissao(c),
        admissaoUHD: i % 2 === 0 && !caso.aceite ? 'sim' : 'nao',
        motivosIncumprimento: ['criterios_sociais'],
        justificacaoExcecaoAdmissao: 'Decisão clínica discutida com a UCI e a família.',
        dataConsentimentoInformado: caso.data,
      };
      const r = await comando(med, 'submeterAvaliacaoUHD', { candidatoId: c.id, rascunho });
      const depois = await lerEstado();
      if (caso.aceite) {
        assert.equal(r.status, 200, `${c.id}: ${await r.clone().text()}`);
        assert.equal(depois.avaliacoesUHD.length, antes.avaliacoesUHD.length + 1);
        assert.ok(depois.avaliacoesUHD.some((a) => a.candidatoId === c.id && a.dataConsentimentoInformado === caso.data));
      } else {
        assert.equal(r.status, 400);
        assert.match((await r.json()).mensagem, /posterior a hoje/);
        assert.equal(depois.avaliacoesUHD.length, antes.avaliacoesUHD.length);
      }
    });
  }
});
