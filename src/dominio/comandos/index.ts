import type { DefinicaoComando } from '../../../shared/estado';
import { comandosAlta } from './alta';
import { comandosGestao } from './gestao';
import { comandosRotas } from './rotas';
import { comandosTerreno } from './terreno';
import { comandosTriagem } from './triagem';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const COMANDOS: Record<string, DefinicaoComando<any>> = Object.fromEntries(
  [...comandosTriagem, ...comandosTerreno, ...comandosRotas, ...comandosGestao, ...comandosAlta].map((c) => [c.nome, c]),
);
