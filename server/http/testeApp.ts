import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { criarApp } from '../app';
import { lerConfig, type Config } from '../config';
import { prepararBase } from '../estado/repositorio';
import { AGORA_TESTE } from '../estado/testeUtil';
import { criarBaseTeste, type BaseTeste } from '../test/bdTeste';

export interface ServidorTeste {
  base: BaseTeste;
  /** Mensagens de diagnóstico emitidas pelo servidor. */
  motivos: string[];
  url: string;
  /** `fetch` que acumula o cookie de sessão devolvido pelo servidor. */
  pedir(caminho: string, init?: RequestInit & { json?: unknown }): Promise<Response>;
  terminar(): Promise<void>;
}

export async function iniciarServidorTeste(
  sobrepor: Partial<Config> = {},
  opcoes: { agora?: () => Date } = {},
): Promise<ServidorTeste> {
  const base = await criarBaseTeste();
  // Por omissão com o seed de demonstração (como SEED_DEMO=true); `sobrepor.seedDemo: false` só faz o bootstrap.
  const config = { ...lerConfig({ DATABASE_URL: 'postgres://x', NODE_ENV: 'test' }), seedDemo: true, ...sobrepor };
  await prepararBase(base.db, AGORA_TESTE, { seedDemo: config.seedDemo });
  const motivos: string[] = [];
  const app = criarApp({ db: base.db, pool: base.pool, config, agora: opcoes.agora, registo: (m) => motivos.push(m) });
  const servidor: Server = await new Promise((ok) => {
    const s = app.listen(0, '127.0.0.1', () => ok(s));
  });
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  let cookie = '';
  return {
    base,
    motivos,
    url,
    async pedir(caminho, { json, ...init } = {}) {
      const headers = new Headers(init.headers);
      if (cookie) headers.set('cookie', cookie);
      if (json !== undefined) headers.set('content-type', 'application/json');
      const r = await fetch(url + caminho, { ...init, headers, body: json !== undefined ? JSON.stringify(json) : init.body });
      const sc = r.headers.get('set-cookie');
      if (sc) cookie = sc.split(';')[0]!;
      return r;
    },
    async terminar() {
      await new Promise<void>((ok) => servidor.close(() => ok()));
      await base.terminar();
    },
  };
}
