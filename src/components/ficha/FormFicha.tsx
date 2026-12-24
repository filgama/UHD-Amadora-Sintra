import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Autoria } from '../../../shared/ficha';
import { quandoLisboa } from '../../../shared/datas';
import { apagarRascunho, lerRascunhoGuardado, useRascunhoGuardado } from '../useRascunhoGuardado';
import { EdsButton, EdsSystemNotification } from '../eds/EdsPrimitives';

/** Envia um comando: `null` se o servidor aceitou, senão o motivo. */
export type EnviarFicha = (nome: string, entrada: unknown) => Promise<string | null>;

export const CAMPO = 'eds-input w-full min-h-[44px] px-3 py-2 text-sm font-normal';

export function Campo({ rotulo, ajuda, children }: { rotulo: string; ajuda?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-xs font-semibold text-[var(--eds-text-icon-default)]">
      <span>{rotulo}</span>
      {children}
      {ajuda && <span className="block font-normal text-[var(--eds-text-icon-label)]">{ajuda}</span>}
    </label>
  );
}

interface FormFichaProps<T extends object> {
  /** Identifica o que está a ser escrito, para se recuperar se a aplicação fechar. */
  rascunhoId: string;
  titulo: string;
  inicial: T;
  /** Versão do que está guardado agora (0 = nada). */
  versaoAtual?: number;
  /** Quem escreveu o que está guardado agora. */
  ultimo?: Autoria;
  /** O que está guardado agora, para comparar quando um colega gravou entretanto. */
  atual?: ReactNode;
  textoGravar?: string;
  children: (valor: T, mudar: (novos: Partial<T>) => void) => ReactNode;
  onGravar: (valor: T, versao: number) => Promise<string | null>;
  /** Sem isto não há «Cancelar»: o formulário é o próprio ecrã e não há para onde voltar. */
  onFechar?: () => void;
}

/**
 * Formulário de uma parte da ficha. O que se escreve só desaparece depois de o servidor confirmar. Se um colega
 * gravou entretanto, mostra o que ele escreveu e pede confirmação antes de gravar por cima.
 */
export function FormFicha<T extends object>({
  rascunhoId,
  titulo,
  inicial,
  versaoAtual = 0,
  ultimo,
  atual,
  textoGravar = 'Gravar',
  children,
  onGravar,
  onFechar,
}: FormFichaProps<T>) {
  const [guardado] = useState(() => lerRascunhoGuardado<{ valor: T; versao: number }>(rascunhoId));
  const [valor, setValor] = useState<T>(guardado?.valor.valor ?? inicial);
  const [versaoVista, setVersaoVista] = useState(guardado?.valor.versao ?? versaoAtual);
  const [mexido, setMexido] = useState(guardado !== undefined);
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  const trava = useRef(false);
  const janela = useRef<HTMLFormElement>(null);
  useRascunhoGuardado(rascunhoId, mexido ? { valor, versao: versaoVista } : undefined);
  useEffect(() => janela.current?.querySelector<HTMLElement>('input, select, textarea')?.focus(), []);

  const colegaGravou = versaoAtual !== versaoVista;
  const terminar = () => {
    setMexido(false);
    // O rascunho apaga-se já: o formulário vai sair do ecrã antes de o temporizador correr.
    apagarRascunho(rascunhoId);
    onFechar?.();
  };

  return (
    <form
      ref={janela}
      aria-label={titulo}
      data-por-gravar={mexido || undefined}
      className="space-y-3 p-4 rounded-[var(--eds-shape-medium)] border border-[var(--eds-border-container-default)] bg-[var(--eds-background-fill-02)]"
      onSubmit={async (e) => {
        e.preventDefault();
        if (trava.current || colegaGravou) return;
        trava.current = true;
        setAEnviar(true);
        setErro(null);
        const motivo = await onGravar(valor, versaoVista);
        trava.current = false;
        setAEnviar(false);
        if (motivo === null) terminar();
        else setErro(motivo);
      }}
    >
      {guardado && <p className="text-xs font-semibold text-[var(--eds-text-icon-orange)]">{guardado.aviso}</p>}
      {children(valor, (novos) => {
        setMexido(true);
        setErro(null);
        setValor((v) => ({ ...v, ...novos }));
      })}
      {colegaGravou && (
        <EdsSystemNotification severity="warning" title={`${ultimo?.autorNome ?? 'Um colega'} alterou isto enquanto escrevia`}>
          <div className="text-xs space-y-2">
            <p>O que está agora guardado:</p>
            <div className="p-2 bg-[var(--eds-background-fill-01)]">{atual}</div>
            <EdsButton variant="neutral" size="sm" onClick={() => setVersaoVista(versaoAtual)}>
              Já vi. Quero gravar o que eu escrevi
            </EdsButton>
          </div>
        </EdsSystemNotification>
      )}
      {erro && !colegaGravou && (
        <p role="alert" className="text-sm font-semibold text-[var(--eds-text-icon-red)]">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <EdsButton type="submit" variant="primary" size="touch" disabled={aEnviar || colegaGravou}>
          {aEnviar ? 'A gravar…' : textoGravar}
        </EdsButton>
        {onFechar && (
          <EdsButton variant="neutral" size="touch" disabled={aEnviar} onClick={terminar}>
            Cancelar
          </EdsButton>
        )}
      </div>
    </form>
  );
}

export function QuemEscreveu({ a }: { a: Autoria }) {
  return (
    <p className="text-xs text-[var(--eds-text-icon-label)]">
      {a.autorNome}, {quandoLisboa(new Date(a.em), new Date())}
    </p>
  );
}

export function Seccao({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="space-y-3 py-5 border-t border-[var(--eds-border-subtle-divider)] first:border-0 first:pt-0">
      <div className="flex items-center justify-between gap-3">
        <h3 className="!text-base font-bold text-[var(--eds-text-icon-default)]">{titulo}</h3>
        {acao}
      </div>
      {children}
    </section>
  );
}

/** O que está preenchido, campo a campo; o que falta, numa só linha com os nomes todos. */
export function Linhas({ linhas, children }: { linhas: [rotulo: string, valor: string | undefined][]; children?: ReactNode }) {
  const emFalta = linhas.filter(([, valor]) => !valor).map(([rotulo]) => rotulo);
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {linhas.map(
        ([rotulo, valor]) =>
          valor && (
            <div key={rotulo}>
              <dt className="text-xs font-semibold text-[var(--eds-text-icon-label)]">{rotulo}</dt>
              <dd className="text-sm whitespace-pre-wrap break-words text-[var(--eds-text-icon-default)]">{valor}</dd>
            </div>
          )
      )}
      {children}
      {emFalta.length > 0 && (
        <div className="sm:col-span-2 text-sm text-[var(--eds-text-icon-orange)]">
          <dt className="inline font-semibold">Por definir: </dt>
          <dd className="inline">{emFalta.join(' · ')}</dd>
        </div>
      )}
    </dl>
  );
}

export const BotaoEditar = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <EdsButton variant="neutral" size="sm" className=" shrink-0" onClick={onClick}>
    {children}
  </EdsButton>
);
