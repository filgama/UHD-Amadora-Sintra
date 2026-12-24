import { CAMPOS_VITAIS, LIMITES_VITAIS, vitaisAConfirmar } from '../../shared/limitesVitais';
import type { EpisodioUHD } from '../types/uhd';
import { lerVitais, type CamposVitais } from './vitaisUi';

/**
 * Registo feito com a aplicação aberta sem rede, sem se saber de que doente é a ficha. Fica no dispositivo até
 * alguém, com rede, confirmar o nome e o processo.
 */
export interface RegistoEmergencia {
  id: string;
  /** Um por comando, gerados logo: repetir a associação não grava duas vezes. */
  idVitais: string;
  idNota: string;
  mecanografico: string;
  processo: string;
  vitais: CamposVitais;
  /** Quem mediu confirmou um valor fora do habitual. */
  valoresConfirmados: boolean;
  nota: string;
  registadoEm: string;
}

const normalizar = (processo: string) => processo.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Só sugere quando o número é exatamente o mesmo; quem confirma é a pessoa. */
export function episodioDoProcesso(episodios: EpisodioUHD[], processo: string): EpisodioUHD | undefined {
  const n = normalizar(processo);
  return n === '' ? undefined : episodios.find((e) => e.estado !== 'alta_concluida' && normalizar(e.processo) === n);
}

const escritos = (v: CamposVitais) => CAMPOS_VITAIS.filter((c) => String(v[c]).trim() !== '');

/** O que falta para guardar, ou `null`. */
export function erroEmergencia(r: Pick<RegistoEmergencia, 'mecanografico' | 'processo' | 'vitais' | 'nota' | 'valoresConfirmados'>): string | null {
  if (!r.mecanografico.trim()) return 'Escreva o seu número mecanográfico.';
  if (!r.processo.trim()) return 'Escreva o número do processo do doente.';
  const medidos = escritos(r.vitais);
  if (medidos.length === 0 && !r.nota.trim()) return 'Escreva os sinais vitais ou uma nota.';
  // Um campo por medir é aceite; um valor impossível não.
  const { erro, valores } = lerVitais(r.vitais);
  if (valores && !r.valoresConfirmados) {
    const duvidas = vitaisAConfirmar(valores);
    if (duvidas.length > 0) return `Confirme a medição: ${duvidas.join('; ')}.`;
  }
  const impossivel = erro?.match(/Valor não aceite: .*/)?.[0];
  return impossivel ?? null;
}

/** Comandos que passam o registo para a ficha do doente confirmado. */
export function comandosDaEmergencia(r: RegistoEmergencia, ep: Pick<EpisodioUHD, 'id'>) {
  const base = { registadoEm: r.registadoEm, estadoRede: 'offline' as const, modoAviao: true, episodioId: ep.id };
  const { valores } = lerVitais(r.vitais);
  // Uma medição incompleta não é uma leitura de sinais vitais: vai escrita na nota.
  const parcial = valores
    ? ''
    : escritos(r.vitais)
        .map((c) => `${LIMITES_VITAIS[c].nome} ${r.vitais[c]}`)
        .join(', ');
  const texto = [r.nota.trim(), parcial && `Medição incompleta: ${parcial}.`].filter(Boolean).join('\n');
  return [
    ...(valores
      ? [
          {
            nome: 'registarSinaisVitais',
            idComando: r.idVitais,
            entrada: {
              ...base,
              vitais: { ...valores, registadoEm: '' },
              ...(r.valoresConfirmados && { valoresConfirmados: true }),
            },
          },
        ]
      : []),
    ...(texto ? [{ nome: 'escreverNota', idComando: r.idNota, entrada: { ...base, texto } }] : []),
  ];
}
