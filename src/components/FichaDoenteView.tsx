import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { LABELS_TIPO_FECHO } from '../../shared/alta';
import { quandoLisboa } from '../../shared/datas';
import type { PedidoTransporte, Tarefa } from '../../shared/ficha';
import { dataPt, textoPrevisaoAlta } from '../dominio/fichaUi';
import { rotuloMedicao } from '../dominio/vitaisUi';
import { reavaliacaoPendente } from '../engine/situacaoClinica';
import type {
  EpisodioUHD,
  EquipaTurno,
  PerfilUtilizador,
  RegistoAvaliacaoUHD,
  RegistoMonitorizacaoVisita,
  ResultadoEnvio,
} from '../types/uhd';
import { News2 } from './News2';
import { HistoricoAvaliacoesList } from './HistoricoAvaliacoesList';
import { HistoricoMonitorizacaoList } from './HistoricoMonitorizacaoList';
import { HistoricoSinaisVitais } from './HistoricoSinaisVitais';
import { MonitorizacaoVisitaForm } from './MonitorizacaoVisitaForm';
import { Linha, Seccao, type EnviarFicha } from './ficha/FormFicha';
import { LinhaDoTempo } from './ficha/LinhaDoTempo';
import { SeccaoHospital, SeccaoNutricao } from './ficha/SeccaoHospital';
import {
  AlvoOxigenio,
  AvisoAlergias,
  SeccaoAlergias,
  SeccaoEscalada,
  SeccaoNotas,
  SeccaoPlano,
  SeccaoTarefas,
  SeccaoTransporte,
} from './ficha/SeccoesFicha';
import { EdsBadge, EdsButton, EdsSystemNotification, EdsTabs } from './eds/EdsPrimitives';

export type AbaFicha = 'ficha' | 'passou' | 'novo' | 'historico' | 'avaliacao';

interface FichaDoenteViewProps {
  episodio: EpisodioUHD;
  perfil: PerfilUtilizador;
  equipa?: EquipaTurno;
  fatorTransito: number;
  monitorizacoes: RegistoMonitorizacaoVisita[];
  avaliacoes: RegistoAvaliacaoUHD[];
  tarefas: Tarefa[];
  transportes: PedidoTransporte[];
  telefone: string;
  abaInicial: AbaFicha;
  sessaoExpirada: boolean;
  onSessaoExpirada: () => void;
  enviar: EnviarFicha;
  onEscreverNota: (texto: string) => Promise<string | null>;
  onRegistarMonitorizacao: (r: RegistoMonitorizacaoVisita) => Promise<ResultadoEnvio>;
  onAbrirTerreno: () => void;
  onDarAlta: () => void;
  onFechar: () => void;
}

/** O que muda na linha do tempo quando algo muda no doente. */
export const versaoFicha = (e: EpisodioUHD, tarefas: Tarefa[], transportes: PedidoTransporte[]) =>
  JSON.stringify([
    e.versao,
    e.alergias?.versao,
    e.idaSu,
    e.rastreioNutricional?.id,
    tarefas.filter((t) => t.episodioId === e.id).map((t) => t.versao),
    transportes.filter((t) => t.episodioId === e.id).map((t) => t.versao),
  ]);

export function SituacaoDoente({ episodio: e }: { episodio: EpisodioUHD }) {
  const agora = new Date();
  const reavaliacao = reavaliacaoPendente(e, agora);
  const avisos: ReactNode[] = [
    e.estado === 'alerta_clinico' && 'Alerta clínico',
    e.estado === 'alerta_su' && 'A caminho do hospital',
    e.visitaNaoProgramadaPendente && `Pedido de visita ${e.ultimoNivelPrevencao ?? ''}`.trim(),
  ].filter(Boolean);
  return (
    <>
      {avisos.map((a) => (
        <EdsBadge key={String(a)} severity="high">
          {a}
        </EdsBadge>
      ))}
      {reavaliacao && (
        <EdsBadge severity={reavaliacao.atrasada ? 'high' : 'mid'}>
          {reavaliacao.prazo
            ? `${reavaliacao.atrasada ? 'Reavaliação em atraso: era' : 'Reavaliar até'} ${quandoLisboa(reavaliacao.prazo, agora)}`
            : 'Reavaliar (medição sem hora)'}
        </EdsBadge>
      )}
    </>
  );
}

export function UltimosSinais({ episodio }: { episodio: EpisodioUHD }) {
  const s = episodio.sinaisVitaisAtuais;
  return (
    <div className="space-y-1">
    <p className="text-sm">
      <strong className="tabular-nums">
        PA {s.pas}/{s.pad} · FC {s.fc} · SpO₂ {s.spo2}% · {s.temp.toFixed(1)} °C
      </strong>{' '}
      <span className="text-xs text-[var(--eds-text-icon-label)]">{rotuloMedicao(s)}</span>
    </p>
    <News2 sinais={s} idade={episodio.idade} />
    </div>
  );
}

/** Tudo sobre um doente: em ecrã inteiro no telemóvel, ao lado da lista no computador. */
export function FichaDoenteView({
  episodio: e,
  perfil,
  equipa,
  fatorTransito,
  monitorizacoes,
  avaliacoes,
  tarefas,
  transportes,
  telefone,
  abaInicial,
  sessaoExpirada,
  onSessaoExpirada,
  enviar,
  onEscreverNota,
  onRegistarMonitorizacao,
  onAbrirTerreno,
  onDarAlta,
  onFechar,
}: FichaDoenteViewProps) {
  const [aba, setAba] = useState<AbaFicha>(abaInicial);
  const painel = useRef<HTMLDivElement>(null);
  const teveAlta = e.estado === 'alta_concluida';
  const casa = e.fichaSobrevivencia;
  const props = { episodio: e, perfil, soLeitura: teveAlta, enviar };

  /** Sair com texto por gravar pede confirmação. */
  const sair = (acao: () => void) => {
    const aMeio = painel.current?.querySelector('[data-por-gravar]');
    if (!aMeio || window.confirm('Há texto por gravar nesta ficha. Sair sem gravar?')) acao();
  };
  const sairRef = useRef(() => undefined as void);
  sairRef.current = () => sair(onFechar);

  useEffect(() => {
    const anterior = document.activeElement;
    painel.current?.focus();
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !document.querySelector('[role="alertdialog"]') && !painel.current?.closest('[inert]')) sairRef.current();
    };
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-[var(--eds-overlay-screen)] flex justify-end" role="dialog" aria-modal="true" aria-label={`Ficha de ${e.nome}`}>
      <div
        ref={painel}
        tabIndex={-1}
        className="w-full lg:max-w-3xl h-full flex flex-col bg-[var(--eds-background-fill-01)] shadow-[var(--eds-level-04)] outline-none"
      >
        <header className="px-4 sm:px-6 py-3 space-y-2 border-b border-[var(--eds-border-subtle-divider)]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="!text-lg !leading-6 font-bold text-[var(--eds-text-icon-default)] break-words">{e.nome}</h2>
              <p className="text-xs text-[var(--eds-text-icon-label)] break-words">
                {e.processo} · {e.sexo === 'F' ? 'Feminino' : 'Masculino'} · {e.idade} anos
              </p>
              <p className="text-sm break-words">{e.diagnostico}</p>
            </div>
            <button
              type="button"
              onClick={() => sair(onFechar)}
              aria-label="Fechar ficha"
              className="w-11 h-11 -mr-2 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-label)] hover:bg-[var(--eds-state-hovered-alt-neutral)] shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AvisoAlergias episodio={e} />
            {!teveAlta && <SituacaoDoente episodio={e} />}
          </div>
          <p className="text-xs">
            {teveAlta
              ? e.alta
                ? `${LABELS_TIPO_FECHO[e.alta.tipoFecho]} a ${dataPt(e.alta.data)}`
                : 'Teve alta'
              : `Dia ${e.diaInternamento} · ${textoPrevisaoAlta(e)} · ${equipa?.nome ?? 'Sem equipa'}`}
          </p>
        </header>

        <EdsTabs
          ariaLabel="Partes da ficha"
          activeId={aba}
          onChange={(a) => sair(() => setAba(a))}
          className="shrink-0"
          tabs={[
            { id: 'ficha', label: 'Ficha' },
            { id: 'passou', label: 'O que se passou' },
            ...(teveAlta ? [] : [{ id: 'novo' as const, label: 'Nova monitorização' }]),
            { id: 'historico', label: 'Monitorizações', count: monitorizacoes.length },
            { id: 'avaliacao', label: 'Avaliação UHD', count: avaliacoes.length },
          ]}
        />

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
          {teveAlta && (
            <EdsSystemNotification severity="warning" className="mb-4">
              <span className="text-xs">Este doente já teve alta: a ficha é só para consulta.</span>
            </EdsSystemNotification>
          )}
          {aba === 'ficha' && (
            <>
              <p className="pb-4 text-xs text-[var(--eds-text-icon-label)]">Ajuda a coordenar a equipa. Não substitui o processo clínico do hospital.</p>
              <Seccao titulo="Como está">
                <UltimosSinais episodio={e} />
                <details>
                  <summary className="cursor-pointer text-sm font-semibold min-h-[44px] sm:min-h-0 flex items-center text-[var(--eds-button-text-icon)]">
                    Ver evolução
                  </summary>
                  <div className="pt-3">
                    <HistoricoSinaisVitais
                      episodioId={e.id}
                      versaoSinais={JSON.stringify(e.sinaisVitaisAtuais)}
                      idade={e.idade}
                      onSessaoExpirada={onSessaoExpirada}
                      sessaoExpirada={sessaoExpirada}
                    />
                  </div>
                </details>
                <AlvoOxigenio {...props} />
              </Seccao>
              <SeccaoAlergias {...props} />
              <SeccaoPlano {...props} />
              <SeccaoEscalada {...props} telefone={telefone} />
              <SeccaoHospital {...props} />
              <SeccaoTarefas {...props} tarefas={tarefas} />
              <SeccaoNotas {...props} onEscreverNota={onEscreverNota} />
              <SeccaoTransporte {...props} transportes={transportes} telefone={telefone} />
              <SeccaoNutricao {...props} />
              <Seccao titulo="Em casa">
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Linha
                    rotulo="Morada"
                    valor={[e.moradaInternamento.texto, e.moradaInternamento.codigoPostal, e.moradaInternamento.freguesia].filter(Boolean).join(', ')}
                  />
                  <Linha rotulo="Cuidador" valor={casa.cuidadorPrincipalResumo ?? (casa.doenteAutonomo ? 'Doente autónomo' : undefined)} />
                  <Linha rotulo="Outro contacto" valor={casa.cuidadorSecundario} />
                  <Linha rotulo="Andar e elevador" valor={casa.andarElevador} />
                  <Linha rotulo="Campainha e código" valor={[casa.campainha, casa.codigoPredio].filter(Boolean).join(' · ')} />
                  <Linha rotulo="Animais" valor={casa.animais} />
                </dl>
              </Seccao>
              {!teveAlta && (
                <div className="flex flex-wrap gap-2 pt-5 border-t border-[var(--eds-border-subtle-divider)]">
                  <EdsButton variant="neutral" size="touch" onClick={() => sair(onAbrirTerreno)}>
                    Abrir no Modo Terreno
                  </EdsButton>
                  <EdsButton variant="neutral" size="touch" onClick={() => sair(onDarAlta)}>
                    Teve alta
                  </EdsButton>
                </div>
              )}
            </>
          )}
          {aba === 'passou' && (
            <LinhaDoTempo
              episodioId={e.id}
              versao={versaoFicha(e, tarefas, transportes)}
              sessaoExpirada={sessaoExpirada}
              onSessaoExpirada={onSessaoExpirada}
            />
          )}
          {aba === 'novo' && (
            <MonitorizacaoVisitaForm
              bloqueado={teveAlta}
              contexto="camas_virtuais"
              episodio={e}
              perfilAtivo={perfil}
              equipaTurno={equipa}
              fatorTransito={fatorTransito}
              onSubmeter={async (registo) => {
                // Só passa ao histórico quando o servidor gravou; senão o rascunho fica no formulário.
                const resultado = await onRegistarMonitorizacao(registo);
                if (resultado !== 'falhou') setAba('historico');
                return resultado;
              }}
              onCancelar={() => setAba('ficha')}
            />
          )}
          {aba === 'historico' && <HistoricoMonitorizacaoList registos={monitorizacoes} onCriarNovo={() => setAba('novo')} />}
          {aba === 'avaliacao' && <HistoricoAvaliacoesList registos={avaliacoes} />}
        </div>
      </div>
    </div>
  );
}
