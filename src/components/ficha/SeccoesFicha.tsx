import { useState } from 'react';
import { Phone } from 'lucide-react';
import { DESTINOS_ALTA, LABELS_DESTINO_ALTA, type DestinoAlta } from '../../../shared/alta';
import { dataLisboa, quandoLisboa } from '../../../shared/datas';
import {
  LABELS_ESTADO_TRANSPORTE,
  PASSO_SEGUINTE,
  type EstadoAlergias,
  type EstadoLimites,
  type PedidoTransporte,
  type PlanoCuidados,
  type PlanoEscalada,
  type RespostaRegresso,
  type Tarefa,
} from '../../../shared/ficha';
import { eMedico } from '../../dominio/comandos/permissoes';
import { dataPrevista, dataPt, textoAlergias, textoPrevisaoAlta, textoRevisto } from '../../dominio/fichaUi';
import { LABELS_TIPO_TRANSPORTE_UHD } from '../../engine/uhdAssessment';
import type { EpisodioUHD, PerfilUtilizador, TipoTransporteUHD } from '../../types/uhd';
import { prefixoRascunhos } from '../useRascunhoGuardado';
import { EdsBadge, EdsButton } from '../eds/EdsPrimitives';
import { BotaoEditar, Campo, CAMPO, FormFicha, Linha, QuemEscreveu, Seccao, type EnviarFicha } from './FormFicha';

export interface PropsSeccao {
  episodio: EpisodioUHD;
  perfil: PerfilUtilizador;
  /** Doente com alta: a ficha é só de leitura. */
  soLeitura: boolean;
  enviar: EnviarFicha;
}

export const rascunhoDe = (p: Omit<PropsSeccao, 'enviar'>, parte: string) => `${prefixoRascunhos(p.perfil.id)}ficha:${parte}:${p.episodio.id}`;

// ------------------------------------------------------------------ alergias

/** Sempre à vista. «Por confirmar» é um aviso, nunca o mesmo que «não tem». */
export function AvisoAlergias({ episodio }: { episodio: EpisodioUHD }) {
  const estado = episodio.alergias?.estado ?? 'por_confirmar';
  return (
    <EdsBadge severity={estado === 'com_alergias' ? 'high' : estado === 'por_confirmar' ? 'mid' : 'neutral'}>
      <span className="whitespace-normal text-left">Alergias: {textoAlergias(episodio.alergias)}</span>
    </EdsBadge>
  );
}

export function SeccaoAlergias(p: PropsSeccao) {
  const [editar, setEditar] = useState(false);
  const a = p.episodio.alergias;
  return (
    <Seccao titulo="Alergias" acao={!p.soLeitura && !editar && <BotaoEditar onClick={() => setEditar(true)}>{a ? 'Alterar' : 'Registar'}</BotaoEditar>}>
      {editar ? (
        <FormFicha<{ estado: EstadoAlergias; itens: { substancia: string; reacao: string }[] }>
          rascunhoId={rascunhoDe(p, 'alergias')}
          titulo="Alergias"
          inicial={{ estado: a?.estado ?? 'por_confirmar', itens: a?.itens ?? [] }}
          versaoAtual={a?.versao}
          ultimo={a}
          atual={textoAlergias(a)}
          onGravar={(v, versao) =>
            p.enviar('registarAlergias', {
              episodioId: p.episodio.id,
              versao,
              estado: v.estado,
              itens: v.itens.filter((i) => i.substancia.trim() || i.reacao.trim()),
            })
          }
          onFechar={() => setEditar(false)}
        >
          {(v, mudar) => (
            <>
              <Campo rotulo="O doente tem alergias?">
                <select
                  className={CAMPO}
                  value={v.estado}
                  onChange={(e) => {
                    const estado = e.target.value as EstadoAlergias;
                    mudar({ estado, ...(estado === 'com_alergias' && v.itens.length === 0 && { itens: [{ substancia: '', reacao: '' }] }) });
                  }}
                >
                  <option value="por_confirmar">Por confirmar</option>
                  <option value="sem_alergias">Sem alergias conhecidas</option>
                  <option value="com_alergias">Com alergias</option>
                </select>
              </Campo>
              {v.itens.map((item, i) => {
                const mudarItem = (novo: object) => mudar({ itens: v.itens.map((x, j) => (j === i ? { ...x, ...novo } : x)) });
                return (
                  <div key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
                    <Campo rotulo="A quê">
                      <input className={CAMPO} maxLength={100} value={item.substancia} onChange={(e) => mudarItem({ substancia: e.target.value })} />
                    </Campo>
                    <Campo rotulo="Que reação">
                      <input className={CAMPO} maxLength={200} value={item.reacao} onChange={(e) => mudarItem({ reacao: e.target.value })} />
                    </Campo>
                    <EdsButton variant="ghost" size="touch" onClick={() => mudar({ itens: v.itens.filter((_, j) => j !== i) })}>
                      Retirar
                    </EdsButton>
                  </div>
                );
              })}
              {v.estado === 'com_alergias' && (
                <EdsButton variant="ghost" size="sm" onClick={() => mudar({ itens: [...v.itens, { substancia: '', reacao: '' }] })}>
                  Acrescentar alergia
                </EdsButton>
              )}
            </>
          )}
        </FormFicha>
      ) : a ? (
        <>
          <p className="text-sm break-words">{textoAlergias(a)}</p>
          <QuemEscreveu a={a} />
        </>
      ) : (
        <p className="text-sm text-[var(--eds-text-icon-orange)]">Por confirmar. Ninguém registou ainda se o doente tem alergias.</p>
      )}
    </Seccao>
  );
}

// ------------------------------------------------------------------ alvo de oxigénio (NEWS2)

export function AlvoOxigenio(p: PropsSeccao) {
  const [editar, setEditar] = useState(false);
  const baixo = p.episodio.escalaSpo2 === 2;
  if (editar) {
    return (
      <FormFicha<{ motivo: string }>
        rascunhoId={rascunhoDe(p, 'alvo-oxigenio')}
        titulo="Alvo de oxigénio"
        inicial={{ motivo: '' }}
        textoGravar={baixo ? 'Voltar ao alvo habitual' : 'Usar o alvo de 88 a 92%'}
        onGravar={(v) => p.enviar('definirAlvoOxigenio', { episodioId: p.episodio.id, baixo: !baixo, motivo: v.motivo })}
        onFechar={() => setEditar(false)}
      >
        {(v, mudar) => (
          <Campo rotulo="Motivo" ajuda="O alvo de 88 a 92% é para insuficiência respiratória hipercápnica. Só muda a conta do NEWS2, a partir da próxima medição.">
            <input className={CAMPO} required maxLength={500} value={v.motivo} onChange={(e) => mudar({ motivo: e.target.value })} />
          </Campo>
        )}
      </FormFicha>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span>Alvo de oxigénio no NEWS2: {baixo ? '88 a 92%, definido por um médico' : 'habitual'}</span>
      {eMedico(p.perfil) && !p.soLeitura && <BotaoEditar onClick={() => setEditar(true)}>Mudar alvo</BotaoEditar>}
    </div>
  );
}

// ------------------------------------------------------------------ plano de cuidados

function LerPlano({ plano, episodio }: { plano?: PlanoCuidados; episodio?: EpisodioUHD }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Linha rotulo="Problemas ativos" valor={plano?.problemas} />
      <Linha rotulo="Objetivos" valor={plano?.objetivos} />
      <Linha rotulo="Critérios de alta" valor={plano?.criteriosAlta} />
      <Linha rotulo="Destino previsto" valor={plano?.destinoPrevisto && LABELS_DESTINO_ALTA[plano.destinoPrevisto]} />
      {episodio && (
        <Linha
          rotulo="Alta prevista"
          valor={
            episodio.previsaoAltaDias === null
              ? undefined
              : `${dataPt(dataPrevista(episodio, new Date())!)} · ${textoPrevisaoAlta(episodio)}`
          }
        />
      )}
    </dl>
  );
}

export function SeccaoPlano(p: PropsSeccao) {
  const [editar, setEditar] = useState(false);
  const plano = p.episodio.planoCuidados;
  return (
    <Seccao titulo="Plano de cuidados" acao={!p.soLeitura && !editar && <BotaoEditar onClick={() => setEditar(true)}>{plano ? 'Alterar' : 'Preencher'}</BotaoEditar>}>
      {editar ? (
        <FormFicha<{ problemas: string; objetivos: string; criteriosAlta: string; destinoPrevisto: DestinoAlta | ''; previsaoAlta: string; reviuData: boolean }>
          rascunhoId={rascunhoDe(p, 'plano')}
          titulo="Plano de cuidados"
          inicial={{
            problemas: plano?.problemas ?? '',
            objetivos: plano?.objetivos ?? '',
            criteriosAlta: plano?.criteriosAlta ?? '',
            destinoPrevisto: plano?.destinoPrevisto ?? '',
            previsaoAlta: dataPrevista(p.episodio, new Date()) ?? '',
            reviuData: false,
          }}
          versaoAtual={plano?.versao}
          ultimo={plano}
          atual={<LerPlano plano={plano} episodio={p.episodio} />}
          onGravar={({ reviuData, ...v }, versao) =>
            p.enviar('atualizarPlanoCuidados', {
              ...v,
              episodioId: p.episodio.id,
              versao,
              destinoPrevisto: v.destinoPrevisto || undefined,
              previsaoAlta: reviuData ? v.previsaoAlta || null : undefined,
            })
          }
          onFechar={() => setEditar(false)}
        >
          {(v, mudar) => (
            <>
              {(
                [
                  ['problemas', 'Problemas ativos'],
                  ['objetivos', 'Objetivos'],
                  ['criteriosAlta', 'Critérios de alta'],
                ] as const
              ).map(([campo, rotulo]) => (
                <Campo key={campo} rotulo={rotulo}>
                  <textarea className={CAMPO} rows={2} maxLength={2000} value={v[campo]} onChange={(e) => mudar({ [campo]: e.target.value })} />
                </Campo>
              ))}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                <Campo rotulo="Alta prevista" ajuda="Vazio = por definir.">
                  <input
                    type="date"
                    className={CAMPO}
                    min={v.reviuData ? dataLisboa(new Date()) : undefined}
                    value={v.previsaoAlta}
                    onChange={(e) => mudar({ previsaoAlta: e.target.value, reviuData: true })}
                  />
                </Campo>
                {p.episodio.previsaoAltaDias !== null && !p.episodio.previsaoAltaConfirmada && (
                  <label className="flex items-center gap-2 min-h-[44px] text-sm">
                    <input type="checkbox" className="w-5 h-5" checked={v.reviuData} onChange={(e) => mudar({ reviuData: e.target.checked })} />
                    Revi e confirmo esta data
                  </label>
                )}
                </div>
                <Campo rotulo="Destino previsto">
                  <select className={CAMPO} value={v.destinoPrevisto} onChange={(e) => mudar({ destinoPrevisto: e.target.value as DestinoAlta | '' })}>
                    <option value="">Por definir</option>
                    {DESTINOS_ALTA.map((d) => (
                      <option key={d} value={d}>
                        {LABELS_DESTINO_ALTA[d]}
                      </option>
                    ))}
                  </select>
                </Campo>
              </div>
            </>
          )}
        </FormFicha>
      ) : (
        <>
          <LerPlano plano={plano} episodio={p.episodio} />
          {plano && <QuemEscreveu a={plano} />}
        </>
      )}
    </Seccao>
  );
}

// ------------------------------------------------------------------ plano se piorar

const REGRESSO: Record<RespostaRegresso, string> = { por_definir: '', sim: 'Sim', nao: 'Não' };
const LIMITES: Record<EstadoLimites, string> = { por_definir: 'Por definir', sem_limites: 'Sem limites', com_limites: 'Com limites' };

export function LerEscalada({ plano, telefone }: { plano?: PlanoEscalada; telefone: string }) {
  const limites = plano?.limites ?? 'por_definir';
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Linha rotulo="Sinais de alarme" valor={plano?.sinaisAlarme} />
      <Linha rotulo="O que fazer" valor={plano?.oQueFazer} />
      <div>
        <dt className="text-xs font-semibold text-[var(--eds-text-icon-label)]">Contacto a qualquer hora</dt>
        <dd className="text-sm space-y-1">
          {plano?.contacto && <p className="break-words">{plano.contacto}</p>}
          {telefone ? (
            <a className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 font-semibold underline" href={`tel:${telefone.replace(/\s/g, '')}`}>
              <Phone className="w-4 h-4" aria-hidden="true" />
              Coordenação {telefone}
            </a>
          ) : (
            <p className="text-[var(--eds-text-icon-orange)]">Telefone da Coordenação por definir</p>
          )}
        </dd>
      </div>
      <Linha rotulo="Aceita regressar ao hospital" valor={plano && REGRESSO[plano.aceitaRegresso]} />
      <Linha rotulo="O que o doente deseja" valor={plano?.desejos} />
      <div>
        <dt className="text-xs font-semibold text-[var(--eds-text-icon-label)]">Limites ao tratamento</dt>
        <dd className="text-sm whitespace-pre-wrap break-words">
          {limites === 'por_definir' ? (
            <span className="text-[var(--eds-text-icon-orange)]">
              Por definir. Não é o mesmo que «sem limites»: nenhum médico registou aqui uma decisão.
            </span>
          ) : (
            <>
              {limites === 'com_limites' ? plano!.limitesTexto : 'Sem limites'}
              <span className="block text-xs text-[var(--eds-text-icon-label)]">
                Decidido por {plano!.limitesPor}, {quandoLisboa(new Date(plano!.limitesEm!), new Date())}
              </span>
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}

export function SeccaoEscalada(p: PropsSeccao & { telefone: string }) {
  const [editar, setEditar] = useState(false);
  const plano = p.episodio.planoEscalada;
  const medico = eMedico(p.perfil);
  return (
    <Seccao titulo="Se piorar" acao={!p.soLeitura && !editar && <BotaoEditar onClick={() => setEditar(true)}>{plano ? 'Rever' : 'Preencher'}</BotaoEditar>}>
      {editar ? (
        <FormFicha<Pick<PlanoEscalada, 'sinaisAlarme' | 'oQueFazer' | 'contacto' | 'desejos' | 'aceitaRegresso' | 'limites' | 'limitesTexto'>>
          rascunhoId={rascunhoDe(p, 'escalada')}
          titulo="Plano se piorar"
          inicial={{
            sinaisAlarme: plano?.sinaisAlarme ?? '',
            oQueFazer: plano?.oQueFazer ?? '',
            contacto: plano?.contacto ?? '',
            desejos: plano?.desejos ?? '',
            aceitaRegresso: plano?.aceitaRegresso ?? 'por_definir',
            limites: plano?.limites ?? 'por_definir',
            limitesTexto: plano?.limitesTexto ?? '',
          }}
          versaoAtual={plano?.versao}
          ultimo={plano}
          atual={<LerEscalada plano={plano} telefone={p.telefone} />}
          textoGravar={plano ? 'Gravar como revisto' : 'Gravar'}
          onGravar={(v, versao) => p.enviar('atualizarPlanoEscalada', { ...v, episodioId: p.episodio.id, versao })}
          onFechar={() => setEditar(false)}
        >
          {(v, mudar) => (
            <>
              <Campo rotulo="Sinais de alarme deste doente">
                <textarea className={CAMPO} rows={2} maxLength={2000} value={v.sinaisAlarme} onChange={(e) => mudar({ sinaisAlarme: e.target.value })} />
              </Campo>
              <Campo rotulo="O que fazer" ajuda="Contactar o médico, visita urgente ou 112.">
                <textarea className={CAMPO} rows={2} maxLength={2000} value={v.oQueFazer} onChange={(e) => mudar({ oQueFazer: e.target.value })} />
              </Campo>
              <Campo rotulo="Contacto próprio deste doente" ajuda="Só se for diferente do telefone da Coordenação.">
                <input className={CAMPO} maxLength={200} value={v.contacto} onChange={(e) => mudar({ contacto: e.target.value })} />
              </Campo>
              <Campo rotulo="Aceita regressar ao hospital?">
                <select className={CAMPO} value={v.aceitaRegresso} onChange={(e) => mudar({ aceitaRegresso: e.target.value as RespostaRegresso })}>
                  <option value="por_definir">Por definir</option>
                  <option value="sim">Sim</option>
                  <option value="nao">Não</option>
                </select>
              </Campo>
              <Campo rotulo="O que o doente deseja">
                <textarea className={CAMPO} rows={2} maxLength={2000} value={v.desejos} onChange={(e) => mudar({ desejos: e.target.value })} />
              </Campo>
              <Campo rotulo="Limites ao tratamento" ajuda={medico ? 'O registo oficial continua no processo do hospital.' : 'Só um médico define ou altera os limites.'}>
                <select className={CAMPO} disabled={!medico} value={v.limites} onChange={(e) => mudar({ limites: e.target.value as EstadoLimites })}>
                  {(Object.keys(LIMITES) as EstadoLimites[]).map((l) => (
                    <option key={l} value={l}>
                      {LIMITES[l]}
                    </option>
                  ))}
                </select>
              </Campo>
              {(v.limites === 'com_limites' || v.limitesTexto) && (
                <Campo rotulo="Quais">
                  <textarea className={CAMPO} rows={2} maxLength={2000} disabled={!medico} value={v.limitesTexto} onChange={(e) => mudar({ limitesTexto: e.target.value })} />
                </Campo>
              )}
            </>
          )}
        </FormFicha>
      ) : (
        <>
          <LerEscalada plano={plano} telefone={p.telefone} />
          {plano && (
            <div>
              <p className="text-xs font-semibold">{textoRevisto(plano.em, new Date())}</p>
              <QuemEscreveu a={plano} />
            </div>
          )}
        </>
      )}
    </Seccao>
  );
}

// ------------------------------------------------------------------ notas

export function SeccaoNotas(p: Omit<PropsSeccao, 'enviar'> & { onEscreverNota: (texto: string) => Promise<string | null> }) {
  const [escrever, setEscrever] = useState(false);
  const notas = p.episodio.notasEvolucao.slice(0, 3);
  return (
    <Seccao titulo="Últimas notas" acao={!p.soLeitura && !escrever && <BotaoEditar onClick={() => setEscrever(true)}>Escrever nota</BotaoEditar>}>
      {escrever && (
        <FormFicha<{ texto: string }>
          rascunhoId={rascunhoDe(p, 'nota')}
          titulo="Nova nota"
          inicial={{ texto: '' }}
          textoGravar="Gravar nota"
          onGravar={(v) => (v.texto.trim() ? p.onEscreverNota(v.texto.trim()) : Promise.resolve('Escreva a nota.'))}
          onFechar={() => setEscrever(false)}
        >
          {(v, mudar) => (
            <Campo rotulo="Nota" ajuda="Não se pode editar depois de gravada: corrige-se com outra nota.">
              <textarea className={CAMPO} rows={3} maxLength={2000} value={v.texto} onChange={(e) => mudar({ texto: e.target.value })} />
            </Campo>
          )}
        </FormFicha>
      )}
      {notas.length === 0 ? (
        <p className="text-sm text-[var(--eds-text-icon-label)]">Ainda sem notas.</p>
      ) : (
        <ul className="space-y-3">
          {notas.map((n, i) => (
            <li key={i}>
              <p className="text-sm whitespace-pre-wrap break-words">{n.texto}</p>
              <p className="text-xs text-[var(--eds-text-icon-label)]">
                {n.autorNome && n.criadaEm ? `${n.autorNome}, ${quandoLisboa(new Date(n.criadaEm), new Date())}` : 'Sem autor registado'}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Seccao>
  );
}

// ------------------------------------------------------------------ tarefas

export function ListaTarefas({ tarefas, nomeDoente, enviar }: { tarefas: Tarefa[]; nomeDoente?: (id: string) => string; enviar: EnviarFicha }) {
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState<string | null>(null);
  const hoje = dataLisboa(new Date());
  if (tarefas.length === 0) return <p className="text-sm text-[var(--eds-text-icon-label)]">Sem tarefas por fazer.</p>;
  return (
    <>
      {erro && (
        <p role="alert" className="text-sm font-semibold text-[var(--eds-text-icon-red)]">
          {erro}
        </p>
      )}
      <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
        {tarefas.map((t) => (
          <li key={t.id} className="py-2 flex items-start justify-between gap-3">
            <div className="min-w-0 text-sm">
              <p className="break-words">{t.texto}</p>
              <p className="text-xs text-[var(--eds-text-icon-label)]">
                {nomeDoente && t.episodioId && <>{nomeDoente(t.episodioId)} · </>}
                {t.responsavel}
                {t.prazo && (
                  <span className={t.prazo < hoje ? 'font-semibold text-[var(--eds-text-icon-red)]' : ''}>
                    {' '}
                    · {t.prazo < hoje ? 'atrasada, era para' : 'até'} {dataPt(t.prazo)}
                  </span>
                )}
              </p>
            </div>
            <EdsButton
              variant="neutral"
              size="sm"
              className="max-sm:!min-h-[44px] shrink-0"
              disabled={aEnviar !== null}
              aria-label={`Concluir tarefa: ${t.texto}`}
              onClick={async () => {
                setAEnviar(t.id);
                setErro(await enviar('concluirTarefa', { tarefaId: t.id }));
                setAEnviar(null);
              }}
            >
              Feita
            </EdsButton>
          </li>
        ))}
      </ul>
    </>
  );
}

export function SeccaoTarefas(p: PropsSeccao & { tarefas: Tarefa[] }) {
  const [criar, setCriar] = useState(false);
  return (
    <Seccao titulo="Tarefas" acao={!p.soLeitura && !criar && <BotaoEditar onClick={() => setCriar(true)}>Nova tarefa</BotaoEditar>}>
      {criar && (
        <FormFicha<{ texto: string; responsavel: string; prazo: string }>
          rascunhoId={rascunhoDe(p, 'tarefa')}
          titulo="Nova tarefa"
          inicial={{ texto: '', responsavel: '', prazo: '' }}
          textoGravar="Criar tarefa"
          onGravar={(v) => p.enviar('criarTarefa', { episodioId: p.episodio.id, texto: v.texto, responsavel: v.responsavel, prazo: v.prazo || undefined })}
          onFechar={() => setCriar(false)}
        >
          {(v, mudar) => (
            <>
              <Campo rotulo="O que é preciso fazer">
                <input className={CAMPO} required maxLength={500} value={v.texto} onChange={(e) => mudar({ texto: e.target.value })} />
              </Campo>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Campo rotulo="Quem fica responsável">
                  <input className={CAMPO} required maxLength={100} value={v.responsavel} onChange={(e) => mudar({ responsavel: e.target.value })} />
                </Campo>
                <Campo rotulo="Até quando (opcional)">
                  <input type="date" className={CAMPO} value={v.prazo} onChange={(e) => mudar({ prazo: e.target.value })} />
                </Campo>
              </div>
            </>
          )}
        </FormFicha>
      )}
      <ListaTarefas tarefas={p.tarefas.filter((t) => t.episodioId === p.episodio.id && !t.concluidaEm)} enviar={p.enviar} />
    </Seccao>
  );
}

// ------------------------------------------------------------------ transporte

function Transporte({ t, soLeitura, enviar }: { t: PedidoTransporte; soLeitura: boolean; enviar: EnviarFicha }) {
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  const seguinte = PASSO_SEGUINTE[t.estado];
  const ultimo = t.passos.at(-1)!;
  const passar = async (para: string) => {
    setAEnviar(true);
    setErro(await enviar('atualizarTransporte', { transporteId: t.id, de: t.estado, para }));
    setAEnviar(false);
  };
  return (
    <li className="py-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <EdsBadge severity={seguinte ? 'info' : 'neutral'}>{LABELS_ESTADO_TRANSPORTE[t.estado]}</EdsBadge>
        {t.urgente && <EdsBadge severity="high">Urgente</EdsBadge>}
        <span className="text-sm break-words">
          {t.motivo} · {t.destino} · {LABELS_TIPO_TRANSPORTE_UHD[t.tipo]}
        </span>
      </div>
      <p className="text-xs text-[var(--eds-text-icon-label)]">
        {ultimo.por}, {quandoLisboa(new Date(ultimo.em), new Date())}
      </p>
      {erro && (
        <p role="alert" className="text-sm font-semibold text-[var(--eds-text-icon-red)]">
          {erro}
        </p>
      )}
      {seguinte && !soLeitura && (
        <div className="flex flex-wrap gap-2">
          <EdsButton variant="neutral" size="sm" className="max-sm:!min-h-[44px]" disabled={aEnviar} onClick={() => void passar(seguinte)}>
            Passar a «{LABELS_ESTADO_TRANSPORTE[seguinte]}»
          </EdsButton>
          <EdsButton
            variant="ghost"
            size="sm"
            className="max-sm:!min-h-[44px]"
            disabled={aEnviar}
            onClick={() => window.confirm('Cancelar este pedido de transporte?') && void passar('cancelado')}
          >
            Cancelar pedido
          </EdsButton>
        </div>
      )}
    </li>
  );
}

export function SeccaoTransporte(p: PropsSeccao & { transportes: PedidoTransporte[]; telefone: string }) {
  const [criar, setCriar] = useState(false);
  const lista = p.transportes.filter((t) => t.episodioId === p.episodio.id);
  return (
    <Seccao titulo="Transporte" acao={!p.soLeitura && !criar && <BotaoEditar onClick={() => setCriar(true)}>Registar pedido</BotaoEditar>}>
      <p className="text-xs text-[var(--eds-text-icon-label)]">
        A aplicação não chama ninguém: isto só regista o que a equipa combinou por telefone
        {p.telefone && ` (Coordenação ${p.telefone})`}. Numa emergência, ligue 112.
      </p>
      {criar && (
        <FormFicha<{ motivo: string; destino: string; tipo: TipoTransporteUHD | ''; urgente: boolean }>
          rascunhoId={rascunhoDe(p, 'transporte')}
          titulo="Pedido de transporte"
          inicial={{ motivo: '', destino: '', tipo: '', urgente: false }}
          textoGravar="Registar pedido"
          onGravar={(v) => p.enviar('pedirTransporte', { ...v, episodioId: p.episodio.id })}
          onFechar={() => setCriar(false)}
        >
          {(v, mudar) => (
            <>
              <Campo rotulo="Motivo">
                <input className={CAMPO} required maxLength={300} value={v.motivo} onChange={(e) => mudar({ motivo: e.target.value })} />
              </Campo>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Campo rotulo="Destino">
                  <input className={CAMPO} required maxLength={200} value={v.destino} onChange={(e) => mudar({ destino: e.target.value })} />
                </Campo>
                <Campo rotulo="Tipo">
                  <select className={CAMPO} required value={v.tipo} onChange={(e) => mudar({ tipo: e.target.value as TipoTransporteUHD })}>
                    <option value="">Escolha</option>
                    {(Object.keys(LABELS_TIPO_TRANSPORTE_UHD) as TipoTransporteUHD[]).map((t) => (
                      <option key={t} value={t}>
                        {LABELS_TIPO_TRANSPORTE_UHD[t]}
                      </option>
                    ))}
                  </select>
                </Campo>
              </div>
              <label className="flex items-center gap-2 min-h-[44px] text-sm">
                <input type="checkbox" className="w-5 h-5" checked={v.urgente} onChange={(e) => mudar({ urgente: e.target.checked })} />
                Urgente
              </label>
            </>
          )}
        </FormFicha>
      )}
      {lista.length > 0 && (
        <ul className="divide-y divide-[var(--eds-border-subtle-divider)]">
          {[...lista].reverse().map((t) => (
            <Transporte key={t.id} t={t} soLeitura={p.soLeitura} enviar={p.enviar} />
          ))}
        </ul>
      )}
    </Seccao>
  );
}
