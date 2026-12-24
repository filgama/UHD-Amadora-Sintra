import { useState } from 'react';
import { episodioDoProcesso, type RegistoEmergencia } from '../dominio/emergencia';
import type { EpisodioUHD } from '../types/uhd';
import { CAMPOS_VITAIS, LIMITES_VITAIS } from '../../shared/limitesVitais';
import { rotuloMedicao } from '../dominio/vitaisUi';
import { EdsButton } from './eds/EdsPrimitives';
import { contar } from '../../shared/texto';

interface Props {
  emergencias: RegistoEmergencia[];
  episodios: EpisodioUHD[];
  mecanografico: string;
  /** `true` quando ficou na ficha (ou na fila para lá chegar). */
  onAssociar: (r: RegistoEmergencia, ep: EpisodioUHD) => Promise<boolean>;
  onDescartar: (id: string) => Promise<boolean>;
}

/** Registos de emergência à espera de alguém confirmar de que doente são. Nunca se associam sozinhos. */
export function EmergenciasPorAssociar({ emergencias, episodios, mecanografico, onAssociar, onDescartar }: Props) {
  const meus = emergencias.filter((r) => r.mecanografico.trim() === mecanografico);
  const outros = emergencias.filter((r) => r.mecanografico.trim() !== mecanografico);
  if (emergencias.length === 0) return null;
  return (
    <section
      aria-label="Registos de emergência por confirmar"
      className="mx-4 sm:mx-6 mt-4 p-4 space-y-4 rounded-[var(--eds-shape-small)] border-2 border-[var(--eds-status-high-fill)] bg-[var(--eds-background-fill-01)] text-sm"
    >
      {meus.length > 0 && <h2 className="font-bold">Registos de emergência: confirme de quem são</h2>}
      {meus.map((r) => (
        <Emergencia key={r.id} r={r} episodios={episodios} onAssociar={onAssociar} onDescartar={onDescartar} />
      ))}
      {outros.length > 0 && (
        <p className="text-xs">
          Há {contar(outros.length, 'registo', 'registos')} de emergência neste dispositivo com outro número mecanográfico (
          {[...new Set(outros.map((r) => r.mecanografico.trim()))].join(', ')}). Só essa pessoa os pode confirmar.
        </p>
      )}
    </section>
  );
}

function Emergencia({ r, episodios, onAssociar, onDescartar }: Omit<Props, 'emergencias' | 'mecanografico'> & { r: RegistoEmergencia }) {
  const [escolhido, setEscolhido] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const ativos = episodios.filter((e) => e.estado !== 'alta_concluida');
  const sugerido = episodioDoProcesso(episodios, r.processo);
  const ep = ativos.find((e) => e.id === (escolhido || sugerido?.id));
  const medidos = CAMPOS_VITAIS.filter((c) => String(r.vitais[c]).trim() !== '');
  return (
    <article className="space-y-2 pt-3 border-t border-[var(--eds-border-subtle-divider)] first:border-0 first:pt-0">
      <p>
        <strong>Processo escrito: {r.processo}</strong> · {rotuloMedicao({ registadoEm: '', medidoEm: r.registadoEm })}
      </p>
      {medidos.length > 0 && <p>{medidos.map((c) => `${LIMITES_VITAIS[c].nome} ${r.vitais[c]}`).join(' · ')}</p>}
      {r.nota && <p className="whitespace-pre-wrap">{r.nota}</p>}
      <label className="block text-xs font-semibold space-y-1">
        Doente
        <select
          className="eds-input w-full max-w-md min-h-[44px] px-3 text-sm block"
          value={ep?.id ?? ''}
          onChange={(e) => setEscolhido(e.target.value)}
        >
          <option value="">Escolha o doente</option>
          {ativos.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome} · {e.processo}
            </option>
          ))}
        </select>
      </label>
      {!sugerido && <p className="text-xs">Nenhum doente internado tem este número de processo. Confirme antes de escolher.</p>}
      <div className="flex flex-wrap gap-2">
        <EdsButton
          variant="primary"
          size="touch"
          disabled={!ep || aEnviar}
          onClick={async () => {
            if (!ep) return;
            setAEnviar(true);
            await onAssociar(r, ep);
            setAEnviar(false);
          }}
        >
          {ep ? `Sim, é de ${ep.nome}` : 'Gravar na ficha'}
        </EdsButton>
        <EdsButton
          variant="neutral"
          size="touch"
          disabled={aEnviar}
          onClick={() => {
            if (window.confirm('Este registo não está em nenhuma ficha. Se o apagar, perde-se. Apagar?')) void onDescartar(r.id);
          }}
        >
          Apagar registo
        </EdsButton>
      </div>
    </article>
  );
}
