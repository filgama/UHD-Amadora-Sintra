import { ErroComando, type EstadoDominio } from '../../../shared/estado';
import type { EpisodioUHD } from '../../types/uhd';

/** Um episódio fechado não volta a ser alterado: gravá-lo podia reabri-lo e apagar `data_alta`. */
export function episodioInternado(estado: EstadoDominio, id: string): EpisodioUHD {
  const ep = estado.episodios.find((e) => e.id === id);
  if (!ep) throw new ErroComando('nao_encontrado', `Episódio ${id.slice(0, 100)} não encontrado.`);
  if (ep.estado === 'alta_concluida') throw new ErroComando('conflito', 'Este episódio já teve alta.');
  return ep;
}
