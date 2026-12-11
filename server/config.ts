export interface Config {
  databaseUrl: string;
  testDatabaseUrl: string | undefined;
  port: number;
  sessionSecret: string;
  authModo: string;
  modoDemo: boolean;
  seedDemo: boolean;
  cookieSecure: boolean;
}

const verdadeiro = (v: string | undefined): boolean => v?.trim().toLowerCase() === 'true';

export function lerConfig(env: NodeJS.ProcessEnv): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL é obrigatória');
  const port = env.PORT ? Number(env.PORT) : 3000;
  if (!Number.isInteger(port) || port <= 0) throw new Error(`PORT inválida: ${env.PORT}`);
  return {
    databaseUrl,
    testDatabaseUrl: env.TEST_DATABASE_URL,
    port,
    sessionSecret: env.SESSION_SECRET ?? '',
    authModo: env.AUTH_MODO ?? 'piloto',
    modoDemo: verdadeiro(env.MODO_DEMO),
    seedDemo: verdadeiro(env.SEED_DEMO),
    cookieSecure: verdadeiro(env.COOKIE_SECURE),
  };
}
