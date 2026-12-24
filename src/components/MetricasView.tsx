import { useEffect, useMemo, useRef, useState } from 'react';
import { MESES_PT, NOTA_MONITORIZACAO, NOTA_PRODUCAO, SEM_DADOS } from '../../shared/metricas';
import type { FormularioMetricas, LinhaIndicador, ResultadoMetricas, SeccaoMetricas } from '../../shared/metricas';
import { contar } from '../../shared/texto';
import { ErroApi } from '../api/cliente';
import { descarregarExcelMetricas, obterMetricas } from '../api/metricas';
import {
  anosDisponiveis,
  CHAVE_ESCOLHA_METRICAS,
  formatarValor,
  lerEscolha,
  notasDistintas,
  mesAtualLisboa,
  type EscolhaMetricas,
} from '../dominio/metricasUi';

import { prefixoRascunhos } from './useRascunhoGuardado';
import { EdsButton } from './eds/EdsPrimitives';
import { Campo, CAMPO, FormFicha, type EnviarFicha } from './ficha/FormFicha';

interface MetricasViewProps {
  enviar: EnviarFicha;
  perfilId: string;
  /** Um 401 segue o fluxo de sessão expirada da aplicação. */
  onSessaoExpirada: () => void;
  /** Muda para falso quando a sessão é reautenticada: recarrega os dados. */
  sessaoExpirada: boolean;
}

const CARTOES: { chave: string; titulo: string }[] = [
  { chave: 'admitidos', titulo: 'Admitidos' },
  { chave: 'altas', titulo: 'Altas' },
  { chave: 'dias_internamento', titulo: 'Dias de internamento' },
  { chave: 'taxa_ocupacao', titulo: 'Taxa de ocupação' },
];

const TITULOS_SECCAO: Record<SeccaoMetricas['chave'], string> = {
  referenciacao: 'Referenciação',
  producao: 'Produção',
  visitas: 'Visitas e monitorização',
  norma: 'Indicadores da Norma DGS 020/2018',
};

function escolhaInicial(): EscolhaMetricas {
  const atual = mesAtualLisboa();
  try {
    return lerEscolha(window.localStorage.getItem(CHAVE_ESCOLHA_METRICAS), atual);
  } catch {
    return atual;
  }
}

function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function MetricasView({ enviar, perfilId, onSessaoExpirada, sessaoExpirada }: MetricasViewProps) {
  const atual = useMemo(() => mesAtualLisboa(), []);
  const [escolha, setEscolha] = useState<EscolhaMetricas>(escolhaInicial);
  const [dados, setDados] = useState<ResultadoMetricas | null>(null);
  const [aCarregar, setACarregar] = useState(true);
  const [erro, setErro] = useState(false);
  const [erroExcel, setErroExcel] = useState(false);
  const [aExportar, setAExportar] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  /** No telemóvel só abre a primeira tabela. Guarda-se aqui para não voltar ao início ao mudar de mês. */
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});
  const ecraLargo = useMemo(() => window.matchMedia('(min-width: 1024px)').matches, []);

  /** Ref: a função muda a cada render da App e não deve provocar novo pedido. */
  const onSessaoExpiradaRef = useRef(onSessaoExpirada);
  onSessaoExpiradaRef.current = onSessaoExpirada;
  const montadoRef = useRef(true);
  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (sessaoExpirada) return;
    let cancelado = false;
    setACarregar(true);
    setErro(false);
    obterMetricas(escolha.ano, escolha.mes)
      .then((r) => {
        if (cancelado) return;
        setDados(r);
        setACarregar(false);
      })
      .catch((e: unknown) => {
        if (cancelado) return;
        setDados(null);
        setACarregar(false);
        if (e instanceof ErroApi && e.estado === 401) onSessaoExpiradaRef.current();
        else setErro(true);
      });
    return () => {
      cancelado = true;
    };
  }, [escolha.ano, escolha.mes, tentativa, sessaoExpirada]);

  const mudarEscolha = (nova: EscolhaMetricas) => {
    setEscolha(nova);
    setErroExcel(false);
    try {
      window.localStorage.setItem(CHAVE_ESCOLHA_METRICAS, JSON.stringify(nova));
    } catch {
      /* armazenamento indisponível */
    }
  };

  const exportar = async () => {
    setAExportar(true);
    setErroExcel(false);
    try {
      await descarregarExcelMetricas(escolha.ano, escolha.mes);
    } catch (e) {
      if (e instanceof ErroApi && e.estado === 401) onSessaoExpiradaRef.current();
      else if (montadoRef.current) setErroExcel(true);
    } finally {
      if (montadoRef.current) setAExportar(false);
    }
  };

  const linhas = useMemo(() => {
    const m = new Map<string, LinhaIndicador>();
    for (const s of dados?.seccoes ?? []) for (const l of s.linhas) m.set(l.chave, l);
    return m;
  }, [dados]);

  const campoClasse =
    'rounded-md border border-[var(--eds-border-subtle-divider)] bg-transparent px-2 py-1.5 text-sm text-[var(--eds-text-icon-default)]';

  return (
    <div className="space-y-5">
      <div className="eds-card p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">Métricas</h2>
          <p className="text-xs text-[var(--eds-text-icon-label)] mt-1">
            {dados
              ? `Dados até ${dados.ateDia.split('-').reverse().join('/')} · ULS Amadora/Sintra`
              : 'Indicadores mensais e acumulados · ULS Amadora/Sintra'}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="metricas-ano" className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
              Ano
            </label>
            <select
              id="metricas-ano"
              className={campoClasse}
              value={escolha.ano}
              onChange={(e) => mudarEscolha({ ...escolha, ano: Number(e.target.value) })}
            >
              {anosDisponiveis(atual.ano).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="metricas-mes" className="text-xs font-semibold text-[var(--eds-text-icon-label)]">
              Mês
            </label>
            <select
              id="metricas-mes"
              className={campoClasse}
              value={escolha.mes}
              onChange={(e) => mudarEscolha({ ...escolha, mes: Number(e.target.value) })}
            >
              {MESES_PT.map((nome, i) => (
                <option key={nome} value={i + 1}>
                  {capitalizar(nome)}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void exportar()}
            disabled={aExportar}
            className="eds-btn eds-btn-neutral"
          >
            {aExportar ? 'A exportar…' : 'Exportar Excel'}
          </button>
        </div>
      </div>

      {erroExcel && (
        <div role="alert" className="eds-card p-4 text-sm text-[var(--eds-text-icon-default)]">
          Não foi possível exportar o Excel. Tente novamente.
        </div>
      )}

      {aCarregar && (
        <div role="status" className="eds-card p-5 text-sm text-[var(--eds-text-icon-label)]">
          A carregar…
        </div>
      )}

      {!aCarregar && erro && (
        <div role="alert" className="eds-card p-5 flex flex-wrap items-center gap-3 text-sm text-[var(--eds-text-icon-default)]">
          <span>Não foi possível carregar as métricas. Tente novamente.</span>
          <button
            type="button"
            onClick={() => setTentativa((t) => t + 1)}
            className="eds-btn eds-btn-neutral"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {!aCarregar && !erro && dados && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {CARTOES.map(({ chave, titulo }) => {
              const l = linhas.get(chave);
              return (
                <div key={chave} className="eds-card p-5">
                  <div className="text-xs font-semibold text-[var(--eds-text-icon-label)]">{titulo}</div>
                  <div className="text-3xl font-bold font-mono-tabular text-[var(--eds-text-icon-default)] mt-2">
                    {l ? formatarValor(l.valor.mes, l.unidade) : '—'}
                  </div>
                  <div className="text-xs text-[var(--eds-text-icon-label)] mt-1.5">
                    Acumulado: {l ? formatarValor(l.valor.acumulado, l.unidade) : '—'}
                  </div>
                </div>
              );
            })}
          </div>

          {dados.seccoes.map((s, i) => (
            <TabelaSeccao
              key={s.chave}
              seccao={s}
              aberta={abertas[s.chave] ?? (ecraLargo || i === 0)}
              onAbrir={(aberta) => setAbertas((a) => ({ ...a, [s.chave]: aberta }))}
            />
          ))}

          <Satisfacao perfilId={perfilId} enviar={enviar} onRegistada={() => setTentativa((t) => t + 1)} />

          {dados.formularios.length > 0 && (
            <details className="eds-card p-5">
              <summary className="eds-recolher flex items-center min-h-[44px] lg:min-h-0 list-none text-[var(--eds-text-icon-default)] cursor-pointer">
                <h3 className="eds-h3 font-bold">Formulários</h3>
              </summary>
              <div className="mt-4 space-y-6">
                {dados.formularios.map((f) => (
                  <Formulario key={f.chave} formulario={f} />
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}

const NOTAS_SATISFACAO = ['Muito insatisfeito', 'Insatisfeito', 'Nem uma coisa nem outra', 'Satisfeito', 'Muito satisfeito'];

/** Longe da ficha do doente de propósito: a resposta não se liga a ninguém. */
function Satisfacao({ perfilId, enviar, onRegistada }: { perfilId: string; enviar: EnviarFicha; onRegistada: () => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <section className="eds-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">Questionário de satisfação</h3>
        {!aberto && (
          <EdsButton variant="neutral" size="touch" onClick={() => setAberto(true)}>
            Registar resposta
          </EdsButton>
        )}
      </div>
      <p className="text-xs text-[var(--eds-text-icon-label)]">
        Anónimo: guarda-se o mês, quem respondeu (doente ou cuidador) e a nota. Não escreva nomes em lado nenhum.
      </p>
      {aberto && (
        <FormFicha<{ respondente: string; nota: string }>
          rascunhoId={`${prefixoRascunhos(perfilId)}satisfacao`}
          titulo="Resposta ao questionário"
          inicial={{ respondente: '', nota: '' }}
          textoGravar="Registar"
          onGravar={async (v) => {
            const motivo = await enviar('registarSatisfacao', { respondente: v.respondente, nota: Number(v.nota) });
            if (motivo === null) onRegistada();
            return motivo;
          }}
          onFechar={() => setAberto(false)}
        >
          {(v, mudar) => (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Campo rotulo="Quem respondeu">
                <select className={CAMPO} required value={v.respondente} onChange={(e) => mudar({ respondente: e.target.value })}>
                  <option value="">Escolha</option>
                  <option value="doente">Doente</option>
                  <option value="cuidador">Cuidador</option>
                </select>
              </Campo>
              <Campo rotulo="Satisfação com a hospitalização em casa">
                <select className={CAMPO} required value={v.nota} onChange={(e) => mudar({ nota: e.target.value })}>
                  <option value="">Escolha</option>
                  {NOTAS_SATISFACAO.map((t, i) => (
                    <option key={t} value={i + 1}>
                      {i + 1} – {t}
                    </option>
                  ))}
                </select>
              </Campo>
            </div>
          )}
        </FormFicha>
      )}
    </section>
  );
}

const TH = 'text-left text-xs font-semibold text-[var(--eds-text-icon-label)] px-3 py-2';
const THN = 'text-right text-xs font-semibold text-[var(--eds-text-icon-label)] px-3 py-2';
const TD = 'px-3 py-2 text-sm text-[var(--eds-text-icon-default)]';
const TDN = `${TD} text-right font-mono-tabular whitespace-nowrap`;
const LINHA = 'border-t border-[var(--eds-border-subtle-divider)]';

function TabelaSeccao({ seccao, aberta, onAbrir }: { seccao: SeccaoMetricas; aberta: boolean; onAbrir: (aberta: boolean) => void }) {
  const titulo = TITULOS_SECCAO[seccao.chave] ?? seccao.titulo;
  const mostrar = (l: LinhaIndicador, v: number | null) =>
    v === null && seccao.chave === 'norma' ? SEM_DADOS : formatarValor(v, l.unidade);
  return (
    <details className="eds-card p-5" open={aberta} onToggle={(e) => onAbrir(e.currentTarget.open)}>
      <summary className="eds-recolher flex items-center gap-2 min-h-[44px] lg:min-h-0 cursor-pointer list-none text-[var(--eds-text-icon-default)]">
        <h3 className="eds-h3 font-bold">{titulo}</h3>
        <span className="text-xs whitespace-nowrap text-[var(--eds-text-icon-label)]">{contar(seccao.linhas.length, 'indicador', 'indicadores')}</span>
      </summary>
      <div className="overflow-x-auto mt-3">
        <table className="w-full border-collapse" aria-label={titulo}>
          <thead>
            <tr>
              <th scope="col" className={TH}>Indicador</th>
              <th scope="col" className={THN}>Mês</th>
              <th scope="col" className={THN}>Acumulado</th>
            </tr>
          </thead>
          <tbody>
            {seccao.linhas.map((l) => (
              <tr key={l.chave} className={LINHA}>
                <th scope="row" className={`${TD} font-normal text-left ${l.nivel === 1 ? 'pl-8' : ''}`}>
                  {l.rotulo}
                </th>
                <td className={TDN}>{mostrar(l, l.valor.mes)}</td>
                <td className={TDN}>{mostrar(l, l.valor.acumulado)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {notasDistintas(seccao.linhas).map((n) => (
        <p key={n} className="text-xs text-[var(--eds-text-icon-label)] mt-2">{n}</p>
      ))}
      {seccao.chave === 'producao' && <p className="text-xs text-[var(--eds-text-icon-label)] mt-2">{NOTA_PRODUCAO}</p>}
    </details>
  );
}

function Formulario({ formulario }: { formulario: FormularioMetricas }) {
  return (
    <div>
      <h4 className="font-bold text-[var(--eds-text-icon-default)]">{formulario.nome}</h4>
      <p className="text-xs text-[var(--eds-text-icon-label)] mt-1 mb-3 font-mono-tabular">
        Registos: {formatarValor(formulario.totais.registosMes, 'n')} no mês, {formatarValor(formulario.totais.registosAcum, 'n')} acumulados
        {' · '}Doentes: {formatarValor(formulario.totais.doentesMes, 'n')} no mês, {formatarValor(formulario.totais.doentesAcum, 'n')} acumulados
      </p>
      {formulario.chave === 'monitorizacao_visita' && (
        <p className="text-xs text-[var(--eds-text-icon-label)] mb-3">{NOTA_MONITORIZACAO}</p>
      )}
      <div className="space-y-4">
        {formulario.perguntas.map((p) => {
          const rotulo = `${formulario.nome}: ${p.pergunta}`;
          return (
            <div key={p.campo} className="overflow-x-auto">
              <table className="w-full border-collapse" aria-label={rotulo}>
                <caption className="text-left text-sm font-semibold text-[var(--eds-text-icon-default)] pb-1">
                  {p.pergunta}
                  {p.multipla && (
                    <span className="font-normal text-xs text-[var(--eds-text-icon-label)]"> (resposta múltipla)</span>
                  )}
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className={TH}>Resposta</th>
                    <th scope="col" className={THN}>Registos (mês)</th>
                    <th scope="col" className={THN}>Registos (acum.)</th>
                    <th scope="col" className={THN}>Doentes (mês)</th>
                    <th scope="col" className={THN}>Doentes (acum.)</th>
                  </tr>
                </thead>
                <tbody>
                  {[...p.linhas.map((l) => ({ ...l, rotulo: l.rotulo })), { valor: '__sem', rotulo: 'Sem resposta', ...p.semResposta }].map(
                    (l) => (
                      <tr key={l.valor} className={LINHA}>
                        <th scope="row" className={`${TD} font-normal text-left`}>{l.rotulo}</th>
                        <td className={TDN}>{formatarValor(l.registosMes, 'n')}</td>
                        <td className={TDN}>{formatarValor(l.registosAcum, 'n')}</td>
                        <td className={TDN}>{formatarValor(l.doentesMes, 'n')}</td>
                        <td className={TDN}>{formatarValor(l.doentesAcum, 'n')}</td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </div>
  );
}
