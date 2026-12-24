import { sql } from 'drizzle-orm';
import { DESTINOS_ALTA, LABELS_DESTINO_ALTA, LABELS_TIPO_FECHO, TIPOS_FECHO } from '../../shared/alta';
import { CAPACIDADE_MAX_CAMAS } from '../../shared/constantes';
import { MIN_RESPOSTAS_SATISFACAO } from '../../shared/metricas';
import type { LinhaIndicador, SeccaoMetricas, Unidade } from '../../shared/metricas';
import type { Tx } from '../db/cliente';
import { diasEntre, somarDias } from '../estado/datas';
import { hojeLisboa, limitesDoMes } from './periodo';

const NOTA_MOTIVOS = 'Um registo pode ter vários motivos; a soma pode passar o total.';
const NOTA_REINTERNAMENTO =
  'Reinternamento: altas do período com nova admissão do mesmo doente na UHD dentro do prazo, a dividir pelas altas em que o prazo já passou. Não conta óbitos. A app não sabe de internamentos noutros serviços ou hospitais: o número real pode ser maior.';
const NOTA_IDAS =
  'Idas à urgência: as que a equipa registou na app, pela hora de saída. As 72 horas contam da admissão. Se alguma não foi registada, o número real é maior.';
const NOTA_OBITOS =
  'Mortalidade: altas por óbito a dividir por todas as altas do período. Não inclui óbitos depois do regresso ao hospital, que a app não conhece.';
const NOTA_NUTRICAO =
  'Rastreio nutricional: admissões com o primeiro rastreio até 24 horas, a dividir pelas admissões do período em que essas 24 horas já passaram ou que já têm rastreio. Um rastreio feito e não registado na app conta como em falta.';
const NOTA_SATISFACAO = `Satisfação: média das respostas anónimas. Só aparece com ${MIN_RESPOSTAS_SATISFACAO} ou mais respostas.`;
const CONCELHOS = ['Amadora', 'Sintra', 'Outro'] as const;
const COMPETENCIAS: [string, string][] = [
  ['medico', 'Médico'],
  ['enfermeiro_especialista', 'Enfermeiro especialista'],
  ['assistente_social', 'Assistente social'],
];
/** 30 dias, 3 meses e 6 meses. */
const PRAZOS_REINTERNAMENTO = [30, 90, 180] as const;
const NIVEIS_PREVENCAO = ['P1', 'P2', 'P3', 'P4'] as const;

/** Valores brutos de um intervalo, por chave de linha; `null` = indefinido (divisão por zero). */
type Bruto = Record<string, number | null>;
type Linhas = Array<{ chave: string; [k: string]: unknown }>;

const LISBOA = (col: string) => sql.raw(`(${col} at time zone 'Europe/Lisbon')::date`);
const arredondar = (n: number) => Math.round(n * 10) / 10;

async function linhas(tx: Tx, consulta: ReturnType<typeof sql>): Promise<Linhas> {
  const r = await tx.execute(consulta);
  return r.rows as unknown as Linhas;
}

async function brutoReferenciacao(tx: Tx, i: string, f: string, motivos: string[]): Promise<Bruto> {
  const [c] = await linhas(
    tx,
    sql`select
      (select count(*)::int from candidatos_su where ${LISBOA('criado_em')} between ${i}::date and ${f}::date) as referenciados,
      (select count(*)::int from episodios_uhd where data_admissao between ${i}::date and ${f}::date) as admitidos,
      (select count(*)::int from registos_recusa where ${LISBOA('criado_em')} between ${i}::date and ${f}::date) as nao_admitidos,
      (select count(*)::int from registos_recusa r where ${LISBOA('r.criado_em')} between ${i}::date and ${f}::date
         and not exists (select 1 from recusa_motivos m where m.recusa_id = r.id)
         and not exists (select 1 from motivos_incumprimento c where c.codigo = r.motivo)) as sem_motivo`
  );
  const porMotivo = await linhas(
    tx,
    sql`select chave, count(*)::int as n from (
          select m.motivo as chave
          from recusa_motivos m join registos_recusa r on r.id = m.recusa_id
          where ${LISBOA('r.criado_em')} between ${i}::date and ${f}::date
          union all
          select r.motivo as chave from registos_recusa r
          where ${LISBOA('r.criado_em')} between ${i}::date and ${f}::date
            and not exists (select 1 from recusa_motivos m where m.recusa_id = r.id)
        ) t group by chave`
  );
  const admitidos = Number(c.admitidos);
  const naoAdmitidos = Number(c.nao_admitidos);
  const b: Bruto = {
    referenciados: Number(c.referenciados),
    admitidos,
    nao_admitidos: naoAdmitidos,
    'motivo:sem_motivo': Number(c.sem_motivo),
    taxa_admissao: admitidos + naoAdmitidos > 0 ? arredondar((admitidos / (admitidos + naoAdmitidos)) * 100) : null,
  };
  for (const m of motivos) b[`motivo:${m}`] = 0;
  for (const l of porMotivo) b[`motivo:${l.chave}`] = Number(l.n);
  return b;
}

async function brutoProducao(tx: Tx, i: string, f: string): Promise<Bruto> {
  const dias = diasEntre(i, f) + 1;
  const seguinte = somarDias(f, 1);
  const [c] = await linhas(
    tx,
    sql`select
      (select count(*)::int from episodios_uhd where data_alta between ${i}::date and ${f}::date) as altas,
      (select count(distinct doente_id)::int from episodios_uhd
         where data_admissao <= ${f}::date and (data_alta is null or data_alta >= ${i}::date)) as tratados,
      (select coalesce(sum(greatest(0,
           least(coalesce(data_alta, ${seguinte}::date), ${seguinte}::date) - greatest(data_admissao, ${i}::date))), 0)::int
         from episodios_uhd) as dias_internamento,
      (select avg(data_alta - data_admissao)::float8 from episodios_uhd
         where data_alta between ${i}::date and ${f}::date) as demora,
      (select count(*)::int from episodios_uhd
         where data_admissao <= ${f}::date and (data_alta is null or data_alta > ${f}::date)) as internados_fim`
  );
  const adm = await linhas(
    tx,
    sql`select mo.concelho::text as chave, count(*)::int as n from episodios_uhd e
        join moradas_internamento mo on mo.id = e.morada_id
        where e.data_admissao between ${i}::date and ${f}::date group by mo.concelho`
  );
  const alt = await linhas(
    tx,
    sql`select mo.concelho::text as chave, count(*)::int as n from episodios_uhd e
        join moradas_internamento mo on mo.id = e.morada_id
        where e.data_alta between ${i}::date and ${f}::date group by mo.concelho`
  );
  const fechos = await linhas(
    tx,
    sql`select tipo_fecho::text as chave, destino_alta::text as destino, count(*)::int as n from episodios_uhd
        where data_alta between ${i}::date and ${f}::date group by tipo_fecho, destino_alta`
  );
  const diasInt = Number(c.dias_internamento);
  const b: Bruto = {
    altas: Number(c.altas),
    doentes_tratados: Number(c.tratados),
    dias_internamento: diasInt,
    demora_media: c.demora === null ? null : arredondar(Number(c.demora)),
    taxa_ocupacao: arredondar((diasInt / (CAPACIDADE_MAX_CAMAS * dias)) * 100),
    internados_fim: Number(c.internados_fim),
  };
  for (const k of CONCELHOS) {
    b[`admitidos_concelho:${k}`] = 0;
    b[`altas_concelho:${k}`] = 0;
  }
  for (const l of adm) b[`admitidos_concelho:${l.chave}`] = Number(l.n);
  for (const l of alt) b[`altas_concelho:${l.chave}`] = Number(l.n);
  for (const t of [...TIPOS_FECHO, 'sem_tipo']) b[`altas_fecho:${t}`] = 0;
  for (const d of [...DESTINOS_ALTA, 'sem_destino']) b[`altas_destino:${d}`] = 0;
  for (const l of fechos) {
    const n = Number(l.n);
    const fecho = `altas_fecho:${l.chave ?? 'sem_tipo'}`;
    b[fecho] = Number(b[fecho]) + n;
    // O destino só existe na alta clínica: a soma das linhas de destino é a das altas clínicas.
    if (l.chave === 'alta_clinica') {
      const destino = `altas_destino:${l.destino ?? 'sem_destino'}`;
      b[destino] = Number(b[destino]) + n;
    }
  }
  return b;
}

async function brutoVisitas(tx: Tx, i: string, f: string): Promise<Bruto> {
  const porCompetencia = await linhas(
    tx,
    sql`select e.competencia_necessaria::text as chave, count(*)::int as n
        from visitas v join episodios_uhd e on e.id = v.episodio_id
        where v.concluida and v.data between ${i}::date and ${f}::date group by e.competencia_necessaria`
  );
  const naoProg = await linhas(
    tx,
    sql`select nivel_prevencao::text as chave, count(*)::int as n from pedidos_visita_nao_programada
        where ${LISBOA('criado_em')} between ${i}::date and ${f}::date group by nivel_prevencao`
  );
  const prev = await linhas(
    tx,
    sql`select nivel_prevencao::text as chave, count(*)::int as n from monitorizacoes_visita
        where nivel_prevencao is not null and ${LISBOA('criado_em')} between ${i}::date and ${f}::date group by nivel_prevencao`
  );
  const [m] = await linhas(
    tx,
    sql`select
      count(*) filter (where inclui_presencial)::int as presenciais,
      count(*) filter (where inclui_telefonica)::int as telefonicas
      from monitorizacoes_visita where ${LISBOA('criado_em')} between ${i}::date and ${f}::date`
  );
  const [k] = await linhas(
    tx,
    sql`select coalesce(sum(km_poupados), 0)::float8 as km from indicadores_diarios where data between ${i}::date and ${f}::date`
  );
  const b: Bruto = {
    monitorizacoes_presenciais: Number(m.presenciais),
    monitorizacoes_telefonicas: Number(m.telefonicas),
    km_poupados: arredondar(Number(k.km)),
  };
  let total = 0;
  for (const [c] of COMPETENCIAS) b[`visitas_competencia:${c}`] = 0;
  for (const l of porCompetencia) {
    b[`visitas_competencia:${l.chave}`] = Number(l.n);
    total += Number(l.n);
  }
  b.visitas_realizadas = total;
  b['nao_programadas:P2'] = 0;
  b['nao_programadas:P4'] = 0;
  for (const l of naoProg) b[`nao_programadas:${l.chave}`] = Number(l.n);
  for (const n of NIVEIS_PREVENCAO) b[`prevencao:${n}`] = 0;
  for (const l of prev) b[`prevencao:${l.chave}`] = Number(l.n);
  return b;
}

/**
 * Indicadores da Norma DGS 020/2018 que os registos da app permitem. Sem doentes na conta o valor é `null` («sem dados»),
 * nunca 0. A hora de admissão é a do registo na app, se foi nesse dia; senão conta-se das 0h do dia de admissão.
 */
async function brutoNorma(tx: Tx, i: string, f: string, hoje: string, agora: Date): Promise<Bruto> {
  const b: Bruto = {};
  const taxa = (n: unknown, total: unknown) => (Number(total) > 0 ? arredondar((Number(n) / Number(total)) * 100) : null);
  const [c] = await linhas(
    tx,
    sql`with e as (
        select id, doente_id, data_admissao, data_alta, tipo_fecho,
          case when ${LISBOA('criado_em')} = data_admissao then criado_em
               else data_admissao::timestamp at time zone 'Europe/Lisbon' end as admitido_em
        from episodios_uhd),
      ida as (select s.id, s.saiu_em < e.admitido_em + interval '72 hours' as cedo
        from idas_su s join e on e.id = s.episodio_id where ${LISBOA('s.saiu_em')} between ${i}::date and ${f}::date),
      nutri as (select e.id, e.admitido_em, min(r.criado_em) as primeiro
        from e left join rastreios_nutricionais r on r.episodio_id = e.id
        where e.data_admissao between ${i}::date and ${f}::date group by e.id, e.admitido_em)
      select
        (select count(*)::int from e where data_alta between ${i}::date and ${f}::date) as altas,
        (select count(*)::int from e where data_alta between ${i}::date and ${f}::date and tipo_fecho = 'obito') as obitos,
        (select count(*)::int from ida) as idas,
        (select count(*)::int from ida where cedo) as idas_cedo,
        (select count(*)::int from visitas where concluida and data between ${i}::date and ${f}::date) as visitas,
        (select count(*)::int from nutri where primeiro <= admitido_em + interval '24 hours') as nutri_sim,
        (select count(*)::int from nutri where primeiro <= admitido_em + interval '24 hours'
           or admitido_em + interval '24 hours' < ${agora.toISOString()}::timestamptz) as nutri_total,
        (select count(*)::int from nutri where primeiro is not null) as nutri_registos`
  );
  b['norma:obitos'] = taxa(c.obitos, c.altas);
  b['norma:obitos_n'] = Number(c.altas);
  b['norma:idas_su'] = Number(c.idas);
  b['norma:idas_su_antes72'] = Number(c.idas_cedo);
  b['norma:idas_su_depois72'] = Number(c.idas) - Number(c.idas_cedo);
  b['norma:visitas_dia'] = arredondar(Number(c.visitas) / (diasEntre(i, f) + 1));
  // Sem nenhum rastreio registado não se sabe se não foram feitos ou se não os passaram para a app.
  b['norma:nutricao'] = Number(c.nutri_registos) > 0 ? taxa(c.nutri_sim, c.nutri_total) : null;
  b['norma:nutricao_n'] = Number(c.nutri_total);
  for (const dias of PRAZOS_REINTERNAMENTO) {
    // Só conta uma alta depois de passado o prazo: antes disso ainda não se sabe.
    const limite = somarDias(hoje, -dias);
    const [r] = await linhas(
      tx,
      sql`select count(*)::int as total, count(*) filter (where exists (
            select 1 from episodios_uhd d where d.doente_id = a.doente_id and d.id <> a.id
              and d.data_admissao between a.data_alta and a.data_alta + ${dias}::int
              and (d.data_admissao > a.data_admissao or d.criado_em > a.criado_em)))::int as n
          from episodios_uhd a
          where a.data_alta between ${i}::date and ${f}::date and a.data_alta < ${limite}::date
            and a.tipo_fecho is distinct from 'obito'`
    );
    b[`norma:reinternamento_${dias}`] = taxa(r.n, r.total);
    b[`norma:reinternamento_${dias}_n`] = Number(r.total);
  }
  const respostas = await linhas(
    tx,
    sql`select respondente as chave, count(*)::int as n, avg(nota)::float8 as media from respostas_satisfacao
        where mes between ${i}::date and ${f}::date group by respondente`
  );
  for (const quem of ['doente', 'cuidador']) {
    const r = respostas.find((x) => x.chave === quem);
    const n = Number(r?.n ?? 0);
    b[`norma:satisfacao_${quem}`] = n >= MIN_RESPOSTAS_SATISFACAO ? arredondar(Number(r!.media)) : null;
    b[`norma:satisfacao_${quem}_n`] = n;
  }
  return b;
}

async function brutoIntervalo(tx: Tx, i: string, f: string, motivos: string[], hoje: string, agora: Date): Promise<Bruto> {
  return { ...(await brutoNorma(tx, i, f, hoje, agora)), ...(await brutoReferenciacao(tx, i, f, motivos)), ...(await brutoProducao(tx, i, f)), ...(await brutoVisitas(tx, i, f)) };
}

interface Def {
  chave: string;
  rotulo: string;
  unidade: Unidade;
  nivel?: 1;
  nota?: string;
}
const def = (chave: string, rotulo: string, unidade: Unidade = 'n', extra: Partial<Def> = {}): Def => ({ chave, rotulo, unidade, ...extra });
const sub = (chave: string, rotulo: string, unidade: Unidade = 'n', nota?: string): Def => def(chave, rotulo, unidade, { nivel: 1, ...(nota ? { nota } : {}) });

/**
 * Indicadores do mês, do acumulado do ano (1 jan até ao fim do mês, cortado em hoje) e da série jan–dez
 * (cada mês calculado à parte; meses futuros a `null`). `agora` define «hoje» em Lisboa.
 */
export async function calcularSeccoes(tx: Tx, ano: number, mes: number, agora: Date): Promise<SeccaoMetricas[]> {
  const hoje = hojeLisboa(agora);
  const catalogo = await linhas(tx, sql`select codigo as chave, descricao from motivos_incumprimento order by ordem`);
  const motivos = catalogo.map((m) => String(m.chave));

  const limMes = limitesDoMes(ano, mes, hoje);
  const inicioAno = `${ano}-01-01`;
  const fimAcum = limMes ? limMes.fim : hoje;
  const mesBruto = limMes ? await brutoIntervalo(tx, limMes.inicio, limMes.fim, motivos, hoje, agora) : null;
  const acumBruto = inicioAno <= fimAcum ? await brutoIntervalo(tx, inicioAno, fimAcum, motivos, hoje, agora) : null;
  const serieBruta: (Bruto | null)[] = [];
  for (let m = 1; m <= 12; m++) {
    const l = limitesDoMes(ano, m, hoje);
    serieBruta.push(l ? await brutoIntervalo(tx, l.inicio, l.fim, motivos, hoje, agora) : null);
  }

  const construir = (d: Def): LinhaIndicador => ({
    chave: d.chave,
    rotulo: d.rotulo,
    unidade: d.unidade,
    valor: {
      mes: mesBruto ? (mesBruto[d.chave] ?? null) : null,
      acumulado: acumBruto ? (acumBruto[d.chave] ?? null) : null,
      serie: serieBruta.map((b) => (b ? (b[d.chave] ?? null) : null)),
    },
    ...(d.nivel ? { nivel: d.nivel } : {}),
    ...(d.nota ? { nota: d.nota } : {}),
  });

  const referenciacao: Def[] = [
    def('referenciados', 'Doentes referenciados'),
    def('admitidos', 'Admitidos'),
    def('nao_admitidos', 'Não admitidos'),
    ...catalogo.map((m) => sub(`motivo:${m.chave}`, String(m.descricao), 'n', NOTA_MOTIVOS)),
    sub('motivo:sem_motivo', 'Sem motivo', 'n', NOTA_MOTIVOS),
    def('taxa_admissao', 'Taxa de admissão', '%'),
  ];
  const producao: Def[] = [
    def('altas', 'Altas'),
    ...TIPOS_FECHO.map((t) => sub(`altas_fecho:${t}`, `Altas – ${LABELS_TIPO_FECHO[t]}`)),
    sub('altas_fecho:sem_tipo', 'Altas – Sem tipo de fecho'),
    ...DESTINOS_ALTA.map((d) => sub(`altas_destino:${d}`, `Destino – ${LABELS_DESTINO_ALTA[d]}`)),
    sub('altas_destino:sem_destino', 'Destino – Sem destino'),
    def('doentes_tratados', 'Doentes tratados'),
    def('dias_internamento', 'Dias de internamento', 'dias'),
    def('demora_media', 'Demora média', 'dias'),
    def('taxa_ocupacao', 'Taxa de ocupação', '%'),
    def('internados_fim', 'Doentes internados no fim do período'),
    ...CONCELHOS.map((c) => sub(`admitidos_concelho:${c}`, `Admitidos – ${c}`)),
    ...CONCELHOS.map((c) => sub(`altas_concelho:${c}`, `Altas – ${c}`)),
  ];
  const visitas: Def[] = [
    def('visitas_realizadas', 'Visitas realizadas'),
    ...COMPETENCIAS.map(([c, r]) => sub(`visitas_competencia:${c}`, r)),
    def('nao_programadas:P2', 'Visitas não programadas P2'),
    def('nao_programadas:P4', 'Visitas não programadas P4'),
    def('monitorizacoes_presenciais', 'Monitorizações presenciais'),
    def('monitorizacoes_telefonicas', 'Monitorizações telefónicas'),
    ...NIVEIS_PREVENCAO.map((n) => def(`prevencao:${n}`, `Nível de prevenção ${n}`)),
    def('km_poupados', 'Km poupados', 'km'),
  ];

  const norma: Def[] = [
    ...PRAZOS_REINTERNAMENTO.flatMap((d) => [
      def(`norma:reinternamento_${d}`, `Reinternamento na UHD até ${d} dias depois da alta`, '%', { nota: NOTA_REINTERNAMENTO }),
      sub(`norma:reinternamento_${d}_n`, 'Altas na conta'),
    ]),
    def('norma:idas_su', 'Idas não programadas à urgência', 'n', { nota: NOTA_IDAS }),
    sub('norma:idas_su_antes72', 'Nas primeiras 72 horas'),
    sub('norma:idas_su_depois72', 'Depois das 72 horas'),
    def('norma:obitos', 'Mortalidade durante o internamento na UHD', '%', { nota: NOTA_OBITOS }),
    sub('norma:obitos_n', 'Altas na conta'),
    def('norma:visitas_dia', 'Visitas por dia', 'media', { nota: 'Visitas por dia: visitas concluídas a dividir por todos os dias do período, até hoje.' }),
    def('norma:nutricao', 'Rastreio nutricional nas primeiras 24 horas', '%', { nota: NOTA_NUTRICAO }),
    sub('norma:nutricao_n', 'Admissões na conta'),
    def('norma:satisfacao_doente', 'Satisfação do doente (1 a 5)', 'media', { nota: NOTA_SATISFACAO }),
    sub('norma:satisfacao_doente_n', 'Respostas'),
    def('norma:satisfacao_cuidador', 'Satisfação do cuidador (1 a 5)', 'media', { nota: NOTA_SATISFACAO }),
    sub('norma:satisfacao_cuidador_n', 'Respostas'),
  ];

  return [
    { chave: 'referenciacao', titulo: 'Referenciação', linhas: referenciacao.map(construir) },
    { chave: 'producao', titulo: 'Produção', linhas: producao.map(construir) },
    { chave: 'visitas', titulo: 'Visitas e monitorização', linhas: visitas.map(construir) },
    { chave: 'norma', titulo: 'Indicadores da Norma DGS 020/2018', linhas: norma.map(construir) },
  ];
}
