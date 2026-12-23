/**
 * Chaves de `pg_advisory_xact_lock` usadas pelo servidor (todas aqui, para não colidirem).
 * O bloqueio é libertado no fim da transação.
 */

/** Carregamento inicial (bootstrap / seed de demonstração): várias instâncias a arrancar ao mesmo tempo. */
export const BLOQUEIO_SEED = 7311001;

/**
 * Transação de escrita de cada comando: serializa os comandos para que invariantes entre registos
 * (ex.: capacidade de camas virtuais) sejam verificadas sobre o estado já gravado pelos outros.
 */
export const BLOQUEIO_COMANDOS = 7311002;
