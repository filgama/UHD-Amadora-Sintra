import { CAMPOS_VITAIS, FR_MAX, FR_MIN, LIMITES_VITAIS, type CampoVital } from '../../shared/limitesVitais';
import type { RascunhoVisita } from './visitaAtiva';
import type { SinaisVitais } from '../types/uhd';

export type CamposVitais = Record<CampoVital, string | number>;

export type LeituraVitais =
  | { valores: Omit<SinaisVitais, 'registadoEm'>; erro: null }
  | { valores: null; erro: string };

/** Lê os campos do formulário. Um campo vazio ou impossível nunca é substituído por um valor suposto. */
export function lerVitais(campos: CamposVitais): LeituraVitais {
  const valores = { pas: 0, pad: 0, fc: 0, spo2: 0, temp: 0 };
  const vazios: string[] = [];
  const errados: string[] = [];
  for (const campo of CAMPOS_VITAIS) {
    const { nome, minAbs: min, maxAbs: max, inteiro } = LIMITES_VITAIS[campo];
    const texto = String(campos[campo]).trim();
    const valor = Number(texto);
    if (texto === '') vazios.push(nome);
    else if (!Number.isFinite(valor) || valor < min || valor > max || (inteiro && !Number.isInteger(valor))) {
      errados.push(`${nome} (${min} a ${max}${inteiro ? ', sem casas decimais' : ''})`);
    } else valores[campo] = valor;
  }
  if (vazios.length + errados.length === 0) return { valores, erro: null };
  const partes = [
    ...(vazios.length > 0 ? [`Falta medir: ${vazios.join(', ')}.`] : []),
    ...(errados.length > 0 ? [`Valor não aceite: ${errados.join(', ')}.`] : []),
  ];
  return { valores: null, erro: partes.join(' ') };
}

/** Os três campos do NEWS2 são opcionais: vazio fica por registar; um valor impossível impede de gravar. */
export function lerNews2(c: Pick<RascunhoVisita, 'fr' | 'oxigenio' | 'consciencia'>): {
  valores: Pick<SinaisVitais, 'fr' | 'oxigenio' | 'consciencia'>;
  erro: string | null;
} {
  const fr = Number(c.fr);
  const erro =
    c.fr.trim() !== '' && (!Number.isInteger(fr) || fr < FR_MIN || fr > FR_MAX)
      ? `Valor não aceite: frequência respiratória (${FR_MIN} a ${FR_MAX}, sem casas decimais).`
      : null;
  return {
    valores: {
      ...(c.fr.trim() !== '' && !erro && { fr }),
      ...(c.oxigenio !== '' && { oxigenio: c.oxigenio === 'sim' }),
      ...(c.consciencia !== '' && { consciencia: c.consciencia }),
    },
    erro,
  };
}

/** Quando foi feita a medição: dia e hora de Lisboa, ou o texto original se a leitura não tem hora própria. */
export function rotuloMedicao(sv: Pick<SinaisVitais, 'registadoEm' | 'medidoEm'>): string {
  if (!sv.medidoEm) return sv.registadoEm;
  return new Date(sv.medidoEm).toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Lisbon',
  });
}
