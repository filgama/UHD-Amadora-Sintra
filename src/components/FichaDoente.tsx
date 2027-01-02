import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Phone, X } from 'lucide-react';
import { dataLisboa, somarDias } from '../../shared/datas';
import { gerarIdComando } from '../api/cliente';
import { foraDoNormal, formatarDataAlta, idComandoParaEnvio, type CampoSinal, type EnvioFormulario } from '../dominio/altaUi';
import { MAX_DIAS_PREVISAO_ALTA, MAX_NOTA_CHARS } from '../dominio/comandos/ficha';
import { MAX_DESCRICAO_PRESCRICAO_CHARS, type EntradaPrescricao } from '../dominio/comandos/gestao';
import { textoPrevisaoAlta, textoReavaliacao } from '../dominio/internados';
import { leituraTardiaRecente, quandoMedido } from '../dominio/vitaisUi';
import { LABELS_PROCEDIMENTO } from '../engine/clinicalOps';
import { LABELS_TIPO_TRANSPORTE_UHD } from '../engine/uhdAssessment';
import type {
  EpisodioUHD,
  EquipaTurno,
  EventoClinicoLog,
  PerfilUtilizador,
  RegistoAvaliacaoUHD,
  RegistoMonitorizacaoVisita,
  ResultadoEnvio,
} from '../types/uhd';
import { EdsBadge, EdsButton, EdsPatientBanner, EdsSystemNotification, EdsTabs, type EdsSeverity } from './eds/EdsPrimitives';
import { HistoricoAvaliacoesList } from './HistoricoAvaliacoesList';
import { HistoricoMonitorizacaoList } from './HistoricoMonitorizacaoList';
import { HistoricoSinaisVitais } from './HistoricoSinaisVitais';
import { ListaNotas } from './ListaNotas';
import { MonitorizacaoVisitaForm } from './MonitorizacaoVisitaForm';
import { useJanelaModal } from './useJanelaModal';

/** Envia um formulário: `null` se o servidor aceitou, senão o motivo da recusa. */
type Enviar<E> = (entrada: E, idComando: string) => Promise<string | null>;

type Separador = 'resumo' | 'notas' | 'sinais' | 'monitorizacoes' | 'avaliacao';

interface FichaDoenteProps {
  episodio: EpisodioUHD;
  equipa?: EquipaTurno;
  perfilAtivo: PerfilUtilizador;
  fatorTransito: number;
  monitorizacoes: RegistoMonitorizacaoVisita[];
  avaliacoes: RegistoAvaliacaoUHD[];
  eventosLog: EventoClinicoLog[];
  onFechar: () => void;
  onTeveAlta: () => void;
  onAbrirModoTerreno: () => void;
  onAdicionarNota: Enviar<{ episodioId: string; texto: string }>;
  onAlterarPrevisaoAlta: Enviar<{ episodioId: string; data: string }>;
  onAlterarPrescricao: Enviar<EntradaPrescricao>;
  onRegistarMonitorizacaoVisita: (registo: RegistoMonitorizacaoVisita) => Promise<ResultadoEnvio>;
  onSessaoExpirada: () => void;
  sessaoExpirada: boolean;
}

const ROTULO = 'block text-xs font-semibold text-[var(--eds-text-icon-default)] mb-1';
const LIGACAO = 'eds-acao min-h-6 text-xs font-semibold text-[var(--eds-button-text-icon)]';

/** Estado clínico com texto e ícone, igual na lista e na ficha. */
export function EstadoClinico({ episodio: ep, agora }: { episodio: EpisodioUHD; agora: Date }) {
  const [Icone, severity, texto]: [typeof Clock, EdsSeverity, string] =
    ep.estado === 'alta_concluida'
      ? [CheckCircle2, 'neutral', 'Teve alta']
      : ep.estado === 'alerta_su'
        ? [AlertTriangle, 'high', 'A caminho do hospital']
        : ep.estado === 'alerta_clinico'
          ? [AlertTriangle, 'high', 'Alerta clínico']
          : ep.estado === 'reavaliacao_60m'
            ? [Clock, 'mid', textoReavaliacao(ep, agora)]
            : [CheckCircle2, 'success', 'Estável'];
  return (
    <EdsBadge severity={severity} className="!whitespace-normal max-w-full">
      <Icone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{texto}</span>
    </EdsBadge>
  );
}

/** Estado de envio de um formulário da ficha, com o mesmo `idComando` nas repetições do mesmo conteúdo. */
function useEnvio<E>(enviar: Enviar<E>) {
  const [aEnviar, setAEnviar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const envioRef = useRef<EnvioFormulario | null>(null);
  const emCursoRef = useRef(false);
  const submeter = async (entrada: E): Promise<boolean> => {
    if (emCursoRef.current) return false;
    emCursoRef.current = true;
    setAEnviar(true);
    setErro(null);
    envioRef.current = idComandoParaEnvio(envioRef.current, entrada, gerarIdComando);
    const recusa = await enviar(entrada, envioRef.current.idComando);
    emCursoRef.current = false;
    setAEnviar(false);
    setErro(recusa);
    if (recusa === null) envioRef.current = null;
    return recusa === null;
  };
  return { aEnviar, erro, setErro, submeter };
}

function Erro({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-xs font-semibold text-[var(--eds-text-icon-red)]">
      {children}
    </p>
  );
}

function Cartao({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="eds-card p-4 space-y-2.5 min-w-0" aria-label={titulo}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--eds-text-icon-default)]">{titulo}</h3>
        {acao}
      </div>
      {children}
    </section>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <div className="text-sm break-words">
      <dt className="text-xs text-[var(--eds-text-icon-label)]">{rotulo}</dt>
      <dd className="text-[var(--eds-text-icon-default)]">{children}</dd>
    </div>
  );
}

const SINAIS: { campo: CampoSinal; nome: string; unidade: string; casas?: number }[] = [
  { campo: 'pas', nome: 'PAS', unidade: 'mmHg' },
  { campo: 'pad', nome: 'PAD', unidade: 'mmHg' },
  { campo: 'fc', nome: 'FC', unidade: 'bpm' },
  { campo: 'spo2', nome: 'SpO2', unidade: '%' },
  { campo: 'temp', nome: 'Temp', unidade: '°C', casas: 1 },
];

export function FichaDoente({
  episodio: ep,
  equipa,
  perfilAtivo,
  fatorTransito,
  monitorizacoes,
  avaliacoes,
  eventosLog,
  onFechar,
  onTeveAlta,
  onAbrirModoTerreno,
  onAdicionarNota,
  onAlterarPrevisaoAlta,
  onAlterarPrescricao,
  onRegistarMonitorizacaoVisita,
  onSessaoExpirada,
  sessaoExpirada,
}: FichaDoenteProps) {
  const agora = new Date();
  const hoje = dataLisboa(agora);
  const teveAlta = ep.estado === 'alta_concluida';
  const [separador, setSeparador] = useState<Separador>('resumo');
  const janelaRef = useRef<HTMLDivElement>(null);

  const [nota, setNota] = useState('');
  const envioNota = useEnvio(onAdicionarNota);

  /** `null`: a ver; senão, o que está a ser escrito e a versão de que se partiu. */
  const [prescricao, setPrescricao] = useState<Omit<EntradaPrescricao, 'episodioId'> | null>(null);
  const envioPrescricao = useEnvio(onAlterarPrescricao);

  const previsaoAtual = somarDias(hoje, ep.previsaoAltaDias);
  /** Com a previsão ultrapassada, o campo abre em hoje. */
  const previsaoInicial = previsaoAtual < hoje ? hoje : previsaoAtual;
  const [previsao, setPrevisao] = useState<string | null>(null);
  const envioPrevisao = useEnvio(onAlterarPrevisaoAlta);

  const [aMonitorizar, setAMonitorizar] = useState(false);
  const [monitorizacaoAlterada, setMonitorizacaoAlterada] = useState(false);
  /** Muda a cada registo gravado, para o seguinte abrir em branco. */
  const [chaveMonitorizacao, setChaveMonitorizacao] = useState(0);

  const porGravar = [
    nota.trim() !== '' && 'nota',
    prescricao !== null &&
      (prescricao.descricao !== ep.prescricao.descricao ||
        prescricao.janelaInicio !== ep.prescricao.janelaInicio ||
        prescricao.janelaFim !== ep.prescricao.janelaFim) &&
      'prescrição',
    previsao !== null && previsao !== previsaoInicial && 'previsão de alta',
    monitorizacaoAlterada && 'monitorização',
  ].filter((x): x is string => typeof x === 'string');

  /** O que fazer se o utilizador confirmar que quer sair sem gravar. */
  const [saida, setSaida] = useState<(() => void) | null>(null);
  const sair = (acao: () => void) => (porGravar.length > 0 ? setSaida(() => acao) : acao());
  // Esc com o aviso aberto volta à ficha, em vez de deitar fora o que está escrito.
  useJanelaModal(janelaRef, () => (saida ? setSaida(null) : sair(onFechar)));

  const gravarNota = async (e: FormEvent) => {
    e.preventDefault();
    const texto = nota.trim();
    if (!texto) return envioNota.setErro('Escreva a nota.');
    // Só apaga o que foi gravado: o texto pode ter continuado a ser escrito durante o envio.
    if (await envioNota.submeter({ episodioId: ep.id, texto })) setNota((n) => (n.trim() === texto ? '' : n));
  };

  const gravarPrescricao = async (e: FormEvent) => {
    e.preventDefault();
    if (!prescricao) return;
    if (!prescricao.descricao.trim()) return envioPrescricao.setErro('Escreva a prescrição.');
    if (await envioPrescricao.submeter({ episodioId: ep.id, ...prescricao, descricao: prescricao.descricao.trim() })) {
      setPrescricao(null);
    }
  };

  const gravarPrevisao = async (e: FormEvent) => {
    e.preventDefault();
    if (!previsao) return envioPrevisao.setErro('Indique a data.');
    if (await envioPrevisao.submeter({ episodioId: ep.id, data: previsao })) setPrevisao(null);
  };

  const abrirPrescricao = () => {
    const { versao, descricao, janelaInicio, janelaFim } = ep.prescricao;
    envioPrescricao.setErro(null);
    setPrescricao({ versaoBase: versao, descricao, janelaInicio, janelaFim });
  };
  const prescricaoMudou = prescricao !== null && prescricao.versaoBase !== ep.prescricao.versao;

  const formularioNota = (
    <form onSubmit={gravarNota} className="space-y-2">
      <label htmlFor="ficha-nota" className={ROTULO}>
        Escrever nota
      </label>
      <textarea
        id="ficha-nota"
        rows={3}
        maxLength={MAX_NOTA_CHARS}
        value={nota}
        onChange={(e) => setNota(e.target.value)}
        placeholder="Avaliação, evolução, plano…"
        className="eds-input w-full px-3 py-2 text-sm"
      />
      <Erro>{envioNota.erro}</Erro>
      <div className="flex justify-end">
        <EdsButton type="submit" size="touch" disabled={teveAlta || envioNota.aEnviar || nota.trim() === ''}>
          {envioNota.aEnviar ? 'A gravar…' : 'Gravar nota'}
        </EdsButton>
      </div>
    </form>
  );

  const casa = ep.fichaSobrevivencia;
  const sv = ep.sinaisVitaisAtuais;
  const tardia = leituraTardiaRecente(eventosLog, ep.id, agora);
  const transporte =
    ep.tipoTransporteAdmissao === 'outro'
      ? ep.outroTipoTransporte || 'Outro transporte'
      : ep.tipoTransporteAdmissao && LABELS_TIPO_TRANSPORTE_UHD[ep.tipoTransporteAdmissao];

  return (
    <div
      ref={janelaRef}
      className="fixed inset-0 z-50 bg-[var(--eds-overlay-screen)] flex items-center justify-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Ficha de ${ep.nome}`}
      tabIndex={-1}
    >
      <div className="bg-[var(--eds-background-modal-window)] sm:border border-[var(--eds-border-container-default)] sm:rounded-[var(--eds-shape-large)] w-full max-w-4xl h-full sm:h-[90vh] flex flex-col overflow-hidden shadow-[var(--eds-level-04)]">
        <div className="px-3 sm:px-4 py-3 border-b border-[var(--eds-border-subtle-divider)] flex items-start gap-2">
          <EdsPatientBanner
            compact
            className="flex-1 min-w-0"
            nome={ep.nome}
            processo={ep.processo}
            sexo={ep.sexo}
            idade={ep.idade}
            diagnostico={ep.diagnostico}
            metadata={[{ label: 'Internamento', value: `Dia ${ep.diaInternamento}` }]}
            statusBadge={<EstadoClinico episodio={ep} agora={agora} />}
          />
          <button
            type="button"
            onClick={() => sair(onFechar)}
            aria-label="Fechar ficha"
            className="w-11 h-11 inline-flex items-center justify-center rounded-[var(--eds-shape-small)] text-[var(--eds-text-icon-label)] hover:text-[var(--eds-text-icon-default)] hover:bg-[var(--eds-state-hovered-alt-neutral)] shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-3 sm:px-4 bg-[var(--eds-background-fill-02)] border-b border-[var(--eds-border-subtle-divider)]">
          <EdsTabs
            ariaLabel="Secções da ficha"
            activeId={separador}
            onChange={setSeparador}
            className="border-b-0 min-w-0 max-w-full"
            tabs={[
              { id: 'resumo', label: 'Resumo' },
              { id: 'notas', label: 'Notas', count: ep.notasEvolucao.length },
              { id: 'sinais', label: 'Sinais vitais' },
              { id: 'monitorizacoes', label: 'Monitorizações', count: monitorizacoes.length },
              { id: 'avaliacao', label: 'Avaliação UHD', count: avaliacoes.length },
            ]}
          />
        </div>

        <div className="p-3 sm:p-5 overflow-y-auto flex-1 bg-[var(--eds-background-fill-01)] space-y-4">
          {teveAlta && (
            <EdsSystemNotification severity="warning">
              Este doente já teve alta. O que escreveu não pode ser gravado aqui; copie o texto antes de fechar.
            </EdsSystemNotification>
          )}

          {separador === 'resumo' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div className="space-y-4 min-w-0">
                <Cartao
                  titulo="Últimos sinais vitais"
                  acao={
                    <button type="button" className={LIGACAO} onClick={() => setSeparador('sinais')}>
                      Ver histórico
                    </button>
                  }
                >
                  <dl className="grid grid-cols-3 gap-x-3 gap-y-2">
                    {SINAIS.map(({ campo, nome, unidade, casas = 0 }) => {
                      const valor = sv[campo];
                      if (valor === undefined) return null;
                      const fora = foraDoNormal(campo, valor);
                      return (
                        <div key={campo}>
                          <dt className="text-xs text-[var(--eds-text-icon-label)]">{nome}</dt>
                          <dd
                            className={`text-base font-bold font-mono-tabular ${
                              fora ? 'text-[var(--eds-text-icon-red)]' : 'text-[var(--eds-text-icon-default)]'
                            }`}
                          >
                            {fora && <AlertTriangle className="inline w-3.5 h-3.5 mr-1" aria-label="Fora do normal" />}
                            {valor.toFixed(casas)} <span className="text-xs font-normal">{unidade}</span>
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                  <p className="text-xs text-[var(--eds-text-icon-label)]">Medidos: {quandoMedido(sv, agora)}</p>
                  {tardia && (
                    <EdsSystemNotification severity={tardia.foraDoNormal ? 'warning' : 'info'}>
                      Chegou mais tarde uma leitura {quandoMedido(tardia.vitais, agora)}: PA {tardia.vitais.pas}/
                      {tardia.vitais.pad}, FC {tardia.vitais.fc}, SpO₂ {tardia.vitais.spo2}%, T{' '}
                      {tardia.vitais.temp.toFixed(1)} °C{tardia.foraDoNormal && ' (fora do normal)'}. Está no histórico.
                    </EdsSystemNotification>
                  )}
                </Cartao>

                <Cartao
                  titulo="Prescrição"
                  acao={
                    prescricao === null && !teveAlta ? (
                      <button type="button" className={LIGACAO} onClick={abrirPrescricao}>
                        Alterar
                      </button>
                    ) : undefined
                  }
                >
                  <p className="text-sm text-[var(--eds-text-icon-default)] whitespace-pre-wrap break-words">
                    {ep.prescricao.descricao}
                  </p>
                  <p className="text-xs text-[var(--eds-text-icon-label)]">
                    Janela {ep.prescricao.janelaInicio}–{ep.prescricao.janelaFim} · {ep.prescricao.atualizadoPor},{' '}
                    {ep.prescricao.atualizadoEm}
                  </p>
                  {prescricao && (
                    <form
                      onSubmit={gravarPrescricao}
                      noValidate
                      className="pt-3 border-t border-[var(--eds-border-subtle-divider)] space-y-3"
                    >
                      {prescricaoMudou && (
                        <EdsSystemNotification severity="warning">
                          A prescrição mudou enquanto escrevia. Veja a atual, acima, antes de gravar.{' '}
                          <button
                            type="button"
                            className={LIGACAO}
                            onClick={() => {
                              envioPrescricao.setErro(null);
                              setPrescricao({ ...prescricao, versaoBase: ep.prescricao.versao });
                            }}
                          >
                            Já vi, manter o que escrevi
                          </button>
                        </EdsSystemNotification>
                      )}
                      <div>
                        <label htmlFor="ficha-prescricao" className={ROTULO}>
                          Nova prescrição
                        </label>
                        <textarea
                          id="ficha-prescricao"
                          autoFocus
                          disabled={envioPrescricao.aEnviar}
                          rows={3}
                          maxLength={MAX_DESCRICAO_PRESCRICAO_CHARS}
                          value={prescricao.descricao}
                          onChange={(e) => setPrescricao({ ...prescricao, descricao: e.target.value })}
                          className="eds-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        {(['janelaInicio', 'janelaFim'] as const).map((campo) => (
                          <div key={campo}>
                            <label htmlFor={`ficha-${campo}`} className={ROTULO}>
                              {campo === 'janelaInicio' ? 'Das' : 'Às'}
                            </label>
                            <input
                              id={`ficha-${campo}`}
                              type="time"
                              disabled={envioPrescricao.aEnviar}
                              value={prescricao[campo]}
                              onChange={(e) => setPrescricao({ ...prescricao, [campo]: e.target.value })}
                              className="eds-input w-full min-h-[44px] px-3 text-sm"
                            />
                          </div>
                        ))}
                      </div>
                      <Erro>{envioPrescricao.erro}</Erro>
                      <div className="flex flex-wrap justify-end gap-2">
                        <EdsButton
                          variant="neutral"
                          size="touch"
                          disabled={envioPrescricao.aEnviar}
                          onClick={() => setPrescricao(null)}
                        >
                          Cancelar
                        </EdsButton>
                        <EdsButton
                          type="submit"
                          size="touch"
                          disabled={teveAlta || prescricaoMudou || envioPrescricao.aEnviar}
                        >
                          {envioPrescricao.aEnviar ? 'A gravar…' : 'Gravar prescrição'}
                        </EdsButton>
                      </div>
                    </form>
                  )}
                </Cartao>

                <Cartao
                  titulo="Internamento"
                  acao={
                    previsao === null && !teveAlta ? (
                      <button
                        type="button"
                        className={LIGACAO}
                        onClick={() => {
                          envioPrevisao.setErro(null);
                          setPrevisao(previsaoInicial);
                        }}
                      >
                        Mudar previsão
                      </button>
                    ) : undefined
                  }
                >
                  <dl className="space-y-2">
                    {!teveAlta && (
                      <Dado rotulo="Previsão de alta">
                        <span className={ep.previsaoAltaDias < 0 ? 'font-semibold text-[var(--eds-text-icon-orange)]' : ''}>
                          {textoPrevisaoAlta(ep.previsaoAltaDias)}
                        </span>{' '}
                        ({formatarDataAlta(previsaoAtual)})
                      </Dado>
                    )}
                    <Dado rotulo="Procedimentos">{ep.procedimentos.map((p) => LABELS_PROCEDIMENTO[p]).join(', ')}</Dado>
                    <Dado rotulo="Equipa">
                      {equipa ? `${equipa.nome} (${ep.ordemNaRota}.ª visita)` : ep.equipaId}
                    </Dado>
                    <Dado rotulo="Transporte na admissão">{transporte}</Dado>
                  </dl>
                  {previsao !== null && (
                    <form
                      onSubmit={gravarPrevisao}
                      noValidate
                      className="pt-3 border-t border-[var(--eds-border-subtle-divider)] space-y-3"
                    >
                      <div>
                        <label htmlFor="ficha-previsao" className={ROTULO}>
                          Nova previsão de alta
                        </label>
                        <input
                          id="ficha-previsao"
                          type="date"
                          autoFocus
                          disabled={envioPrevisao.aEnviar}
                          min={hoje}
                          max={somarDias(hoje, MAX_DIAS_PREVISAO_ALTA)}
                          value={previsao}
                          onChange={(e) => setPrevisao(e.target.value)}
                          className="eds-input w-full min-h-[44px] px-3 text-sm"
                        />
                      </div>
                      <Erro>{envioPrevisao.erro}</Erro>
                      <div className="flex flex-wrap justify-end gap-2">
                        <EdsButton
                          variant="neutral"
                          size="touch"
                          disabled={envioPrevisao.aEnviar}
                          onClick={() => setPrevisao(null)}
                        >
                          Cancelar
                        </EdsButton>
                        <EdsButton type="submit" size="touch" disabled={teveAlta || envioPrevisao.aEnviar}>
                          {envioPrevisao.aEnviar ? 'A gravar…' : 'Gravar previsão'}
                        </EdsButton>
                      </div>
                    </form>
                  )}
                </Cartao>
              </div>

              <div className="space-y-4 min-w-0">
                <Cartao
                  titulo="Notas"
                  acao={
                    ep.notasEvolucao.length > 3 ? (
                      <button type="button" className={LIGACAO} onClick={() => setSeparador('notas')}>
                        Ver todas ({ep.notasEvolucao.length})
                      </button>
                    ) : undefined
                  }
                >
                  {formularioNota}
                  <div className="pt-3 border-t border-[var(--eds-border-subtle-divider)]">
                    <ListaNotas notas={ep.notasEvolucao.slice(0, 3)} />
                  </div>
                </Cartao>

                <Cartao titulo="Casa e contactos">
                  <dl className="space-y-2">
                    <Dado rotulo="Morada">
                      {ep.moradaInternamento.texto}, {ep.moradaInternamento.freguesia}
                    </Dado>
                    <Dado rotulo={casa.doenteAutonomo ? 'Contacto do doente' : 'Cuidador'}>
                      {casa.cuidadorPrincipalResumo || casa.cuidadorSecundario}
                    </Dado>
                    <Dado rotulo="Andar e elevador">{casa.andarElevador}</Dado>
                    <Dado rotulo="Código e campainha">
                      {[casa.codigoPredio, casa.campainha].filter(Boolean).join(' · ')}
                    </Dado>
                    <Dado rotulo="Ponto de referência">{casa.pontoReferencia}</Dado>
                    <Dado rotulo="Estacionamento">{casa.notaEstacionamento}</Dado>
                    <Dado rotulo="Animais">{casa.animais}</Dado>
                  </dl>
                  {equipa && (
                    <a
                      href={`tel:${equipa.telefoneDireto.replace(/\s+/g, '')}`}
                      className={`${LIGACAO} min-h-[44px] sm:min-h-6`}
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      Ligar à equipa ({equipa.telefoneDireto})
                    </a>
                  )}
                </Cartao>
              </div>
            </div>
          )}

          {separador === 'notas' && (
            <div className="space-y-4">
              {formularioNota}
              <ListaNotas notas={ep.notasEvolucao} />
            </div>
          )}

          {separador === 'sinais' && (
            <HistoricoSinaisVitais
              episodioId={ep.id}
              versaoSinais={JSON.stringify([sv, tardia])}
              onSessaoExpirada={onSessaoExpirada}
              sessaoExpirada={sessaoExpirada}
            />
          )}

          {separador === 'monitorizacoes' && !aMonitorizar && (
            <div className="space-y-3">
              {monitorizacoes.length > 0 && !teveAlta && (
                <EdsButton size="touch" onClick={() => setAMonitorizar(true)}>
                  Nova monitorização
                </EdsButton>
              )}
              <HistoricoMonitorizacaoList
                registos={monitorizacoes}
                onCriarNovo={teveAlta ? undefined : () => setAMonitorizar(true)}
              />
            </div>
          )}
          {/* Escondido, e não retirado, ao mudar de separador: o que está escrito mantém-se. */}
          {aMonitorizar && (
            <div hidden={separador !== 'monitorizacoes'}>
              <MonitorizacaoVisitaForm
                key={chaveMonitorizacao}
                onRascunho={(r) => setMonitorizacaoAlterada(r !== null)}
                bloqueado={teveAlta}
                contexto="camas_virtuais"
                episodio={ep}
                perfilAtivo={perfilAtivo}
                equipaTurno={equipa}
                fatorTransito={fatorTransito}
                onSubmeter={async (registo) => {
                  const resultado = await onRegistarMonitorizacaoVisita(registo);
                  // Só volta à lista quando ficou gravado; senão o que está escrito mantém-se.
                  if (resultado !== 'falhou') {
                    setAMonitorizar(false);
                    setMonitorizacaoAlterada(false);
                    setChaveMonitorizacao((n) => n + 1);
                  }
                  return resultado;
                }}
                onCancelar={() => {
                  const cancelar = () => {
                    setAMonitorizar(false);
                    setMonitorizacaoAlterada(false);
                    setSaida(null);
                  };
                  if (monitorizacaoAlterada) setSaida(() => cancelar);
                  else cancelar();
                }}
              />
            </div>
          )}

          {separador === 'avaliacao' && <HistoricoAvaliacoesList registos={avaliacoes} />}
        </div>

        <div className="px-3 sm:px-4 py-3 border-t border-[var(--eds-border-subtle-divider)]">
          {saida ? (
            <div role="alert" className="flex flex-wrap items-center justify-end gap-2">
              <span className="text-sm font-semibold text-[var(--eds-text-icon-default)] mr-auto">
                Por gravar: {porGravar.join(', ')}. Se sair, perde o que escreveu.
              </span>
              <EdsButton variant="danger" size="touch" onClick={() => saida()}>
                Sair sem gravar
              </EdsButton>
              <EdsButton size="touch" autoFocus onClick={() => setSaida(null)}>
                Continuar a escrever
              </EdsButton>
            </div>
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              {!teveAlta && (
                <>
                  <EdsButton variant="neutral" size="touch" onClick={() => sair(onAbrirModoTerreno)}>
                    Abrir visita
                  </EdsButton>
                  <EdsButton
                    variant="neutral"
                    size="touch"
                    onClick={() =>
                      sair(() => {
                        setSaida(null);
                        onTeveAlta();
                      })
                    }
                  >
                    Teve alta
                  </EdsButton>
                </>
              )}
              <EdsButton variant="secondary" size="touch" onClick={() => sair(onFechar)}>
                Fechar
              </EdsButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
