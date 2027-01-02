import type { ResultadoGestao } from '../../shared/gestao';
import { pedido } from './cliente';

export const obterGestao = (): Promise<ResultadoGestao> => pedido<ResultadoGestao>('GET', '/gestao');
