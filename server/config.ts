export interface Config {
  databaseUrl: string;
  testDatabaseUrl: string | undefined;
  port: number;
  sessionSecret: string;
  authModo: string;
  modoDemo: boolean;
  seedDemo: boolean;
  cookieSecure: boolean;
  nodeEnv: string;
}

const SEGREDO_DEV = 'segredo-de-desenvolvimento-nao-usar-em-producao';

const verdadeiro = (v: string | undefined): boolean => v?.trim().toLowerCase() === 'true';

export function lerConfig(env: NodeJS.ProcessEnv): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL é obrigatória');
  const port = env.PORT ? Number(env.PORT) : 3000;
  if (!Number.isInteger(port) || port <= 0) throw new Error(`PORT inválida: ${env.PORT}`);
  const nodeEnv = env.NODE_ENV ?? 'development';
  const segredo = env.SESSION_SECRET ?? '';
  if (nodeEnv === 'production' && segredo.length < 32) {
    throw new Error('SESSION_SECRET é obrigatória em produção e deve ter pelo menos 32 caracteres');
  }
  const modoDemo = verdadeiro(env.MODO_DEMO);
  const authModo = env.AUTH_MODO ?? 'piloto';
  if (nodeEnv === 'production' && authModo === 'piloto' && !modoDemo) {
    throw new Error('AUTH_MODO=piloto (palavra-passe sem validação) em produção só é permitido com MODO_DEMO=true');
  }
  return {
    databaseUrl,
    testDatabaseUrl: env.TEST_DATABASE_URL,
    port,
    sessionSecret: segredo || SEGREDO_DEV,
    authModo,
    modoDemo,
    seedDemo: verdadeiro(env.SEED_DEMO),
    cookieSecure: verdadeiro(env.COOKIE_SECURE),
    nodeEnv,
  };
}
