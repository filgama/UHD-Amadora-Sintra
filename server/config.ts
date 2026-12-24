export interface Config {
  databaseUrl: string;
  testDatabaseUrl: string | undefined;
  port: number;
  sessionSecret: string;
  authModo: string;
  modoDemo: boolean;
  seedDemo: boolean;
  cookieSecure: boolean;
  /** Valor para `app.set('trust proxy', …)`; `false` = não confiar em cabeçalhos X-Forwarded-*. */
  trustProxy: boolean | number | string;
  nodeEnv: string;
}

const SEGREDO_DEV = 'segredo-de-desenvolvimento-nao-usar-em-producao';

const verdadeiro = (v: string | undefined): boolean => v?.trim().toLowerCase() === 'true';

/** `TRUST_PROXY`: vazio/`false` → false; `true` → true; inteiro (nº de proxies) → número; outro valor (`loopback`, CIDR…) → texto. */
export function lerTrustProxy(valor: string | undefined): boolean | number | string {
  const v = valor?.trim() ?? '';
  if (v === '' || v.toLowerCase() === 'false') return false;
  if (v.toLowerCase() === 'true') return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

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
  const seedDemo = verdadeiro(env.SEED_DEMO);
  if (nodeEnv === 'production' && seedDemo && !modoDemo) {
    throw new Error('SEED_DEMO=true poria doentes inventados numa base real: só é permitido com MODO_DEMO=true');
  }
  return {
    databaseUrl,
    testDatabaseUrl: env.TEST_DATABASE_URL,
    port,
    sessionSecret: segredo || SEGREDO_DEV,
    authModo,
    modoDemo,
    seedDemo,
    cookieSecure: verdadeiro(env.COOKIE_SECURE),
    trustProxy: lerTrustProxy(env.TRUST_PROXY),
    nodeEnv,
  };
}

/** Configurações que deixam arrancar mas não servem para dados reais. Mostram-se no arranque. */
export function avisosConfig(c: Config): string[] {
  if (c.nodeEnv !== 'production') return [];
  return [
    ...(c.cookieSecure ? [] : ['COOKIE_SECURE=false: a sessão pode ser lida por quem estiver na mesma rede. Usar HTTPS e COOKIE_SECURE=true.']),
    ...(c.trustProxy === true
      ? ['TRUST_PROXY=true: qualquer pessoa pode falsificar o endereço registado e contornar o limite de tentativas. Usar 1 ou loopback.']
      : []),
    ...(/\/\/uhd:uhd@/.test(c.databaseUrl) ? ['A base de dados usa a palavra-passe de origem (uhd). Alterar POSTGRES_PASSWORD.'] : []),
  ];
}
