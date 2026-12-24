import type { DefinicaoComando } from '../../../shared/estado';
import { comandosAlta } from './alta';
import { comandosFicha } from './ficha';
import { comandosGestao } from './gestao';
import { comandosReuniao } from './reuniao';
import { comandosRotas } from './rotas';
import { comandosSeguimento } from './seguimento';
import { comandosTerreno } from './terreno';
import { comandosTriagem } from './triagem';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const COMANDOS: Record<string, DefinicaoComando<any>> = Object.fromEntries(
  [...comandosTriagem, ...comandosTerreno, ...comandosRotas, ...comandosGestao, ...comandosAlta, ...comandosFicha, ...comandosReuniao, ...comandosSeguimento].map((c) => [c.nome, c]),
);
