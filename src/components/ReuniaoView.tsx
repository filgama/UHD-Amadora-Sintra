import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { dataLisboa, horaLisboa } from '../../shared/datas';
import type { PedidoTransporte, Reuniao, Tarefa } from '../../shared/ficha';
import { reuniaoDoDia, semDecisao } from '../dominio/comandos/reuniao';
import { eMedico } from '../dominio/comandos/permissoes';
import { dataPrevista, dataPt, textoPrevisaoAlta } from '../dominio/fichaUi';
import { naRota, precisaDeVisita } from '../engine/rota';
import type { EpisodioUHD, EquipaTurno, PerfilUtilizador } from '../types/uhd';
import { SituacaoDoente, UltimosSinais, versaoFicha } from './FichaDoenteView';
import { prefixoRascunhos } from './useRascunhoGuardado';
import { Campo, CAMPO, FormFicha, Seccao, type EnviarFicha } from './ficha/FormFicha';
import { LinhaDoTempo } from './ficha/LinhaDoTempo';
import { AvisoAlergias, ListaTarefas, SeccaoAlergias, SeccaoEscalada, SeccaoPlano, SeccaoTarefas } from './ficha/SeccoesFicha';
import { EdsBadge, EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';
import { ordemClinica } from '../engine/situacaoClinica';
import { contar } from '../../shared/texto';

interface ReuniaoViewProps {
  perfil: PerfilUtilizador;
  episodios: EpisodioUHD[];
  equipas: EquipaTurno[];
  reunioes: Reuniao[];
  tarefas: Tarefa[];
  transportes: PedidoTransporte[];
  candidatosPendentes: number;
  capacidade: number;
  telefone: string;
  sessaoExpirada: boolean;
  onSessaoExpirada: () => void;
  enviar: EnviarFicha;
}

const nomeCurto = (e?: EquipaTurno) => e?.nome.split('·')[0].trim() ?? '';

export function ReuniaoView(p: ReuniaoViewProps) {
  const hoje = dataLisboa(new Date());
  const reuniao = reuniaoDoDia(p, hoje);
  const anterior = p.reunioes.find((r) => r.data < hoje);
  const internados = useMemo(
    () =>
      p.episodios
        .filter((e) => e.estado !== 'alta_concluida')
        .sort(ordemClinica),
    [p.episodios],
  );
  // `null` = resumo. Começa no resumo; ao iniciar passa ao primeiro doente.
  const [atualId, setAtualId] = useState<string | null>(null);
  /** Ordem fixada ao começar: decidir não faz os doentes trocarem de lugar à frente da equipa. */
  const [ordem, setOrdem] = useState<string[]>([]);
  const lista = useMemo(() => {
    const novos = internados.filter((e) => !ordem.includes(e.id));
    return [...ordem.map((id) => internados.find((e) => e.id === id)).filter((e): e is EpisodioUHD => Boolean(e)), ...novos];
  }, [internados, ordem]);
  const area = useRef<HTMLDivElement>(null);

  const irPara = (id: string | null) => {
    if (area.current?.querySelector('[data-por-gravar]') && !window.confirm('Há texto por gravar neste doente. Mudar sem gravar?')) return;
    if (ordem.length === 0) setOrdem(internados.map((e) => e.id));
    setAtualId(id);
    window.scrollTo({ top: 0 });
  };

  const cabecalho = (
    <div>
      <h2 className="eds-h3 font-bold text-[var(--eds-text-icon-default)]">Reunião de {dataPt(hoje)}</h2>
      <p className="text-sm text-[var(--eds-text-icon-label)]">
        {internados.length} de {p.capacidade} camas ocupadas, {Math.max(0, p.capacidade - internados.length)} livres ·{' '}
        {contar(p.candidatosPendentes, 'candidato', 'candidatos')} por avaliar no Radar SU
      </p>
    </div>
  );

  if (!reuniao) {
    return (
      <div className="eds-card p-5 space-y-4 max-w-2xl">
        {cabecalho}
        <FormFicha<{ presentes: string }>
          rascunhoId={`${prefixoRascunhos(p.perfil.id)}reuniao:${hoje}`}
          titulo="Iniciar reunião"
          inicial={{ presentes: '' }}
          textoGravar="Iniciar reunião"
          onGravar={async (v) => {
            const motivo = await p.enviar('iniciarReuniao', v);
            if (motivo === null) irPara(internados[0]?.id ?? null);
            return motivo;
          }}
          onFechar={() => undefined}
        >
          {(v, mudar) => (
            <Campo rotulo="Quem está presente">
              <input className={CAMPO} required maxLength={500} value={v.presentes} onChange={(e) => mudar({ presentes: e.target.value })} />
            </Campo>
          )}
        </FormFicha>
        <p className="text-xs text-[var(--eds-text-icon-label)]">Pode interromper e continuar: cada decisão fica gravada no momento.</p>
      </div>
    );
  }

  const indice = lista.findIndex((e) => e.id === atualId);
  const doente = indice >= 0 ? lista[indice] : undefined;

  return (
    <div className="space-y-4">
      <div className="eds-card p-5 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          {cabecalho}
          <p className="text-xs">
            Presentes: {reuniao.presentes}.{' '}
            {reuniao.fechadaEm
              ? `Fechada por ${reuniao.fechadaPor} às ${horaLisboa(new Date(reuniao.fechadaEm))}. O que mudar agora fica como decisão nova.`
              : `Iniciada por ${reuniao.iniciadaPor} às ${horaLisboa(new Date(reuniao.iniciadaEm))}.`}
          </p>
        </div>
        {doente && (
          <EdsButton variant="neutral" size="touch" onClick={() => irPara(null)}>
            {reuniao.fechadaEm ? 'Ver resumo' : 'Resumo e fechar'}
          </EdsButton>
        )}
      </div>

      {!doente ? (
        <Resumo {...p} reuniao={reuniao} lista={lista} onAbrir={irPara} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[15rem_1fr] gap-4 items-start">
          <nav aria-label="Doentes" className="eds-card overflow-hidden max-lg:hidden">
            <ol>
              {lista.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    aria-current={e.id === doente.id}
                    onClick={() => irPara(e.id)}
                    className={`w-full px-4 py-3 text-left text-sm cursor-pointer border-b border-[var(--eds-border-subtle-divider)] hover:bg-[var(--eds-state-hovered-alt-neutral)] ${
                      e.id === doente.id ? 'bg-[var(--eds-background-selected)] font-semibold' : ''
                    }`}
                  >
                    <span className="block truncate">{e.nome}</span>
                    <EstadoDecisao e={e} />
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <article ref={area} key={doente.id} className="eds-card p-5 min-w-0" aria-label={doente.nome}>
            <div className="flex items-center justify-between gap-2 pb-4">
              <EdsButton variant="ghost" size="touch" disabled={indice === 0} onClick={() => irPara(lista[indice - 1].id)}>
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Anterior
              </EdsButton>
              <span className="text-xs tabular-nums text-[var(--eds-text-icon-label)]">
                {indice + 1} de {lista.length}
              </span>
              <EdsButton variant="ghost" size="touch" onClick={() => irPara(lista[indice + 1]?.id ?? null)}>
                {indice + 1 < lista.length ? 'Seguinte' : 'Resumo'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </EdsButton>
            </div>

            <header className="space-y-2 pb-5">
              <h3 className="!text-xl font-bold break-words">{doente.nome}</h3>
              <p className="text-sm">
                {doente.idade} anos · {doente.diagnostico} · Dia {doente.diaInternamento} · {textoPrevisaoAlta(doente)}
              </p>
              <div className="flex flex-wrap gap-2">
                <AvisoAlergias episodio={doente} />
                <SituacaoDoente episodio={doente} />
              </div>
              <UltimosSinais episodio={doente} />
            </header>

            <Seccao titulo="Decisão de hoje">
              <Decisao
                key={doente.decisaoHoje?.id ?? 'sem'}
                doente={doente}
                equipas={p.equipas}
                perfil={p.perfil}
                enviar={p.enviar}
                onSeguinte={() => irPara(lista[indice + 1]?.id ?? null)}
              />
            </Seccao>
            <Seccao titulo={anterior ? `Desde a reunião de ${dataPt(anterior.data)}` : 'O que se passou'}>
              <LinhaDoTempo
                episodioId={doente.id}
                versao={versaoFicha(doente, p.tarefas, p.transportes)}
                desde={anterior ? (anterior.fechadaEm ?? anterior.iniciadaEm) : new Date(Date.parse(reuniao.iniciadaEm) - 86_400_000).toISOString()}
                sessaoExpirada={p.sessaoExpirada}
                onSessaoExpirada={p.onSessaoExpirada}
              />
            </Seccao>
            <SeccaoTarefas episodio={doente} perfil={p.perfil} soLeitura={false} enviar={p.enviar} tarefas={p.tarefas} />
            <SeccaoPlano episodio={doente} perfil={p.perfil} soLeitura={false} enviar={p.enviar} />
            <SeccaoEscalada episodio={doente} perfil={p.perfil} soLeitura={false} enviar={p.enviar} telefone={p.telefone} />
            <SeccaoAlergias episodio={doente} perfil={p.perfil} soLeitura={false} enviar={p.enviar} />
          </article>
        </div>
      )}
    </div>
  );
}

function EstadoDecisao({ e }: { e: EpisodioUHD }) {
  const d = e.decisaoHoje;
  const texto = !d ? 'Sem decisão' : d.visita ? 'Visita hoje' : naRota(e) ? 'Voltou à rota' : 'Sem visita hoje';
  return (
    <span className={`block text-xs font-normal ${d ? 'text-[var(--eds-text-icon-label)]' : 'text-[var(--eds-text-icon-orange)]'}`}>{texto}</span>
  );
}

interface ValorDecisao {
  visita: '' | 'sim' | 'nao';
  motivo: string;
  equipaId: string;
  alta: 'mantem' | 'muda';
  previsaoAlta: string;
  nota: string;
}

function Decisao({
  doente,
  equipas,
  perfil,
  enviar,
  onSeguinte,
}: {
  doente: EpisodioUHD;
  equipas: EquipaTurno[];
  perfil: PerfilUtilizador;
  enviar: EnviarFicha;
  onSeguinte: () => void;
}) {
  const d = doente.decisaoHoje;
  const [mudar, setMudar] = useState(!d);
  const emAlerta = precisaDeVisita(doente);
  const visitaComecou = Boolean(doente.checkInAt) || doente.visitaConcluidaHoje;
  if (d && !mudar) {
    return (
      <div className="space-y-2">
        <p className="text-sm">
          <strong>{d.visita ? 'Visita hoje' : 'Sem visita hoje'}</strong>
          {d.visita ? ` · ${nomeCurto(equipas.find((e) => e.id === doente.equipaId))}` : ` · ${d.motivo}`}
          {d.previsaoAlta && ` · alta prevista ${dataPt(d.previsaoAlta)}`}
        </p>
        {!d.visita && naRota(doente) && (
          <p className="text-sm font-semibold text-[var(--eds-text-icon-orange)]">Voltou à rota: a situação mudou depois desta decisão.</p>
        )}
        {d.nota && <p className="text-sm whitespace-pre-wrap break-words">{d.nota}</p>}
        <p className="text-xs text-[var(--eds-text-icon-label)]">
          {d.autorNome}, às {horaLisboa(new Date(d.em))}
          {d.depoisDeFechada && ' (depois de fechada a reunião)'}
        </p>
        <div className="flex flex-wrap gap-2">
          <EdsButton variant="primary" size="touch" onClick={onSeguinte}>
            Continuar
          </EdsButton>
          <EdsButton variant="neutral" size="touch" onClick={() => setMudar(true)}>
            Mudar decisão
          </EdsButton>
        </div>
      </div>
    );
  }
  return (
    <FormFicha<ValorDecisao>
      rascunhoId={`${prefixoRascunhos(perfil.id)}decisao:${doente.id}:${d?.id ?? 'sem'}`}
      titulo="Decisão de hoje"
      inicial={{ visita: '', motivo: '', equipaId: doente.equipaId, alta: 'mantem', previsaoAlta: dataPrevista(doente, new Date()) ?? '', nota: '' }}
      textoGravar="Gravar decisão"
      onGravar={(v) => {
        if (!v.visita) return Promise.resolve('Escolha se há visita hoje.');
        if (v.alta === 'muda' && !v.previsaoAlta) return Promise.resolve('Indique a nova data prevista de alta.');
        return enviar('registarDecisaoReuniao', {
          episodioId: doente.id,
          decisaoAnteriorId: d?.id ?? null,
          visita: v.visita === 'sim',
          ...(v.visita === 'sim' ? { equipaId: v.equipaId } : { motivo: v.motivo }),
          ...(v.alta === 'muda' && { previsaoAlta: v.previsaoAlta }),
          nota: v.nota.trim() || undefined,
        });
      }}
      onFechar={() => setMudar(!d)}
    >
      {(v, alterar) => (
        <>
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold">Visita hoje?</legend>
            <div className="flex gap-2">
              {(['sim', 'nao'] as const).map((o) => (
                <label
                  key={o}
                  className={`flex-1 sm:flex-none sm:w-32 min-h-[44px] flex items-center justify-center gap-2 border rounded-[var(--eds-shape-small)] text-sm font-semibold cursor-pointer has-[:focus-visible]:outline-2 has-[:disabled]:opacity-50 ${
                    v.visita === o
                      ? 'border-[var(--eds-border-container-selected)] bg-[var(--eds-background-selected)]'
                      : 'border-[var(--eds-border-default)] bg-[var(--eds-background-fill-01)]'
                  }`}
                >
                  <input
                    type="radio"
                    name={`visita-${doente.id}`}
                    checked={v.visita === o}
                    disabled={o === 'nao' && (visitaComecou || (emAlerta && !eMedico(perfil)))}
                    onChange={() => alterar({ visita: o })}
                  />
                  {o === 'sim' ? 'Sim' : 'Não'}
                </label>
              ))}
            </div>
            {visitaComecou ? (
              <p className="text-xs">A visita de hoje já começou ou já foi feita.</p>
            ) : (
              emAlerta && (
                <p className="text-xs text-[var(--eds-text-icon-orange)]">
                  O doente está em alerta ou tem um pedido de visita: só um médico pode decidir que não há visita, com justificação.
                </p>
              )
            )}
          </fieldset>
          {v.visita === 'nao' && (
            <Campo rotulo={emAlerta ? 'Justificação do médico' : 'Motivo'}>
              <input className={CAMPO} required maxLength={500} value={v.motivo} onChange={(e) => alterar({ motivo: e.target.value })} />
            </Campo>
          )}
          {v.visita === 'sim' && !visitaComecou && (
            <Campo rotulo="Quem vai">
              <select className={CAMPO} value={v.equipaId} onChange={(e) => alterar({ equipaId: e.target.value })}>
                {equipas
                  .filter((e) => e.ativa || e.id === doente.equipaId)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nome}
                      {!e.ativa && ' (indisponível)'}
                    </option>
                  ))}
              </select>
            </Campo>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Campo rotulo="Alta prevista">
              <select className={CAMPO} value={v.alta} onChange={(e) => alterar({ alta: e.target.value as ValorDecisao['alta'] })}>
                <option value="mantem">Fica como está: {textoPrevisaoAlta(doente)}</option>
                <option value="muda">Confirmar ou mudar a data</option>
              </select>
            </Campo>
            {v.alta === 'muda' && (
              <Campo rotulo="Data" ajuda="É uma previsão. A alta regista-se à parte, em Internados.">
                <input
                  type="date"
                  className={CAMPO}
                  min={dataLisboa(new Date())}
                  value={v.previsaoAlta}
                  onChange={(e) => alterar({ previsaoAlta: e.target.value })}
                />
              </Campo>
            )}
          </div>
          <Campo rotulo="Nota curta (opcional)">
            <textarea className={CAMPO} rows={2} maxLength={2000} value={v.nota} onChange={(e) => alterar({ nota: e.target.value })} />
          </Campo>
        </>
      )}
    </FormFicha>
  );
}

function Resumo({ reuniao, lista, onAbrir, ...p }: ReuniaoViewProps & { reuniao: Reuniao; lista: EpisodioUHD[]; onAbrir: (id: string | null) => void }) {
  const [erro, setErro] = useState<string | null>(null);
  const [aFechar, setAFechar] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const faltam = semDecisao(lista);
  useEffect(() => setConfirmar(false), [faltam.length]);
  const nome = (id: string) => p.episodios.find((e) => e.id === id)?.nome ?? 'Doente';
  const visitas = lista.filter(naRota);
  const fora = lista.filter((e) => !naRota(e));
  const altas = lista.filter((e) => e.previsaoAltaDias !== null && e.previsaoAltaDias <= 1);
  const abertas = p.tarefas.filter((t) => !t.concluidaEm);
  const Doentes = ({ titulo, doentes, extra }: { titulo: string; doentes: EpisodioUHD[]; extra: (e: EpisodioUHD) => string }) => (
    <Seccao titulo={`${titulo} (${doentes.length})`}>
      {doentes.length === 0 ? (
        <p className="text-sm text-[var(--eds-text-icon-label)]">Nenhum.</p>
      ) : (
        <ul>
          {doentes.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => onAbrir(e.id)} className="w-full min-h-[44px] py-2 text-left text-sm cursor-pointer hover:bg-[var(--eds-state-hovered-alt-neutral)]">
                <span className="font-semibold">{e.nome}</span>
                <span className="block text-xs text-[var(--eds-text-icon-label)]">{extra(e)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Seccao>
  );
  const fechar = async () => {
    if (faltam.length > 0 && !confirmar) {
      setConfirmar(true);
      return;
    }
    setAFechar(true);
    setErro(await p.enviar('fecharReuniao', { reuniaoId: reuniao.id, ...(confirmar && { confirmarSemDecisao: true }) }));
    setAFechar(false);
  };
  return (
    <div className="eds-card p-5">
      {faltam.length > 0 && (
        <EdsSystemNotification severity="warning" title={`${contar(faltam.length, 'doente', 'doentes')} sem decisão`} className="mb-5">
          <div className="text-xs space-y-2">
            <p>{faltam.map((e) => e.nome).join(', ')}. Ficam na rota.</p>
            <EdsButton variant="neutral" size="sm" onClick={() => onAbrir(faltam[0].id)}>
              {faltam.length === lista.length ? 'Começar' : 'Continuar'}
            </EdsButton>
          </div>
        </EdsSystemNotification>
      )}
      <Doentes
        titulo="Visitas de hoje"
        doentes={visitas}
        extra={(e) =>
          [nomeCurto(p.equipas.find((x) => x.id === e.equipaId)), e.visitaConcluidaHoje ? 'visita feita' : '', e.decisaoHoje ? '' : 'sem decisão', e.decisaoHoje?.nota ?? '']
            .filter(Boolean)
            .join(' · ')
        }
      />
      <Doentes
        titulo="Sem visita hoje"
        doentes={fora}
        extra={(e) => (e.estado === 'alerta_su' ? 'A caminho do hospital' : `${e.decisaoHoje?.motivo} (${e.decisaoHoje?.autorNome})`)}
      />
      <Doentes titulo="Alta prevista até amanhã" doentes={altas} extra={textoPrevisaoAlta} />
      <Seccao titulo={`Tarefas por fazer (${abertas.length})`}>
        <ListaTarefas tarefas={abertas} nomeDoente={nome} enviar={p.enviar} />
      </Seccao>
      {reuniao.fechadaEm ? (
        reuniao.semDecisao.length > 0 && (
          <p className="pt-4 text-sm">
            <EdsBadge severity="mid">Fechada sem decisão</EdsBadge> {reuniao.semDecisao.map(nome).join(', ')}
          </p>
        )
      ) : (
        <div className="pt-5 border-t border-[var(--eds-border-subtle-divider)] space-y-3">
          {erro && (
            <p role="alert" className="text-sm font-semibold text-[var(--eds-text-icon-red)]">
              {erro}
            </p>
          )}
          {confirmar && (
            <p role="alert" className="text-sm font-semibold text-[var(--eds-text-icon-orange)]">
              Vai fechar com {contar(faltam.length, 'doente', 'doentes')} sem decisão. A visita mantém-se e o resumo guarda os nomes.
            </p>
          )}
          <EdsButton variant="primary" size="touch" disabled={aFechar} onClick={() => void fechar()}>
            {aFechar ? 'A fechar…' : confirmar ? 'Fechar assim' : 'Fechar reunião'}
          </EdsButton>
        </div>
      )}
    </div>
  );
}
