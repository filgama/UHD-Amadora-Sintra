import { eq } from 'drizzle-orm';
import type { Tx } from '../../db/cliente';
import { moradasInternamento } from '../../db/esquema';
import type { MoradaClinica } from '../../../src/types/uhd';

type LinhaMorada = typeof moradasInternamento.$inferSelect;

export function linhaMorada(m: MoradaClinica) {
  return {
    texto: m.texto,
    codigoPostal: m.codigoPostal,
    freguesia: m.freguesia,
    concelho: m.concelho,
    lat: m.coords.lat,
    lon: m.coords.lon,
    confiancaGeocoder: m.confiancaGeocoder,
    pinConfirmadoManualmente: m.pinConfirmadoManualmente,
  };
}

export function moradaDeLinha(m: LinhaMorada): MoradaClinica {
  return {
    texto: m.texto,
    codigoPostal: m.codigoPostal,
    freguesia: m.freguesia,
    concelho: m.concelho,
    coords: { lat: m.lat, lon: m.lon },
    confiancaGeocoder: m.confiancaGeocoder,
    pinConfirmadoManualmente: m.pinConfirmadoManualmente,
  };
}

export async function inserirMorada(tx: Tx, m: MoradaClinica): Promise<string> {
  const [linha] = await tx.insert(moradasInternamento).values(linhaMorada(m)).returning({ id: moradasInternamento.id });
  return linha.id;
}

export async function atualizarMorada(tx: Tx, id: string, m: MoradaClinica): Promise<void> {
  await tx.update(moradasInternamento).set(linhaMorada(m)).where(eq(moradasInternamento.id, id));
}

export async function apagarMorada(tx: Tx, id: string): Promise<void> {
  await tx.delete(moradasInternamento).where(eq(moradasInternamento.id, id));
}
