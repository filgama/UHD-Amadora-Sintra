import { useEffect, useRef, type RefObject } from 'react';
import { destinoDoTab } from '../dominio/altaUi';

const FOCAVEIS = 'button, input, select, textarea, a[href], summary, [tabindex="0"]';

/**
 * Teclado e foco de uma janela modal: Esc pede para fechar, Tab fica lá dentro e, ao fechar, o foco volta a quem a
 * abriu. Com janelas sobrepostas responde só a de cima (a última no documento).
 */
export function useJanelaModal(
  janelaRef: RefObject<HTMLElement | null>,
  aoPedirFecho: () => void,
  focoInicialRef: RefObject<HTMLElement | null> = janelaRef,
): void {
  const fecharRef = useRef(aoPedirFecho);
  fecharRef.current = aoPedirFecho;

  useEffect(() => {
    const anterior = document.activeElement;
    focoInicialRef.current?.focus();
    return () => {
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus();
    };
  }, [focoInicialRef]);

  // No documento, para Esc e Tab funcionarem mesmo com o foco perdido (no `body`).
  useEffect(() => {
    const aoPremir = (e: KeyboardEvent) => {
      const janela = janelaRef.current;
      const ativo = document.activeElement;
      // Foco noutra camada (ex.: ecrã de sessão bloqueada): não é connosco.
      if (!janela || (ativo !== document.body && !janela.contains(ativo))) return;
      // Sessão bloqueada (a app fica `inert`) ou aviso de inatividade por cima: o teclado é dessa camada.
      if (janela.closest('[inert]') || document.querySelector('[role="alertdialog"]')) return;
      const janelas = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (janelas[janelas.length - 1] !== janela) return;
      if (e.key === 'Escape') {
        fecharRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const focaveis = Array.from(janela.querySelectorAll<HTMLElement>(FOCAVEIS)).filter(
        (el) => !el.matches(':disabled') && el.getClientRects().length > 0,
      );
      const destino = destinoDoTab(focaveis.indexOf(ativo as HTMLElement), focaveis.length, e.shiftKey);
      if (destino === null) return;
      e.preventDefault();
      focaveis[destino]!.focus();
    };
    document.addEventListener('keydown', aoPremir);
    return () => document.removeEventListener('keydown', aoPremir);
  }, [janelaRef]);
}
