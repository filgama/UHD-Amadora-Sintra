import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  DESTINOS_ALTA,
  LABELS_DESTINO_ALTA,
  LABELS_TIPO_FECHO,
  TIPOS_FECHO,
  type DestinoAlta,
  type TipoFecho,
} from '../../shared/alta';
import { dataLisboa } from '../../shared/datas';
import {
  dataAdmissaoEpisodio,
  destinoDoTab,
  entradaAlta,
  erroFormularioAlta,
  idComandoParaEnvio,
  visitaEmCurso,
  type EnvioAlta,
  type FormularioAlta,
} from '../dominio/altaUi';
import { gerarIdComando } from '../api/cliente';
import { MAX_OBSERVACAO_ALTA_CHARS, type EntradaRegistarAlta } from '../dominio/comandos/alta';
import type { EpisodioUHD } from '../types/uhd';
import { EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

interface RegistarAltaDialogoProps {
  episodio: EpisodioUHD;
  tipoInicial?: TipoFecho;
  onFechar: () => void;
  /** `null` se o servidor aceitou; senão o motivo, para mostrar na janela. */
  onRegistar: (entrada: EntradaRegistarAlta, idComando: string) => Promise<string | null>;
}

const CAMPO = 'eds-input w-full min-h-[44px] px-3 text-sm';
const ROTULO = 'block text-xs font-semibold text-[var(--eds-text-icon-default)] mb-1';

export function RegistarAltaDialogo({ episodio, tipoInicial, onFechar, onRegistar }: RegistarAltaDialogoProps) {
  const hoje = dataLisboa(new Date());
  const admissao = dataAdmissaoEpisodio(episodio.diaInternamento, hoje);
  const [form, setForm] = useState<FormularioAlta>(() => ({
    data: hoje,
    tipoFecho: tipoInicial ?? '',
    destino: '',
    observacao: '',
  }));
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  /** Trava o segundo clique antes de o botão chegar a ficar desativado. */
  const aEnviarRef = useRef(false);
  const primeiroCampoRef = useRef<HTMLInputElement>(null);
  const janelaRef = useRef<HTMLDivElement>(null);
  const envioRef = useRef<EnvioAlta | null>(null);
  /** Contador de envios recusados: cada um devolve o foco à janela. */
  const [recusas, setRecusas] = useState(0);
  useEffect(() => {
    // Os botões estiveram desativados durante o envio e o foco perdeu-se.
    if (recusas > 0) janelaRef.current?.focus();
  }, [recusas]);

  useEffect(() => {
    const anterior = document.activeElement;
    primeiroCampoRef.current?.focus();
    return () => {
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus();
    };
  }, []);

  const fechar = () => {
    if (!aEnviarRef.current) onFechar();
  };
  const fecharRef = useRef(fechar);
  fecharRef.current = fechar;

  // No documento, para Esc e Tab funcionarem mesmo com o foco perdido (no `body`).
  useEffect(() => {
    const aoPremir = (e: KeyboardEvent) => {
      const janela = janelaRef.current;
      const ativo = document.activeElement;
      // Foco noutra camada (ex.: ecrã de sessão bloqueada): não é connosco.
      if (!janela || (ativo !== document.body && !janela.contains(ativo))) return;
      // Sessão bloqueada (a app fica `inert`) ou aviso de inatividade por cima: o teclado é dessa camada.
      if (janela.closest('[inert]') || document.querySelector('[role="alertdialog"]')) return;
      if (e.key === 'Escape') {
        fecharRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const focaveis = Array.from(
        janela.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]')
      ).filter((el) => !el.matches(':disabled'));
      const destino = destinoDoTab(focaveis.indexOf(ativo as HTMLElement), focaveis.length, e.shiftKey);
      if (destino === null) return;
      e.preventDefault();
      focaveis[destino]!.focus();
    };
    document.addEventListener('keydown', aoPremir);
    return () => document.removeEventListener('keydown', aoPremir);
  }, []);

  const submeter = async (e: FormEvent) => {
    e.preventDefault();
    if (aEnviarRef.current) return;
    const invalido = erroFormularioAlta(form, admissao, dataLisboa(new Date()));
    setErro(invalido);
    if (invalido) return;
    aEnviarRef.current = true;
    setAEnviar(true);
    const entrada = entradaAlta(episodio.id, form);
    envioRef.current = idComandoParaEnvio(envioRef.current, entrada, gerarIdComando);
    const recusa = await onRegistar(entrada, envioRef.current.idComando);
    aEnviarRef.current = false;
    setAEnviar(false);
    // Só fecha quando o servidor aceita; em erro o que foi escrito mantém-se.
    if (recusa === null) onFechar();
    else {
      setErro(recusa);
      setRecusas((n) => n + 1);
    }
  };

  return (
    <div
      ref={janelaRef}
      className="fixed inset-0 z-50 bg-[var(--eds-overlay-screen)] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-registar-alta"
      tabIndex={-1}
    >
      <form
        noValidate
        onSubmit={submeter}
        className="bg-[var(--eds-background-modal-window)] border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-large)] w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-[var(--eds-level-04)]"
      >
        <div className="px-4 py-3.5 border-b border-[var(--eds-border-subtle-divider)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="titulo-registar-alta" className="eds-h4 font-bold text-[var(--eds-text-icon-default)]">
              Teve alta
            </h2>
            <p className="text-xs text-[var(--eds-text-icon-label)] mt-0.5 break-words">
              {episodio.nome} · processo {episodio.processo}
            </p>
          </div>
          <button
            type="button"
            onClick={fechar}
            disabled={aEnviar}
            aria-label="Fechar registo de alta"
            className="w-9 h-9 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto bg-[var(--eds-background-fill-01)]">
          <p className="text-xs text-[var(--eds-text-icon-label)]">
            A alta oficial e a nota de alta fazem-se no SClínico.
          </p>

          {visitaEmCurso(episodio) && (
            <EdsSystemNotification severity="warning">
              <span className="text-xs">
                Há uma visita em curso neste doente. Faça o check-out antes de registar a alta, senão a visita não
                conta como realizada.
              </span>
            </EdsSystemNotification>
          )}

          <div>
            <label htmlFor="alta-data" className={ROTULO}>
              Data
            </label>
            <input
              id="alta-data"
              ref={primeiroCampoRef}
              type="date"
              min={admissao}
              max={hoje}
              value={form.data}
              onChange={(e) => setForm((f) => ({ ...f, data: e.target.value }))}
              className={CAMPO}
            />
          </div>

          <div>
            <label htmlFor="alta-tipo" className={ROTULO}>
              Tipo de fecho
            </label>
            <select
              id="alta-tipo"
              value={form.tipoFecho}
              onChange={(e) =>
                setForm((f) => ({ ...f, tipoFecho: e.target.value as TipoFecho | '', destino: '' }))
              }
              className={CAMPO}
            >
              <option value="">Escolher…</option>
              {TIPOS_FECHO.map((t) => (
                <option key={t} value={t}>
                  {LABELS_TIPO_FECHO[t]}
                </option>
              ))}
            </select>
          </div>

          {form.tipoFecho === 'alta_clinica' && (
            <div>
              <label htmlFor="alta-destino" className={ROTULO}>
                Destino
              </label>
              <select
                id="alta-destino"
                value={form.destino}
                onChange={(e) => setForm((f) => ({ ...f, destino: e.target.value as DestinoAlta | '' }))}
                className={CAMPO}
              >
                <option value="">Escolher…</option>
                {DESTINOS_ALTA.map((d) => (
                  <option key={d} value={d}>
                    {LABELS_DESTINO_ALTA[d]}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="alta-observacao" className={ROTULO}>
                Observação (opcional)
              </label>
              <span className="text-xs font-mono-tabular text-[var(--eds-text-icon-label)]">
                {form.observacao.length}/{MAX_OBSERVACAO_ALTA_CHARS}
              </span>
            </div>
            <textarea
              id="alta-observacao"
              rows={3}
              maxLength={MAX_OBSERVACAO_ALTA_CHARS}
              value={form.observacao}
              onChange={(e) => setForm((f) => ({ ...f, observacao: e.target.value }))}
              className="eds-input w-full px-3 py-2 text-sm"
            />
          </div>

          {erro && (
            <EdsSystemNotification severity="error">
              <span className="text-xs">{erro}</span>
            </EdsSystemNotification>
          )}
        </div>

        <div className="px-4 py-3 border-t border-[var(--eds-border-subtle-divider)] flex flex-wrap justify-end gap-2">
          <EdsButton variant="neutral" size="touch" onClick={fechar} disabled={aEnviar}>
            Cancelar
          </EdsButton>
          <EdsButton variant="primary" size="touch" type="submit" disabled={aEnviar}>
            {aEnviar ? 'A registar…' : 'Registar alta'}
          </EdsButton>
        </div>
      </form>
    </div>
  );
}
