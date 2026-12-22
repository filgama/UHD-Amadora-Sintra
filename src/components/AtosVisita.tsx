import { useState, type FormEvent } from 'react';
import { FlaskConical, Syringe } from 'lucide-react';
import { COLHEITA_VAZIA, colheitaPreenchida, type RascunhoColheita } from '../dominio/visitaAtiva';
import type { PrescricaoAtiva } from '../types/uhd';
import { EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';

const ANALISES = ['Hemograma', 'PCR', 'Ionograma', 'Função renal', 'Função hepática', 'Hemoculturas'];
/** O servidor aceita 200 caracteres no total. */
const MAX_OUTRA_CHARS = 100;

interface AtosVisitaProps {
  prescricao: PrescricaoAtiva;
  disabled: boolean;
  /** Resolvem `true` quando o registo ficou gravado (ou guardado no dispositivo). */
  /** Recebe a prescrição que estava à vista quando se confirmou. */
  onAdministrar: (prescricao: PrescricaoAtiva) => Promise<boolean>;
  colheita: RascunhoColheita;
  onAlterarColheita: (colheita: RascunhoColheita) => void;
  onColher: (tipoAnalise: string, refrigerada: boolean) => Promise<boolean>;
}

/** Terapêutica e colheita: só se regista depois de se ver, ou escolher, o que vai ficar escrito. */
export function AtosVisita({ prescricao, disabled, onAdministrar, colheita, onAlterarColheita, onColher }: AtosVisitaProps) {
  const [aberto, setAberto] = useState<'terapeutica' | 'colheita' | null>(
    colheitaPreenchida(colheita) ? 'colheita' : null
  );
  /** A prescrição fica parada enquanto se confirma: uma alteração do médico não troca o texto debaixo do dedo. */
  const [vista, setVista] = useState(prescricao);
  const { analises, outra, refrigerada } = colheita;
  const [erro, setErro] = useState<string | null>(null);

  const abrir = (painel: 'terapeutica' | 'colheita') => {
    setErro(null);
    setVista(prescricao);
    setAberto((a) => (a === painel ? null : painel));
  };

  const colher = async (e: FormEvent) => {
    e.preventDefault();
    const pedidas = [...ANALISES.filter((a) => analises.includes(a)), outra.trim()].filter(Boolean);
    if (pedidas.length === 0) return setErro('Escolha pelo menos uma análise.');
    if (refrigerada === null) return setErro('Indique se a amostra vai refrigerada.');
    setErro(null);
    if (!(await onColher(pedidas.join(' + '), refrigerada))) return;
    onAlterarColheita(COLHEITA_VAZIA);
    setAberto(null);
  };

  const caixa = 'p-4 border border-[var(--eds-border-container-default)] rounded-[var(--eds-shape-medium)] space-y-3';
  const opcao = 'inline-flex items-center gap-2 min-h-[44px] text-sm text-[var(--eds-text-icon-default)] cursor-pointer';

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <EdsButton
          variant="secondary"
          size="touch"
          disabled={disabled}
          aria-expanded={aberto === 'terapeutica'}
          onClick={() => abrir('terapeutica')}
        >
          <Syringe className="w-4 h-4" aria-hidden="true" />
          Registar terapêutica
        </EdsButton>
        <EdsButton
          variant="neutral"
          size="touch"
          disabled={disabled}
          aria-expanded={aberto === 'colheita'}
          onClick={() => abrir('colheita')}
        >
          <FlaskConical className="w-4 h-4" aria-hidden="true" />
          Registar colheita de sangue
        </EdsButton>
      </div>

      {aberto === 'terapeutica' && (
        <div className={caixa} role="group" aria-label="Confirmar terapêutica">
          <p className="text-sm text-[var(--eds-text-icon-default)]">Foi administrado o que está prescrito?</p>
          <p className="text-sm font-bold text-[var(--eds-text-icon-default)] whitespace-pre-wrap break-words">
            {vista.descricao}
          </p>
          <p className="text-xs text-[var(--eds-text-icon-label)]">
            Janela {vista.janelaInicio}–{vista.janelaFim} · {vista.atualizadoPor}, {vista.atualizadoEm}
          </p>
          {vista.versao !== prescricao.versao && (
            <EdsSystemNotification severity="warning" title="A prescrição mudou entretanto">
              <p className="whitespace-pre-wrap break-words">Agora é: {prescricao.descricao}</p>
              <p>Se já administrou a de cima, confirme; a equipa médica é avisada da diferença.</p>
              <EdsButton variant="neutral" size="touch" className="mt-2" onClick={() => setVista(prescricao)}>
                Usar a prescrição nova
              </EdsButton>
            </EdsSystemNotification>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <EdsButton variant="neutral" size="touch" onClick={() => setAberto(null)}>
              Cancelar
            </EdsButton>
            <EdsButton
              size="touch"
              disabled={disabled}
              onClick={async () => {
                if (await onAdministrar(vista)) setAberto(null);
              }}
            >
              Sim, foi administrado
            </EdsButton>
          </div>
        </div>
      )}

      {aberto === 'colheita' && (
        <form className={caixa} onSubmit={colher} noValidate aria-label="Registar colheita de sangue">
          <fieldset>
            <legend className="text-xs font-semibold text-[var(--eds-text-icon-default)]">Análises</legend>
            <div className="flex flex-wrap gap-x-5">
              {ANALISES.map((a) => (
                <label key={a} className={opcao}>
                  <input
                    type="checkbox"
                    className="w-5 h-5 accent-[var(--eds-button-primary)]"
                    checked={analises.includes(a)}
                    onChange={(e) =>
                      onAlterarColheita({
                        ...colheita,
                        analises: e.target.checked ? [...analises, a] : analises.filter((x) => x !== a),
                      })
                    }
                  />
                  {a}
                </label>
              ))}
            </div>
            <label className="block text-xs font-semibold text-[var(--eds-text-icon-default)]">
              Outra
              <input
                type="text"
                maxLength={MAX_OUTRA_CHARS}
                value={outra}
                onChange={(e) => onAlterarColheita({ ...colheita, outra: e.target.value })}
                className="eds-input w-full min-h-[44px] px-3 mt-1 text-sm font-normal"
              />
            </label>
          </fieldset>
          <fieldset>
            <legend className="text-xs font-semibold text-[var(--eds-text-icon-default)]">Transporte da amostra</legend>
            <div className="flex flex-wrap gap-x-5">
              {([true, false] as const).map((v) => (
                <label key={String(v)} className={opcao}>
                  <input
                    type="radio"
                    name="refrigerada"
                    className="w-5 h-5 accent-[var(--eds-button-primary)]"
                    checked={refrigerada === v}
                    onChange={() => onAlterarColheita({ ...colheita, refrigerada: v })}
                  />
                  {v ? 'Refrigerada (180 min)' : 'À temperatura ambiente (120 min)'}
                </label>
              ))}
            </div>
          </fieldset>
          {erro && (
            <p role="alert" className="text-xs font-semibold text-[var(--eds-text-icon-red)]">
              {erro}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <EdsButton variant="neutral" size="touch" onClick={() => {
                onAlterarColheita(COLHEITA_VAZIA);
                setAberto(null);
              }}>
              Cancelar
            </EdsButton>
            <EdsButton type="submit" size="touch" disabled={disabled}>
              Registar colheita
            </EdsButton>
          </div>
        </form>
      )}
    </div>
  );
}
