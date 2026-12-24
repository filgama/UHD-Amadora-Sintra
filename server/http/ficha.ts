import { LABELS_CONSCIENCIA } from '../../src/engine/news2';
import { and, asc, eq, or } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { LABELS_DESTINO_ALTA, LABELS_TIPO_FECHO } from '../../shared/alta';
import {
  LABELS_ESTADO_TRANSPORTE,
  type Acontecimento,
  type AlergiasDoente,
  type PlanoCuidados,
  type PlanoEscalada,
} from '../../shared/ficha';
import { permitirClinico } from '../../src/dominio/comandos/permissoes';
import type { Db, Tx } from '../db/cliente';
import {
  alergiasDoente,
  avaliacoesUhd,
  episodiosUhd,
  idasSu,
  rastreiosNutricionais,
  equipas,
  eventosClinicos,
  monitorizacoesVisita,
  notasEvolucao,
  pedidosTransporte,
  planosCuidados,
  planosEscalada,
  reuniaoDecisoes,
  sinaisVitais,
  tarefas,
  visitas,
} from '../db/esquema';
import { dataHoraDeLisboa } from '../../shared/datas';
import { alergiasDeLinha, decisaoDeLinha, escaladaDeLinha, planoDeLinha, tarefaDeLinha, transporteDeLinha } from '../estado/mapeadores/ficha';
import { comTransacao } from '../estado/repositorio';
import { registarAcesso } from './auditoria';

const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const dataPt = (d: string) => d.split('-').reverse().join('/');
const juntar = (...xs: (string | null | undefined | false)[]) => xs.filter(Boolean).join(' · ');
/** Meio-dia de Lisboa: o dia conhece-se, a hora não. */
const noDia = (dia: string, hora = '12:00') => dataHoraDeLisboa(new Date(`${dia}T12:00:00Z`), hora).toISOString();

const textoAlergias = (a: Omit<AlergiasDoente, 'autorNome' | 'em'> | undefined): string =>
  !a || a.estado === 'por_confirmar'
    ? 'por confirmar'
    : a.estado === 'sem_alergias'
      ? 'sem alergias conhecidas'
      : a.itens.map((i) => (i.reacao ? `${i.substancia} (${i.reacao})` : i.substancia)).join(', ');

/** O que mudou de uma versão para a outra, com o que estava antes: nada do que se escreveu desaparece. */
function mudancas<T extends object>(antes: T | undefined, depois: T, campos: [string, (x: T) => string][]): string {
  return campos
    .map(([nome, ler]) => {
      const velho = antes ? ler(antes) : '';
      const novo = ler(depois);
      if (velho === novo) return '';
      return `${nome}: ${novo || 'por definir'}${velho ? ` (antes: ${velho})` : ''}`;
    })
    .filter(Boolean)
    .join('\n');
}
const REGRESSO = { por_definir: '', sim: 'sim', nao: 'não' } as const;
const CAMPOS_PLANO: [string, (p: PlanoCuidados) => string][] = [
  ['Problemas ativos', (p) => p.problemas],
  ['Objetivos', (p) => p.objetivos],
  ['Critérios de alta', (p) => p.criteriosAlta],
  ['Destino previsto', (p) => (p.destinoPrevisto ? LABELS_DESTINO_ALTA[p.destinoPrevisto] : '')],
  ['Alta prevista', (p) => (p.previsaoAlta ? dataPt(p.previsaoAlta) : '')],
];
const CAMPOS_ESCALADA: [string, (p: PlanoEscalada) => string][] = [
  ['Sinais de alarme', (p) => p.sinaisAlarme],
  ['O que fazer', (p) => p.oQueFazer],
  ['Contacto', (p) => p.contacto],
  ['O que o doente deseja', (p) => p.desejos],
  ['Aceita regressar ao hospital', (p) => REGRESSO[p.aceitaRegresso]],
  ['Limites ao tratamento', (p) => (p.limites === 'por_definir' ? '' : p.limites === 'sem_limites' ? 'sem limites' : p.limitesTexto)],
];

/** Tudo o que se registou sobre um internamento, do mais recente para o mais antigo. Não guarda nada de novo. */
async function linhaDoTempo(tx: Tx, ep: typeof episodiosUhd.$inferSelect): Promise<Acontecimento[]> {
  const r: Acontecimento[] = [];
  const nomeEquipa = new Map((await tx.select({ id: equipas.id, nome: equipas.nome }).from(equipas)).map((e) => [e.id, e.nome]));

  r.push({ em: noDia(ep.dataAdmissao, '00:00'), aproximada: true, tipo: 'internamento', titulo: 'Admissão na UHD', detalhe: ep.diagnostico });
  if (ep.dataAlta) {
    r.push({
      em: ep.altaRegistadaEm?.toISOString() ?? noDia(ep.dataAlta),
      ...(!ep.altaRegistadaEm && { aproximada: true as const }),
      tipo: 'internamento',
      titulo: ep.tipoFecho ? LABELS_TIPO_FECHO[ep.tipoFecho] : 'Alta',
      detalhe: juntar(`Dia ${dataPt(ep.dataAlta)}`, ep.destinoAlta && LABELS_DESTINO_ALTA[ep.destinoAlta], ep.observacaoAlta),
      ...(ep.altaRegistadaPor && { autor: ep.altaRegistadaPor }),
    });
  }

  for (const a of await tx
    .select()
    .from(avaliacoesUhd)
    .where(or(eq(avaliacoesUhd.episodioId, ep.id), ep.candidatoOrigemId ? eq(avaliacoesUhd.candidatoId, ep.candidatoOrigemId) : undefined))) {
    r.push({ em: a.criadoEm.toISOString(), aproximada: true, tipo: 'internamento', titulo: 'Avaliação UHD', autor: a.registadoPorNome });
  }

  for (const v of await tx.select().from(visitas).where(eq(visitas.episodioId, ep.id))) {
    if (!v.checkInAt && !v.checkOutAt && !v.concluida) continue;
    const hora = (v.checkInAt ?? v.checkOutAt)?.slice(0, 5);
    r.push({
      em: noDia(v.data, hora),
      ...(!hora && { aproximada: true as const }),
      tipo: 'visita',
      titulo: v.concluida ? 'Visita feita' : 'Visita começada',
      detalhe: juntar(v.checkInAt && `chegada ${v.checkInAt.slice(0, 5)}`, v.checkOutAt && `saída ${v.checkOutAt.slice(0, 5)}`),
    });
  }

  for (const s of await tx.select().from(sinaisVitais).where(eq(sinaisVitais.episodioId, ep.id))) {
    r.push({
      em: (s.medidoEm ?? s.registadoEm).toISOString(),
      ...(!s.medidoEm && { aproximada: true as const }),
      tipo: 'sinais',
      titulo: 'Sinais vitais',
      detalhe: juntar(
        `PA ${s.pas}/${s.pad}`,
        `FC ${s.fc}`,
        `SpO₂ ${s.spo2}%`,
        `${s.temp.toFixed(1)} °C`,
        s.lactato !== null && `lactato ${s.lactato}`,
        s.pcr !== null && `PCR ${s.pcr}`,
        s.fr !== null && `FR ${s.fr}`,
        s.oxigenio !== null && (s.oxigenio ? 'com oxigénio' : 'sem oxigénio'),
        s.consciencia !== null && `consciência: ${LABELS_CONSCIENCIA[s.consciencia].toLowerCase()}`,
      ),
    });
  }

  for (const n of await tx.select().from(notasEvolucao).where(eq(notasEvolucao.episodioId, ep.id))) {
    r.push({
      em: n.criadoEm.toISOString(),
      ...(n.autorNome === null && { aproximada: true as const }),
      tipo: 'nota',
      titulo: 'Nota',
      detalhe: n.texto,
      ...(n.autorNome !== null && { autor: n.autorNome }),
    });
  }

  for (const m of await tx.select().from(monitorizacoesVisita).where(eq(monitorizacoesVisita.episodioId, ep.id))) {
    const dados = m.dados as { observacoes?: string };
    r.push({
      em: m.criadoEm.toISOString(),
      aproximada: true,
      tipo: 'monitorizacao',
      titulo: `Monitorização ${juntar(m.incluiPresencial && 'presencial', m.incluiTelefonica && 'telefónica')}`,
      detalhe: juntar(m.nivelPrevencao && `nível ${m.nivelPrevencao}`, dados.observacoes) || undefined,
      autor: m.autorNome,
    });
  }

  // Do registo do terreno só entra o que não vem já de outra tabela.
  for (const e of await tx.select().from(eventosClinicos).where(eq(eventosClinicos.episodioId, ep.id))) {
    if (!['administracao_terapeutica', 'colheita_sangue', 'atraso_cascata', 'recolha_equipamento'].includes(e.tipo)) continue;
    r.push({
      em: e.criadoEm.toISOString(),
      ...(e.criadoOffline && { aproximada: true as const }),
      tipo: 'visita',
      titulo: e.resumo,
      detalhe: e.criadoOffline ? `Registado sem rede às ${e.timestampRotulo}` : undefined,
    });
  }

  const versoes = <L extends { versao: number }, T extends { autorNome: string; em: string }>(
    linhas: L[],
    ler: (l: L) => T,
    titulo: string,
    detalhe: (antes: T | undefined, depois: T) => string,
  ) =>
    linhas.map(ler).forEach((atual, i, todas) =>
      r.push({ em: atual.em, tipo: 'plano', titulo, detalhe: detalhe(todas[i - 1], atual) || 'Revisto, sem alterações', autor: atual.autorNome }),
    );
  versoes(
    await tx.select().from(planosCuidados).where(eq(planosCuidados.episodioId, ep.id)).orderBy(asc(planosCuidados.versao)),
    planoDeLinha,
    'Plano de cuidados',
    (a, d) => mudancas(a, d, CAMPOS_PLANO),
  );
  versoes(
    await tx.select().from(planosEscalada).where(eq(planosEscalada.episodioId, ep.id)).orderBy(asc(planosEscalada.versao)),
    escaladaDeLinha,
    'Plano se piorar',
    (a, d) => mudancas(a, d, CAMPOS_ESCALADA),
  );
  versoes(
    await tx.select().from(alergiasDoente).where(eq(alergiasDoente.doenteId, ep.doenteId)).orderBy(asc(alergiasDoente.versao)),
    alergiasDeLinha,
    'Alergias',
    (a, d) => mudancas(a, d, [['Alergias', textoAlergias]]),
  );

  for (const l of await tx.select().from(reuniaoDecisoes).where(and(eq(reuniaoDecisoes.episodioId, ep.id)))) {
    const d = decisaoDeLinha(l);
    r.push({
      em: d.em,
      tipo: 'reuniao',
      titulo: `${d.depoisDeFechada ? 'Decisão depois da reunião' : 'Reunião'}: ${d.visita ? 'visita hoje' : 'sem visita hoje'}`,
      detalhe: juntar(
        d.motivo,
        d.equipaId && nomeEquipa.get(d.equipaId),
        d.previsaoAlta && `alta prevista ${dataPt(d.previsaoAlta)}`,
        d.nota,
      ) || undefined,
      autor: d.autorNome,
    });
  }
  for (const l of await tx.select().from(tarefas).where(eq(tarefas.episodioId, ep.id))) {
    const t = tarefaDeLinha(l);
    r.push({ em: t.em, tipo: 'reuniao', titulo: 'Tarefa criada', detalhe: juntar(t.texto, `responsável: ${t.responsavel}`), autor: t.autorNome });
    if (t.concluidaEm) r.push({ em: t.concluidaEm, tipo: 'reuniao', titulo: 'Tarefa concluída', detalhe: t.texto, autor: t.concluidaPor });
  }
  for (const l of await tx.select().from(pedidosTransporte).where(eq(pedidosTransporte.episodioId, ep.id))) {
    const t = transporteDeLinha(l);
    for (const p of t.passos) {
      r.push({
        em: p.em,
        tipo: 'transporte',
        titulo: `Transporte: ${LABELS_ESTADO_TRANSPORTE[p.estado].toLowerCase()}`,
        detalhe: juntar(t.motivo, t.destino, t.urgente && 'urgente'),
        autor: p.por,
      });
    }
  }
  for (const i of await tx.select().from(idasSu).where(eq(idasSu.episodioId, ep.id))) {
    r.push({ em: i.saiuEm.toISOString(), tipo: 'hospital', titulo: 'Foi para o hospital', detalhe: i.causa, autor: i.autorNome });
    if (i.voltouEm) r.push({ em: i.voltouEm.toISOString(), tipo: 'hospital', titulo: 'Voltou a casa', autor: i.voltouPor ?? undefined });
  }
  for (const n of await tx.select().from(rastreiosNutricionais).where(eq(rastreiosNutricionais.episodioId, ep.id))) {
    r.push({
      em: n.criadoEm.toISOString(),
      tipo: 'plano',
      titulo: 'Rastreio nutricional',
      detalhe: n.emRisco ? 'Com risco' : 'Sem risco',
      autor: n.autorNome,
    });
  }
  return r.sort((a, b) => b.em.localeCompare(a.em));
}

export function rotasFicha(db: Db): Router {
  const r = Router();
  r.get('/episodios/:id/ficha', async (req, res, next) => {
    try {
      // IT não vê dados clínicos.
      if (!permitirClinico(req.perfil!)) {
        res.status(403).json({ erro: 'proibido' });
        return;
      }
      const id = idSchema.safeParse(req.params.id);
      const acontecimentos = id.success
        ? await comTransacao(db, async (tx) => {
            const [ep] = await tx.select().from(episodiosUhd).where(eq(episodiosUhd.id, id.data));
            if (!ep) return null;
            await registarAcesso(tx, { utilizadorId: req.perfil!.id, acao: 'leitura_ficha', entidade: 'episodio', entidadeId: ep.id, ip: req.ip });
            return linhaDoTempo(tx, ep);
          })
        : null;
      if (!acontecimentos) {
        res.status(404).json({ erro: 'nao_encontrado' });
        return;
      }
      res.set('Cache-Control', 'no-store').json({ acontecimentos });
    } catch (e) {
      next(e);
    }
  });
  return r;
}
