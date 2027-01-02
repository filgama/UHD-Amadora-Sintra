import { sql, type SQL } from 'drizzle-orm';
import { somarDias } from '../../shared/datas';
import {
  amostrasBiologicas,
  avaliacoesUhd,
  candidatosSu,
  episodiosUhd,
  eventosClinicos,
  monitorizacoesVisita,
  pedidosVisitaNaoProgramada,
  registosRecusa,
} from '../db/esquema';
import { dataLisboa } from './datas';

/** Dias que um episódio fechado continua no estado (a alta só se pode anular no próprio dia e no seguinte). */
export const DIAS_EPISODIO_FECHADO = 7;
/** Dias que um candidato já decidido continua no Radar SU. */
export const DIAS_CANDIDATO_DECIDIDO = 30;
/** Dias de eventos do terreno (o aviso de leitura tardia usa 24 h). */
export const DIAS_EVENTOS = 7;

/**
 * O que o estado partilhado traz: tudo dos doentes internados e só o recente do resto. O estado vai inteiro para
 * cada ecrã e é comparado em cada comando; sem isto crescia para sempre (13 MB ao fim de um ano). O resto fica na
 * base: as Métricas e a Gestão contam sobre tudo.
 *
 * Um episódio carregado traz sempre todas as suas notas: `sincronizarNotas` renumera-as pela posição.
 */
export function janelasEstado(agora: Date): Record<
  'episodios' | 'candidatos' | 'avaliacoes' | 'recusas' | 'monitorizacoes' | 'pedidos' | 'eventos' | 'amostras',
  SQL
> {
  const hoje = dataLisboa(agora);
  const ha = (dias: number) => sql`${new Date(agora.getTime() - dias * 24 * 3600_000).toISOString()}::timestamptz`;
  const episodiosVisiveis = sql`(
    select e.id from episodios_uhd e
    where e.estado <> 'alta_concluida'
      or coalesce(e.data_alta, e.atualizado_em::date) >= ${somarDias(hoje, -DIAS_EPISODIO_FECHADO)}::date
      or exists (select 1 from pedidos_visita_nao_programada p where p.episodio_id = e.id and p.estado <> 'resolvida')
  )`;
  const candidatosVisiveis = sql`(
    select c.id from candidatos_su c
    where c.estado_triagem = 'pendente'
      or c.criado_em >= ${ha(DIAS_CANDIDATO_DECIDIDO)}
      or c.id in (select e.candidato_origem_id from episodios_uhd e where e.id in ${episodiosVisiveis})
  )`;
  return {
    episodios: sql`${episodiosUhd.id} in ${episodiosVisiveis}`,
    candidatos: sql`${candidatosSu.id} in ${candidatosVisiveis}`,
    avaliacoes: sql`(${avaliacoesUhd.candidatoId} in ${candidatosVisiveis} or ${avaliacoesUhd.episodioId} in ${episodiosVisiveis})`,
    recusas: sql`(${registosRecusa.candidatoId} in ${candidatosVisiveis} or ${registosRecusa.criadoEm} >= ${ha(DIAS_CANDIDATO_DECIDIDO)})`,
    monitorizacoes: sql`(${monitorizacoesVisita.episodioId} in ${episodiosVisiveis} or not ${monitorizacoesVisita.sincronizado})`,
    pedidos: sql`${pedidosVisitaNaoProgramada.episodioId} in ${episodiosVisiveis}`,
    eventos: sql`(${eventosClinicos.criadoEm} >= ${ha(DIAS_EVENTOS)} or not ${eventosClinicos.sincronizado})`,
    amostras: sql`(${amostrasBiologicas.estado} = 'em_transporte' or ${amostrasBiologicas.colhidaEm} >= ${ha(2)})`,
  };
}
