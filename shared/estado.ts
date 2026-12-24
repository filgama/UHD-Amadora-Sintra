import type { z } from 'zod';
import type {
  AmostraBiologica,
  CandidatoSU,
  ConfiguracaoIntegracaoIT,
  ConflitoSync,
  EntradaAuditoriaPolitica,
  EpisodioUHD,
  EquipaTurno,
  EquipamentoHospitalar,
  EventoClinicoLog,
  PedidoVisitaNaoProgramada,
  PerfilUtilizador,
  PoliticaElegibilidade,
  RegistoAvaliacaoUHD,
  RegistoMonitorizacaoVisita,
  RegistoRecusa,
} from '../src/types/uhd';
import type { PedidoTransporte, RespostaSatisfacao, Reuniao, Tarefa } from './ficha';

export interface EstadoDominio {
  candidatos: CandidatoSU[];
  episodios: EpisodioUHD[];
  equipas: EquipaTurno[];
  amostras: AmostraBiologica[];
  equipamentos: EquipamentoHospitalar[];
  recusas: RegistoRecusa[];
  eventosLog: EventoClinicoLog[];
  conflitos: ConflitoSync[];
  monitorizacoes: RegistoMonitorizacaoVisita[];
  avaliacoesUHD: RegistoAvaliacaoUHD[];
  pedidosNaoProgramados: PedidoVisitaNaoProgramada[];
  /** Da mais recente para a mais antiga. */
  reunioes: Reuniao[];
  tarefas: Tarefa[];
  transportes: PedidoTransporte[];
  /** Só as respostas acabadas de registar: as guardadas leem-se nas métricas, já somadas. */
  respostasSatisfacao: RespostaSatisfacao[];
  malaCheckedIds: Record<string, boolean>;
  kmPoupadosHoje: number;
  politicaElegibilidade: PoliticaElegibilidade;
  auditoriaPolitica: EntradaAuditoriaPolitica[];
  configuracaoIT: ConfiguracaoIntegracaoIT;
}

export interface ContextoComando {
  agora: Date;
  perfil: PerfilUtilizador;
  modoDemo: boolean;
  /** Execução local, no browser, de um pedido ainda por enviar. O servidor nunca o define. */
  semRede?: boolean;
}

export interface ResultadoComando<D = unknown> {
  estado: EstadoDominio;
  mensagem?: string;
  dados?: D;
}

export interface DefinicaoComando<I, D = unknown> {
  nome: string;
  entrada: z.ZodType<I>;
  /** edicao_registo exige `versao` na entrada. */
  tipo: 'intencao' | 'edicao_registo';
  permitido(perfil: PerfilUtilizador, ctx: ContextoComando): boolean;
  /**
   * Obrigatório em `edicao_registo`: versão guardada do registo que a entrada edita (`undefined` se não existe).
   * O servidor compara-a com `entrada.versao` antes de executar (diferente → 409 `conflito_versao`).
   */
  versaoAtual?(estado: EstadoDominio, entrada: I): number | undefined;
  executar(estado: EstadoDominio, entrada: I, ctx: ContextoComando): ResultadoComando<D>;
}

export class ErroComando extends Error {
  constructor(
    public codigo: 'invalido' | 'proibido' | 'nao_encontrado' | 'conflito',
    msg: string,
  ) {
    super(msg);
    this.name = 'ErroComando';
  }
}
