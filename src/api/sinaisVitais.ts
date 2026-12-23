import type { RegistoSinais } from '../../shared/sinaisVitais';
import { pedido } from './cliente';

export async function obterSinaisVitais(episodioId: string): Promise<RegistoSinais[]> {
  const { registos } = await pedido<{ registos: RegistoSinais[] }>(
    'GET',
    `/episodios/${encodeURIComponent(episodioId)}/sinais-vitais`,
  );
  return registos;
}
