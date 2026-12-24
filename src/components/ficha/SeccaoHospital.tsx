import { useState } from 'react';
import { dataHoraDeLisboa, dataLisboa, horaLisboa, quandoLisboa } from '../../../shared/datas';
import { EdsButton } from '../eds/EdsPrimitives';
import { BotaoEditar, Campo, CAMPO, FormFicha, QuemEscreveu, Seccao } from './FormFicha';
import { rascunhoDe, type PropsSeccao } from './SeccoesFicha';

/** Ida não programada à urgência e volta a casa. Regista o que aconteceu; não chama ninguém. */
export function SeccaoHospital(p: PropsSeccao) {
  const [registar, setRegistar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aEnviar, setAEnviar] = useState(false);
  const e = p.episodio;
  const fora = e.estado === 'alerta_su';
  const agora = new Date();
  return (
    <Seccao
      titulo="Ida ao hospital"
      acao={!p.soLeitura && !fora && !registar && <BotaoEditar onClick={() => setRegistar(true)}>Foi para o hospital</BotaoEditar>}
    >
      {registar && !fora ? (
        <FormFicha<{ dia: string; hora: string; causa: string }>
          rascunhoId={rascunhoDe(p, 'ida-su')}
          titulo="Ida ao hospital"
          inicial={{ dia: dataLisboa(agora), hora: horaLisboa(agora), causa: '' }}
          textoGravar="Registar ida"
          onGravar={(v) =>
            p.enviar('registarIdaSU', {
              episodioId: e.id,
              em: dataHoraDeLisboa(new Date(`${v.dia}T12:00:00Z`), v.hora).toISOString(),
              causa: v.causa,
            })
          }
          onFechar={() => setRegistar(false)}
        >
          {(v, mudar) => (
            <>
              <p className="text-xs">Isto não chama ajuda. Numa emergência, ligue primeiro 112.</p>
              <Campo rotulo="Causa">
                <input className={CAMPO} required maxLength={500} value={v.causa} onChange={(ev) => mudar({ causa: ev.target.value })} />
              </Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="Dia em que saiu">
                  <input type="date" className={CAMPO} required max={dataLisboa(agora)} value={v.dia} onChange={(ev) => mudar({ dia: ev.target.value })} />
                </Campo>
                <Campo rotulo="Hora">
                  <input type="time" className={CAMPO} required value={v.hora} onChange={(ev) => mudar({ hora: ev.target.value })} />
                </Campo>
              </div>
            </>
          )}
        </FormFicha>
      ) : e.idaSu ? (
        <div>
          <p className="text-sm break-words">
            Saiu {quandoLisboa(new Date(e.idaSu.em), agora)}: {e.idaSu.causa}
          </p>
          {e.idaSu.voltouEm && (
            <p className="text-sm">
              Voltou a casa {quandoLisboa(new Date(e.idaSu.voltouEm), agora)} ({e.idaSu.voltouPor})
            </p>
          )}
          <QuemEscreveu a={{ autorNome: e.idaSu.autorNome, em: e.idaSu.registadaEm }} />
        </div>
      ) : (
        <p className="text-sm text-[var(--eds-text-icon-label)]">{fora ? (e.alertaSuDetalhe ?? 'A caminho do hospital.') : 'Nenhuma registada neste internamento.'}</p>
      )}
      {fora && !p.soLeitura && (
        <>
          {erro && (
            <p role="alert" className="text-sm font-semibold text-[var(--eds-text-icon-red)]">
              {erro}
            </p>
          )}
          <EdsButton
            variant="primary"
            size="touch"
            disabled={aEnviar}
            onClick={async () => {
              setAEnviar(true);
              setErro(await p.enviar('registarVoltaCasa', { episodioId: e.id }));
              setAEnviar(false);
            }}
          >
            Voltou a casa
          </EdsButton>
          <p className="text-xs text-[var(--eds-text-icon-label)]">Se ficou internado no hospital, registe a alta como transferência.</p>
        </>
      )}
    </Seccao>
  );
}

export function SeccaoNutricao(p: PropsSeccao) {
  const [registar, setRegistar] = useState(false);
  const r = p.episodio.rastreioNutricional;
  return (
    <Seccao titulo="Rastreio nutricional" acao={!p.soLeitura && !registar && <BotaoEditar onClick={() => setRegistar(true)}>{r ? 'Repetir' : 'Registar'}</BotaoEditar>}>
      {registar ? (
        <FormFicha<{ emRisco: '' | 'sim' | 'nao' }>
          rascunhoId={rascunhoDe(p, 'nutricao')}
          titulo="Rastreio nutricional"
          inicial={{ emRisco: '' }}
          textoGravar="Registar"
          onGravar={(v) => p.enviar('registarRastreioNutricional', { episodioId: p.episodio.id, emRisco: v.emRisco === 'sim', rastreioAnteriorId: r?.id ?? null })}
          onFechar={() => setRegistar(false)}
        >
          {(v, mudar) => (
            <Campo rotulo="Resultado" ajuda="O rastreio faz-se com o instrumento do hospital. Aqui regista-se só o resultado.">
              <select className={CAMPO} required value={v.emRisco} onChange={(ev) => mudar({ emRisco: ev.target.value as typeof v.emRisco })}>
                <option value="">Escolha</option>
                <option value="nao">Sem risco</option>
                <option value="sim">Com risco</option>
              </select>
            </Campo>
          )}
        </FormFicha>
      ) : r ? (
        <div>
          <p className="text-sm">{r.emRisco ? 'Com risco' : 'Sem risco'}</p>
          <QuemEscreveu a={r} />
        </div>
      ) : (
        <p className="text-sm text-[var(--eds-text-icon-orange)]">Por avaliar</p>
      )}
    </Seccao>
  );
}
