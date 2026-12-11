import type { DefinicaoComando } from '../../../shared/estado';
import { comandosTerreno } from './terreno';
import { comandosTriagem } from './triagem';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const COMANDOS: Record<string, DefinicaoComando<any>> = Object.fromEntries(
  [...comandosTriagem, ...comandosTerreno].map((c) => [c.nome, c]),
);
