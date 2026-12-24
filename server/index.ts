import 'dotenv/config';
import { avisosConfig, lerConfig } from './config';
import { criarApp } from './app';
import { criarDb, criarPool } from './db/cliente';
import { migrar } from './db/migrar';
import { confirmarAmbiente, prepararBase } from './estado/repositorio';

async function main(): Promise<void> {
  const config = lerConfig(process.env);
  for (const aviso of avisosConfig(config)) console.warn(`AVISO: ${aviso}`);
  const pool = criarPool(config.databaseUrl);
  await migrar(pool);
  const db = criarDb(pool);
  if (config.nodeEnv === 'production') await confirmarAmbiente(db, config.modoDemo);
  // Sempre: utilizadores do piloto, configuração IT e política base (se faltarem). Demo clínica só com SEED_DEMO=true.
  await prepararBase(db, new Date(), { seedDemo: config.seedDemo });
  const app = criarApp({ db, pool, config });
  const servidor = app.listen(config.port, () => {
    console.log(`UHD API a ouvir na porta ${config.port} (modo demo: ${config.modoDemo ? 'sim' : 'não'})`);
  });
  let aTerminar = false;
  const terminar = (sinal: string): void => {
    if (aTerminar) return;
    aTerminar = true;
    console.log(`${sinal} recebido: a terminar...`);
    servidor.close((e) => {
      if (e) console.error('Erro ao fechar o servidor HTTP:', e.message);
      pool.end().then(
        () => {
          console.log('Terminado com sucesso.');
          process.exit(0);
        },
        (err) => {
          console.error('Erro ao fechar o pool:', err instanceof Error ? err.message : err);
          process.exit(1);
        },
      );
    });
    servidor.closeIdleConnections();
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => terminar('SIGTERM'));
  process.on('SIGINT', () => terminar('SIGINT'));
}

main().catch((e) => {
  console.error('Falha ao arrancar:', e instanceof Error ? e.message : e);
  process.exit(1);
});
