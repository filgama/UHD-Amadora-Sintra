import type { Acontecimento } from '../../shared/ficha';
import { pedido } from './cliente';

export async function obterAcontecimentos(episodioId: string): Promise<Acontecimento[]> {
  const r = await pedido<{ acontecimentos: Acontecimento[] }>('GET', `/episodios/${encodeURIComponent(episodioId)}/ficha`);
  return r.acontecimentos;
}
