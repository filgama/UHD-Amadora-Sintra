/**
 * Teste de carga: muitos utilizadores ao mesmo tempo, com o comportamento real de quem tem pressa (duplo clique,
 * página recarregada a meio, rede que falha, dois separadores, formulário desatualizado, PIN errado, texto estranho).
 *
 *   npx tsx server/test/carga.ts --url http://127.0.0.1:3100 --bd postgres://… --pessoas 100 --segundos 40
 *
 * Só para uma base de testes em modo demo: cria e altera registos. No fim confirma na base que nada do que o
 * servidor deu por gravado se perdeu ou ficou repetido, e sai com código 1 se alguma regra falhou.
 */
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { CAPACIDADE_MAX_CAMAS } from '../../shared/constantes';
import type { EstadoDominio } from '../../shared/estado';

const { values: args } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:3100' },
    bd: { type: 'string' },
    pessoas: { type: 'string', default: '100' },
    segundos: { type: 'string', default: '40' },
    /** Pausa média entre ações de uma pessoa, em ms. */
    pausa: { type: 'string', default: '3000' },
    polling: { type: 'string', default: '20000' },
  },
});
if (!args.bd || !/(stress|carga|teste)/.test(new URL(args.bd).pathname)) {
  throw new Error('--bd tem de apontar para uma base de testes (nome com «stress», «carga» ou «teste»).');
}
const PESSOAS = Number(args.pessoas);
const FIM = Date.now() + Number(args.segundos) * 1000;
const PAUSA = Number(args.pausa);

const CONTAS = [
  ...Array<string>(5).fill('41820'), // enfermagem
  ...Array<string>(4).fill('30914'), // medicina
  '21405', // direção
];
const acaso = (n: number) => Math.floor(Math.random() * n);
const escolher = <T>(l: readonly T[]): T | undefined => l[acaso(l.length)];
const esperar = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const prob = (p: number) => Math.random() < p;

// --- medições ---
const tempos = new Map<string, number[]>();
const respostas = new Map<string, number>();
const estranhos = new Map<string, number>();
const contar = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
let bytesEstado = 0;
let leiturasIncoerentes = 0;
let maiorEspera = 0;

/** Textos que o servidor deu por gravados e os que ficaram sem resposta final. */
const gravados = { nota: new Set<string>(), administracao: new Set<string>() };
const incertos = { nota: new Set<string>(), administracao: new Set<string>() };
const recusados = { nota: new Set<string>(), administracao: new Set<string>() };
type Marcado = keyof typeof gravados;

interface Resp {
  estado: number;
  corpo: any;
}

class Pessoa {
  cookie = '';
  visto: EstadoDominio | null = null;
  constructor(readonly conta: string) {}

  /** O `fetch` do Node pode ficar pendurado quando é cortado a meio de um corpo comprimido: há um limite à parte. */
  async pedir(...a: Parameters<Pessoa['pedirSemLimite']>): Promise<Resp> {
    const limite = (a[4]?.cortarAos ?? 60_000) + 5000;
    let relogio: NodeJS.Timeout | undefined;
    const desistir = new Promise<Resp>((ok) => {
      relogio = setTimeout(() => {
        contar(respostas, `${a[0]} ${a[4]?.cortarAos ? 'cortado pela pessoa' : 'SEM RESPOSTA'} (pendurado no cliente)`);
        if (!a[4]?.cortarAos) contar(estranhos, `${a[0]}: sem resposta`);
        ok({ estado: 0, corpo: undefined });
      }, limite);
    });
    return Promise.race([this.pedirSemLimite(...a), desistir]).finally(() => clearTimeout(relogio));
  }

  async pedirSemLimite(grupo: string, metodo: string, caminho: string, corpo?: unknown, opcoes: { cortarAos?: number; cru?: string; auto?: boolean } = {}): Promise<Resp> {
    const inicio = performance.now();
    try {
      const r = await fetch(args.url + '/api' + caminho, {
        method: metodo,
        headers: {
          ...(this.cookie && { cookie: this.cookie }),
          ...((corpo !== undefined || opcoes.cru !== undefined) && { 'content-type': 'application/json' }),
          ...(opcoes.auto && { 'x-uhd-atualizacao': 'auto' }),
        },
        body: opcoes.cru ?? (corpo === undefined ? undefined : JSON.stringify(corpo)),
        signal: AbortSignal.timeout(opcoes.cortarAos ?? 60_000),
      });
      const sc = r.headers.get('set-cookie');
      if (sc) this.cookie = sc.split(';')[0]!;
      const texto = await r.text();
      const ms = performance.now() - inicio;
      maiorEspera = Math.max(maiorEspera, ms);
      if (!tempos.has(grupo)) tempos.set(grupo, []);
      tempos.get(grupo)!.push(ms);
      contar(respostas, `${grupo} ${r.status}`);
      let json: any;
      try {
        json = texto ? JSON.parse(texto) : undefined;
      } catch {
        contar(estranhos, `${grupo}: resposta ${r.status} que não é JSON`);
      }
      if (r.status >= 500) contar(estranhos, `${grupo}: ${r.status} ${texto.slice(0, 80)}`);
      const estado: EstadoDominio | undefined = caminho === '/estado' ? json : json?.estado;
      if (r.ok && estado?.episodios) {
        bytesEstado = Math.max(bytesEstado, texto.length);
        this.visto = estado;
        verificarCoerencia(estado);
      }
      return { estado: r.status, corpo: json };
    } catch {
      contar(respostas, `${grupo} ${opcoes.cortarAos ? 'cortado pela pessoa' : 'SEM RESPOSTA em 60 s'}`);
      if (!opcoes.cortarAos) contar(estranhos, `${grupo}: sem resposta`);
      return { estado: 0, corpo: undefined };
    }
  }

  entrar = () => this.pedir('entrar', 'POST', '/sessao', { identificador: this.conta, palavraPasse: 'carga-teste' });
  ler = (auto = false) => this.pedir(auto ? 'ler (automático)' : 'ler', 'GET', '/estado', undefined, { auto });

  async comando(nome: string, entrada: unknown, opcoes: { id?: string; cortarAos?: number } = {}): Promise<Resp> {
    const r = await this.pedir('gravar', 'POST', `/comandos/${nome}`, { idComando: opcoes.id ?? randomUUID(), entrada }, { cortarAos: opcoes.cortarAos });
    if (r.estado === 400) contar(estranhos, `recusa 400 em ${nome}: ${r.corpo?.mensagem ?? JSON.stringify(r.corpo?.detalhes ?? r.corpo).slice(0, 140)}`);
    return r;
  }

  /** Comando com um texto único: às vezes a página cai a meio, e repete-se com o mesmo id até haver resposta. */
  async comandoMarcado(tipo: Marcado, nome: string, marca: string, entrada: unknown): Promise<void> {
    const id = randomUUID();
    incertos[tipo].add(marca);
    let r: Resp;
    if (prob(0.15)) {
      // Duplo clique: dois pedidos iguais ao mesmo tempo.
      const [a, b] = await Promise.all([this.comando(nome, entrada, { id }), this.comando(nome, entrada, { id })]);
      r = a.estado === 200 ? a : b;
    } else {
      r = await this.comando(nome, entrada, { id, cortarAos: prob(0.2) ? 5 + acaso(150) : undefined });
    }
    for (let n = 0; n < 4 && (r.estado === 0 || r.estado === 401 || r.estado === 423); n++) {
      if (r.estado === 401) await this.entrar();
      if (r.estado === 423) await this.pedir('desbloquear', 'POST', '/sessao/desbloqueio', { pin: '2026' }).then((d) => (d.estado === 403 ? this.entrar() : d));
      r = await this.comando(nome, entrada, { id });
    }
    if (r.estado === 200) gravados[tipo].add(marca);
    else if (r.estado >= 400 && r.estado < 500) recusados[tipo].add(marca);
    else return;
    incertos[tipo].delete(marca);
  }
}

/** Uma leitura tem de ser um retrato de um só momento. */
function verificarCoerencia(e: EstadoDominio): void {
  const candidatos = new Map(e.candidatos.map((c) => [c.id, c]));
  const episodios = new Set(e.episodios.map((x) => x.id));
  const meioEscrito =
    e.episodios.some((x) => x.estado !== 'alta_concluida' && x.candidatoOrigemId?.startsWith('cand-hl7-') && candidatos.get(x.candidatoOrigemId)?.estadoTriagem === 'pendente') ||
    e.pedidosNaoProgramados.some((x) => !episodios.has(x.episodioId));
  if (meioEscrito) leiturasIncoerentes += 1;
}

const internados = (p: Pessoa) => p.visto!.episodios.filter((e) => e.estado !== 'alta_concluida');
const base = (atrasoMs = 0) => ({ registadoEm: new Date(Date.now() - atrasoMs).toISOString(), estadoRede: '4g_rua', modoAviao: false });
const vitais = () => ({ pas: 95 + acaso(60), pad: 55 + acaso(30), fc: 58 + acaso(50), spo2: 90 + acaso(10), temp: 36 + acaso(25) / 10, registadoEm: '' });
const TEXTOS = ['doente estável, sem queixas', 'Refere dor 3/10 😷 «melhor que ontem»', "O'Brien; DROP TABLE doentes;--", '<b>nota</b> & mais', 'linha 1\nlinha 2\n\n\tlinha 3', 'ç'.repeat(1500)];
let n = 0;
const marcar = () => `[carga-${++n}-${randomUUID().slice(0, 8)}]`;

function rascunho(admitir: boolean) {
  return {
    tipoAvaliacao: 'primeira_avaliacao', dataConsentimentoInformado: '', contactoDoente: '912345678', cuidadorNaoAplicavelAutonomo: false,
    cuidadorNome: 'Cuidador Teste', cuidadorParentesco: 'conjuge', cuidadorTelefone: '', cuidadorTelemovel: '912345679',
    condicoesHabitabilidade: 'sim', condicoesHabitabilidadeJustificacao: '', ruaAvTravessa: 'Rua de Teste', numeroAndar: '1, 2.º', freguesiaLocalidadeCP: 'Amadora',
    pontoReferencia: '', terapeuticaDisponivel: 'sim', terapeuticaJustificacao: '', mcdtsProgramados: 'sim', mcdtsJustificacao: '',
    articulacaoOutrasEspecialidades: 'sim', articulacaoJustificacao: '', dispositivosMedicosDisponiveis: 'sim', dispositivosJustificacao: '', estabilidadeClinica: 'sim',
    admissaoUHD: admitir ? 'sim' : 'nao', dataTransferenciaPrevista: '', tipoTransporte: '', outroTipoTransporte: '',
    motivosIncumprimento: admitir ? [] : ['criterios_sociais'], outrosMotivosTexto: '', observacoes: '',
    avaliadorMedico: { nome: 'Médico', numeroMecanografico: '1' }, avaliadorEnfermeiro: { nome: 'Enf.', numeroMecanografico: '2' }, origemAutopreenchimento: {},
  };
}

/** O que uma pessoa faz, com a frequência relativa. */
const ACOES: [number, string, (p: Pessoa) => Promise<unknown>][] = [
  [20, 'escrever nota', async (p) => {
    const ep = escolher(internados(p));
    if (!ep) return;
    const m = marcar();
    await p.comandoMarcado('nota', 'adicionarNota', m, { episodioId: ep.id, texto: `${m} ${escolher(TEXTOS)}` });
  }],
  [15, 'sinais vitais', async (p) => {
    const ep = escolher(internados(p));
    if (ep) await p.comando('registarSinaisVitais', { ...base(), episodioId: ep.id, vitais: vitais() });
  }],
  [8, 'administração', async (p) => {
    const ep = escolher(internados(p));
    if (!ep) return;
    const m = marcar();
    await p.comandoMarcado('administracao', 'registarAdministracao', m, { ...base(), episodioId: ep.id, basePrescricaoVersao: ep.prescricao.versao, nota: m });
  }],
  [5, 'visita inteira com pressa', async (p) => {
    const ep = escolher(internados(p));
    if (!ep) return;
    await p.comando('registarCheckIn', { ...base(), episodioId: ep.id, modo: 'manual_override' });
    await p.comando('registarSinaisVitais', { ...base(), episodioId: ep.id, vitais: vitais() });
    await p.comando('registarColheitaSangue', { ...base(), episodioId: ep.id, tipoAnalise: 'Hemograma', refrigerada: prob(0.5) });
    await p.comando('registarCheckOut', { ...base(), episodioId: ep.id, basePrescricaoVersao: ep.prescricao.versao, notaFinal: 'Visita feita.' });
  }],
  [3, 'voltou a rede: descarrega a fila', async (p) => {
    for (let i = 12; i > 0 && Date.now() < FIM; i--) {
      const ep = escolher(internados(p));
      if (!ep) return;
      const m = marcar();
      await p.comandoMarcado('administracao', 'registarAdministracao', m, { ...base(i * 60_000), modoAviao: true, estadoRede: 'offline', episodioId: ep.id, basePrescricaoVersao: ep.prescricao.versao, nota: m });
    }
  }],
  [8, 'chega doente ao Radar', (p) => p.comando('gerarHL7', {})],
  [9, 'avaliar candidato', async (p) => {
    const c = escolher(p.visto!.candidatos.filter((x) => x.estadoTriagem === 'pendente'));
    if (c) await p.comando('submeterAvaliacaoUHD', { candidatoId: c.id, rascunho: rascunho(prob(0.7)) });
  }],
  [5, 'dois editam o mesmo candidato', async (p) => {
    const c = escolher(p.visto!.candidatos.filter((x) => x.estadoTriagem === 'pendente'));
    if (!c) return;
    const entrada = (x: string) => ({ id: c.id, versao: c.versao, validacao: { observacoes: `${x} ${randomUUID()}` } });
    const r = await Promise.all([p.comando('atualizarCandidato', entrada('a')), p.comando('atualizarCandidato', entrada('b'))]);
    if (r.filter((x) => x.estado === 200).length > 1) contar(estranhos, 'ERRO: duas edições da mesma versão aceites');
  }],
  [4, 'registar alta (duplo clique)', async (p) => {
    const ep = escolher(internados(p));
    if (!ep || internados(p).length < 5) return;
    const e = { episodioId: ep.id, data: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon' }).format(new Date()), tipoFecho: 'alta_clinica', destino: 'csp' };
    const r = await Promise.all([p.comando('registarAlta', e), p.comando('registarAlta', e)]);
    if (r.filter((x) => x.estado === 200).length > 1) contar(estranhos, 'ERRO: a mesma alta foi aceite duas vezes');
  }],
  [5, 'mexer na rota sem parar', async (p) => {
    const ep = escolher(internados(p));
    if (ep) await Promise.all([1, 2, 3].map(() => p.comando('reordenarParagem', { episodioId: ep.id, direcao: prob(0.5) ? 'up' : 'down' })));
  }],
  [3, 'mudar de equipa', async (p) => {
    const ep = escolher(internados(p));
    const eq = escolher(p.visto!.equipas.filter((x) => x.ativa));
    if (ep && eq) await p.comando('transferirDoenteEquipa', { episodioId: ep.id, novaEquipaId: eq.id });
  }],
  [3, 'otimizar rotas', (p) => p.comando('otimizarRotas', {})],
  [5, 'recarregar a página várias vezes', async (p) => {
    for (let i = 0; i < 3; i++) void p.pedir('ler', 'GET', '/estado', undefined, { cortarAos: 20 + acaso(60) });
    await p.pedir('sessão', 'GET', '/sessao');
    await p.ler();
  }],
  [4, 'ver histórico de sinais', async (p) => {
    const ep = escolher(p.visto!.episodios);
    if (ep) await p.pedir('histórico', 'GET', `/episodios/${ep.id}/sinais-vitais`);
  }],
  [2, 'ver métricas', (p) => p.pedir('métricas', 'GET', `/metricas?ano=${new Date().getFullYear()}&mes=${new Date().getMonth() + 1}`)],
  [4, 'bloquear e enganar-se no PIN', async (p) => {
    await p.pedir('bloquear', 'POST', '/sessao/bloqueio', { modo: 'terreno' });
    const r = await p.ler();
    if (r.estado === 200) contar(estranhos, 'ERRO: dados lidos com o ecrã bloqueado');
    for (let i = acaso(3); i > 0; i--) await p.pedir('desbloquear', 'POST', '/sessao/desbloqueio', { pin: '0' });
    const d = await p.pedir('desbloquear', 'POST', '/sessao/desbloqueio', { pin: '2026' });
    if (d.estado !== 204) await p.entrar();
  }],
  [2, 'sair e voltar a entrar', async (p) => {
    await p.pedir('sair', 'DELETE', '/sessao');
    p.cookie = '';
    await p.entrar();
  }],
  [3, 'enviar disparates', async (p) => {
    const ep = escolher(internados(p));
    await p.pedir('disparate', 'POST', '/comandos/adicionarNota', undefined, { cru: '{"idComando": ' });
    await p.pedir('disparate', 'POST', '/comandos/adicionarNota', { idComando: randomUUID(), entrada: { episodioId: ep?.id, texto: 'x'.repeat(5000) } });
    await p.pedir('disparate', 'POST', '/comandos/adicionarNota', { idComando: randomUUID(), entrada: { episodioId: ep?.id, texto: 'colado do Word \u0000 com lixo' } });
    await p.pedir('disparate', 'POST', '/comandos/registarAdministracao', { idComando: randomUUID(), entrada: { ...base(), episodioId: ep?.id, basePrescricaoVersao: 1, nota: 'lixo \u0000' } });
    await p.pedir('disparate', 'POST', '/comandos/registarSinaisVitais', { idComando: randomUUID(), entrada: { ...base(), episodioId: ep?.id, vitais: { ...vitais(), temp: 365 } } });
  }],
];
const TOTAL = ACOES.reduce((s, [peso]) => s + peso, 0);
function sortearAcao() {
  let x = Math.random() * TOTAL;
  return ACOES.find(([peso]) => (x -= peso) < 0) ?? ACOES[0]!;
}

async function viver(p: Pessoa, atraso: number): Promise<void> {
  await esperar(atraso);
  while (Date.now() < FIM && (await p.entrar()).estado !== 200) await esperar(1000);
  await p.ler();
  const polling = setInterval(() => void p.ler(true), Number(args.polling));
  try {
    while (Date.now() < FIM) {
      if (!p.visto) {
        await p.ler();
        await esperar(500);
        continue;
      }
      const [, , fazer] = sortearAcao();
      await fazer(p);
      await esperar(PAUSA * (0.3 + Math.random() * 1.4));
    }
  } finally {
    clearInterval(polling);
  }
}

const pct = (l: number[], q: number) => Math.round(l[Math.min(l.length - 1, Math.floor(l.length * q))] ?? 0);

async function verificarBase(): Promise<string[]> {
  const bd = new pg.Client({ connectionString: args.bd });
  await bd.connect();
  const falhas: string[] = [];
  try {
    const conferir = async (tipo: Marcado, sql: string) => {
      const textos: string[] = (await bd.query(sql)).rows.map((r) => r.t);
      const vezes = new Map<string, number>();
      for (const t of textos) for (const m of t.match(/\[carga-\d+-[0-9a-f]{8}\]/g) ?? []) vezes.set(m, (vezes.get(m) ?? 0) + 1);
      const perdidos = [...gravados[tipo]].filter((m) => !vezes.has(m)).length;
      const repetidos = [...vezes].filter(([m, v]) => v > 1 && (gravados[tipo].has(m) || incertos[tipo].has(m))).length;
      const fantasmas = [...recusados[tipo]].filter((m) => vezes.has(m)).length;
      console.log(`  ${tipo}: ${gravados[tipo].size} gravados, ${recusados[tipo].size} recusados, ${incertos[tipo].size} sem resposta final → perdidos ${perdidos}, repetidos ${repetidos}, recusados mas gravados ${fantasmas}`);
      if (perdidos + repetidos + fantasmas > 0) falhas.push(`${tipo}: perdidos ${perdidos}, repetidos ${repetidos}, recusados mas gravados ${fantasmas}`);
    };
    await conferir('nota', 'select texto as t from notas_evolucao');
    await conferir('administracao', "select resumo as t from eventos_clinicos where tipo = 'administracao_terapeutica'");
    const um = async (sql: string) => Number((await bd.query(sql)).rows[0].n);
    const camas = await um("select count(*) n from episodios_uhd where estado <> 'alta_concluida'");
    const duplicados = await um("select count(*) n from (select candidato_origem_id from episodios_uhd where estado <> 'alta_concluida' and candidato_origem_id is not null group by 1 having count(*) > 1) x");
    const presas = await um("select count(*) n from pg_stat_activity where datname = current_database() and state like 'idle in transaction%'");
    console.log(`  internados ${camas}/${CAPACIDADE_MAX_CAMAS}, doentes internados em duplicado ${duplicados}, transações esquecidas ${presas}`);
    if (camas > CAPACIDADE_MAX_CAMAS) falhas.push(`${camas} internados para ${CAPACIDADE_MAX_CAMAS} vagas`);
    if (duplicados > 0) falhas.push(`${duplicados} doentes internados em duplicado`);
    if (presas > 0) falhas.push(`${presas} transações esquecidas`);
  } finally {
    await bd.end();
  }
  return falhas;
}

const inicio = Date.now();
// Entram quase todos ao mesmo tempo, como às 8 da manhã.
await Promise.all(Array.from({ length: PESSOAS }, (_, i) => viver(new Pessoa(CONTAS[i % CONTAS.length]!), acaso(3000))));
await esperar(500);
const duracao = (Date.now() - inicio) / 1000;
const total = [...tempos.values()].reduce((s, l) => s + l.length, 0);
console.log(`\n=== ${PESSOAS} pessoas, ${duracao.toFixed(0)} s, ${total} pedidos (${(total / duracao).toFixed(0)}/s) ===`);
console.log('tempo de resposta em ms: metade / 95% / 99% / pior');
for (const [k, l] of [...tempos].sort()) {
  l.sort((a, b) => a - b);
  console.log(`  ${k.padEnd(18)} ${String(l.length).padStart(6)}  ${pct(l, 0.5)} / ${pct(l, 0.95)} / ${pct(l, 0.99)} / ${Math.round(l.at(-1)!)}`);
}
console.log('respostas:', Object.fromEntries([...respostas].sort()));
console.log(`maior estado enviado: ${(bytesEstado / 1024).toFixed(0)} KB; leituras incoerentes: ${leiturasIncoerentes}`);
console.log('a assinalar:');
for (const [k, v] of [...estranhos].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${v}× ${k}`);
console.log('na base:');
const falhas = await verificarBase();
if (leiturasIncoerentes > 0) falhas.push(`${leiturasIncoerentes} leituras incoerentes`);
for (const k of estranhos.keys()) if (/: 5\d\d |sem resposta|^ERRO/.test(k)) falhas.push(k);
console.log(falhas.length === 0 ? '\nRESULTADO: passou' : `\nRESULTADO: FALHOU\n  - ${falhas.join('\n  - ')}`);
process.exit(falhas.length === 0 ? 0 : 1);
