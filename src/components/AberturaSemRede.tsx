import { useEffect, useState } from 'react';
import { alertasPorEnviar, descreverSemDoente } from '../api/aplicacaoLocal';
import { cofreIndisponivel, filaOffline, telefoneCoordenacao } from '../api/dispositivo';
import { novoId } from '../dominio/id';
import { erroEmergencia, type RegistoEmergencia } from '../dominio/emergencia';
import { lerVitais } from '../dominio/vitaisUi';
import { classificarSinaisVitais } from '../engine/clinicalOps';
import { CAMPOS_VITAIS, LIMITES_VITAIS, vitaisAConfirmar } from '../../shared/limitesVitais';
import { AlertaPorEnviar } from './IndicadorRede';
import { EdsButton, EdsSystemNotification } from './eds/EdsPrimitives';
import { contar } from '../../shared/texto';

type Campos = Pick<RegistoEmergencia, 'mecanografico' | 'processo' | 'vitais' | 'nota' | 'valoresConfirmados'>;
const VAZIO: Campos = {
  mecanografico: '',
  processo: '',
  vitais: { pas: '', pad: '', fc: '', spo2: '', temp: '' },
  nota: '',
  valoresConfirmados: false,
};
const RASCUNHO = 'emergencia';

const alarmante = (r: Pick<RegistoEmergencia, 'vitais'>) => {
  const { valores } = lerVitais(r.vitais);
  return valores !== null && classificarSinaisVitais({ ...valores, registadoEm: '' }).nivel === 'critico';
};

/**
 * O que se pode fazer quando a aplicação abre sem servidor. Ninguém entrou, por isso não se mostra o nome nem os
 * valores de nenhum doente.
 */
export function AberturaSemRede() {
  const [, atualizar] = useState(0);
  useEffect(() => filaOffline.aoMudar(() => atualizar((n) => n + 1)), []);
  const [campos, setCampos] = useState<Campos | null>(() => filaOffline.rascunho<Campos>(RASCUNHO)?.valor ?? null);
  const [erro, setErro] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const [aGuardar, setAGuardar] = useState(false);

  const mudar = (novos: Partial<Campos>) => {
    const c = { ...(campos ?? VAZIO), ...novos };
    setCampos(c);
    setErro(null);
    void filaOffline.guardarRascunho(RASCUNHO, c);
  };
  const pendentes = filaOffline.itens();
  const emergencias = filaOffline.emergencias();
  const alertas = alertasPorEnviar(pendentes).length + emergencias.filter(alarmante).length;
  const valores = campos && lerVitais(campos.vitais).valores;
  const duvidas = valores ? vitaisAConfirmar(valores) : [];

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campos || aGuardar) return;
    const problema = erroEmergencia(campos);
    if (problema) return setErro(problema);
    setAGuardar(true);
    const ok = await filaOffline.guardarEmergencia({
      ...campos,
      id: novoId(),
      idVitais: novoId(),
      idNota: novoId(),
      registadoEm: new Date().toISOString(),
    });
    setAGuardar(false);
    if (!ok) return setErro('Não foi possível guardar neste dispositivo. Escreva em papel e ligue à Coordenação.');
    setCampos(null);
    setGuardado(true);
    void filaOffline.guardarRascunho(RASCUNHO, undefined);
  };

  return (
    <section aria-label="Sem ligação ao servidor" className="space-y-4 pt-4 border-t border-[var(--eds-border-subtle-divider)] text-sm">
      <AlertaPorEnviar quantos={alertas} telefone={telefoneCoordenacao()} />
      <p>
        Os doentes não aparecem sem rede: por proteção de dados, a lista não fica guardada no telemóvel. Use a folha em
        papel ou ligue à Coordenação{telefoneCoordenacao() && ` (${telefoneCoordenacao()})`}.
      </p>
      {cofreIndisponivel && (
        <p role="alert" className="font-semibold text-[var(--eds-text-icon-red)]">
          Pode haver registos guardados que não se conseguiram abrir. Feche e volte a abrir a aplicação.
        </p>
      )}
      {pendentes.length + emergencias.length > 0 && (
        <div>
          <p className="font-semibold">{contar(pendentes.length + emergencias.length, 'registo', 'registos')} por enviar neste dispositivo</p>
          <ul className="mt-1 text-xs text-[var(--eds-text-icon-label)] space-y-0.5">
            {pendentes.map((p) => (
              <li key={p.idComando}>{descreverSemDoente(p)}</li>
            ))}
            {emergencias.map((r) => (
              <li key={r.id}>{descreverSemDoente({ ...r, idComando: r.id, nome: 'Registo de emergência', entrada: r, criadoEm: r.registadoEm, utilizadorId: '' })}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs">Seguem quando houver rede e a pessoa que os fez entrar na aplicação.</p>
        </div>
      )}
      {guardado && !campos && (
        <EdsSystemNotification severity="success">
          Registo guardado neste dispositivo. Ainda não está na ficha do doente: com rede, entre na aplicação e confirme
          de quem é.
        </EdsSystemNotification>
      )}
      {!campos ? (
        <EdsButton
          variant="neutral"
          size="touch"
          className="w-full"
          onClick={() => {
            setGuardado(false);
            mudar({});
          }}
        >
          Fazer registo de emergência
        </EdsButton>
      ) : (
        <form onSubmit={(e) => void guardar(e)} className="space-y-3" aria-label="Registo de emergência">
          <h2 className="font-bold">Registo de emergência</h2>
          {(
            [
              ['mecanografico', 'O seu número mecanográfico'],
              ['processo', 'Número do processo do doente'],
            ] as const
          ).map(([campo, rotulo]) => (
            <label key={campo} className="block text-xs font-semibold space-y-1">
              {rotulo}
              <input
                className="eds-input w-full min-h-[44px] px-3 text-base"
                value={campos[campo]}
                maxLength={50}
                autoComplete="off"
                onChange={(e) => mudar({ [campo]: e.target.value })}
              />
            </label>
          ))}
          <div className="grid grid-cols-2 gap-2">
            {CAMPOS_VITAIS.map((c) => (
              <label key={c} className="block text-xs font-semibold space-y-1">
                {LIMITES_VITAIS[c].nome}
                <input
                  className="eds-input w-full min-h-[44px] px-3 text-base"
                  inputMode="decimal"
                  value={campos.vitais[c]}
                  onChange={(e) =>
                    mudar({ vitais: { ...campos.vitais, [c]: e.target.value.replace(',', '.') }, valoresConfirmados: false })
                  }
                />
              </label>
            ))}
          </div>
          <label className="block text-xs font-semibold space-y-1">
            Nota
            <textarea
              className="eds-input w-full p-3 text-base"
              rows={3}
              maxLength={1500}
              value={campos.nota}
              onChange={(e) => mudar({ nota: e.target.value })}
            />
          </label>
          {duvidas.length > 0 && (
            <label className="flex items-start gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                className="mt-0.5 w-5 h-5"
                checked={campos.valoresConfirmados}
                onChange={(e) => mudar({ valoresConfirmados: e.target.checked })}
              />
              Confirmo que medi bem: {duvidas.join('; ')}.
            </label>
          )}
          {alarmante(campos) && <AlertaPorEnviar quantos={1} telefone={telefoneCoordenacao()} />}
          {erro && (
            <p role="alert" className="text-sm font-semibold text-[var(--eds-text-icon-red)]">
              {erro}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <EdsButton type="submit" variant="primary" size="touch" disabled={aGuardar}>
              Guardar neste dispositivo
            </EdsButton>
            <EdsButton
              type="button"
              variant="neutral"
              size="touch"
              onClick={() => {
                setCampos(null);
                void filaOffline.guardarRascunho(RASCUNHO, undefined);
              }}
            >
              Cancelar
            </EdsButton>
          </div>
        </form>
      )}
    </section>
  );
}
