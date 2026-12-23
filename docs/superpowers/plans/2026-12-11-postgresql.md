# UHD Amadora-Sintra — PostgreSQL e API — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o `localStorage` por PostgreSQL com modelo híbrido (entidades centrais relacionais, conteúdo dos formulários HFF em `JSONB`), uma API Express com sessões e RBAC no servidor, e instalação por Docker, mantendo as vistas atuais.

**Architecture:** O estado continua a ter a forma `EstadoDominio` (o atual `PersistedState`). Cada handler do `App.tsx` que altera dados é extraído para um **comando puro** `(estado, entrada, ctx) => resultado` em `src/dominio/comandos/`. O servidor executa o mesmo comando numa transação: carrega o estado das tabelas, aplica o comando e grava apenas as entidades alteradas, com verificação de `versao` por linha. O frontend lê `GET /api/estado` (com polling a 20 s) e envia `POST /api/comandos/:nome`.

**Tech Stack:** Node 22, npm, Express 4, express-session + connect-pg-simple, Drizzle ORM + drizzle-kit, `pg`, zod, PostgreSQL 17, React 19 + Vite 8, `node:test` via `tsx`, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-11-postgresql-design.md`

## Global Constraints

- Entidades centrais totalmente relacionais. Colunas JSON permitidas só: `eventos_clinicos.payload`, `avaliacoes_uhd.dados`, `monitorizacoes_visita.dados` (todas `jsonb not null` com `CHECK jsonb_typeof(...) = 'object'`) e `sessoes.sess` (gerida pela biblioteca).
- Chaves primárias `text` com `default gen_random_uuid()::text`; os seeds mantêm os IDs atuais.
- Tabelas e colunas em `snake_case` português; a API devolve o `camelCase` de `src/types/uhd.ts`.
- Tabelas editáveis têm `versao integer not null default 1`, `criado_em`, `atualizado_em` (`timestamptz default now()`), `criado_por`, `atualizado_por` (FK `utilizadores.id`, nulos permitidos para o seed).
- Datas de formulário `YYYY-MM-DD` → `date`; horas `HH:MM` → `time`; instantes → `timestamptz`.
- Gestor de pacotes: `npm` (remover `bun.lock`). Node 22.
- Variáveis de ambiente: `DATABASE_URL`, `TEST_DATABASE_URL`, `PORT` (3000), `SESSION_SECRET`, `AUTH_MODO` (`piloto`), `MODO_DEMO`, `SEED_DEMO`, `COOKIE_SECURE`.
- Polling do frontend: 20 s e ao voltar ao separador (`visibilitychange`).
- "Repor dados do piloto", "Ingerir HL7" e "Simular regresso SU" só com `MODO_DEMO=true`; repor só para `informatica_it`.
- Limites já em vigor: observações de monitorização ≤ 1500 (`MAX_OBSERVACOES_MONITORIZACAO`), justificações de avaliação ≤ 1500 (`MAX_JUSTIFICACAO_CHARS`), observações de avaliação ≤ 2000 (`MAX_OBSERVACOES_AVALIACAO_CHARS`).
- Os 25 testes em `src/engine/uhdEngine.test.ts` continuam a passar sem alterações às asserções.
- Trabalhar no ramo `feat/postgresql`; nunca fazer push sem o utilizador pedir.

## Review Focus

1. **Dois utilizadores a gravar o mesmo registo ao mesmo tempo:** comandos de intenção são repetidos automaticamente sobre o estado novo (até 3 vezes); comandos que enviam um registo editado com `versao` antiga recebem `409` e o ecrã avisa e recarrega. Testes nas Tasks 11 e 14.
2. **Comando repetido após falha de rede no Modo Terreno** (o cliente reenvia o mesmo pedido): não pode duplicar check-ins, sinais vitais ou monitorizações. Idempotência por `idComando` (tabela `comandos_processados`). Testes nas Tasks 14 e 16.
3. **Pedido feito diretamente à API sem passar pelo ecrã** (avaliação com admissão "sim" e campos em falta, observações com 1501 caracteres, perfil Informática a registar sinais vitais): deve dar `400`/`403`, nunca `500` nem gravação. Testes nas Tasks 13a, 13b e 14.
4. **Reinício do contentor com a base já preenchida:** migrações idempotentes e seed só com base vazia; nada duplicado. Teste na Task 11 e verificação na Task 17.
5. **Sessão expirada a meio de um formulário:** a API responde `401`, o ecrã mostra o desbloqueio sem perder o rascunho e o comando pode ser repetido depois. Teste de API na Task 12, verificação manual na Task 15.

---

## Estrutura de ficheiros

```
shared/
  estado.ts                 EstadoDominio, ContextoComando, ResultadoComando, DefinicaoComando
src/dominio/
  estadoInicial.ts          construirEstadoSeed() (movido do App.tsx)
  comandos/index.ts         registo de todos os comandos
  comandos/triagem.ts       comandos de candidatos/avaliação/HL7/regresso SU
  comandos/terreno.ts       check-in, sinais, administração, colheita, atraso, check-out, monitorização, pedidos, sync
  comandos/rotas.ts         equipas, rotas, mala, amostras, equipamentos, lone worker
  comandos/gestao.ts        política, configuração IT, prescrição, conflitos, repor
  comandos/*.test.ts
src/api/
  cliente.ts                obterEstado, executarComando, sessão, fila offline
server/
  index.ts                  arranque (migrar → seed opcional → listen)
  app.ts                    criarApp(deps): express.Express
  config.ts                 lerConfig(env)
  db/cliente.ts             criarPool, criarDb
  db/esquema/*.ts           tabelas Drizzle por domínio
  db/migrations/            SQL gerado pelo drizzle-kit (+ SQL manual de CHECK e catálogos)
  db/migrar.ts              migrar(pool)
  estado/mapeadores/*.ts    carregarX / gravarX por agregado
  estado/repositorio.ts     carregarEstado, persistirDiferencas, ConflitoVersaoError
  estado/seed.ts            seedDemoSeVazia(db, agora)
  auth/autenticador.ts      interface Autenticador + AutenticadorPiloto
  auth/sessao.ts            middleware de sessão, exigirSessao
  http/estado.ts            GET /api/estado
  http/comandos.ts          POST /api/comandos/:nome
  http/sessao.ts            POST/GET/DELETE /api/sessao
  http/auditoria.ts         registarAcesso
  test/bdTeste.ts           criarBaseTeste()
Dockerfile, docker-compose.yml, drizzle.config.ts, README.md
```

## Interfaces centrais (definidas na Task 1, usadas por todas)

```ts
// shared/estado.ts
export type EstadoDominio = PersistedState;            // mesma forma do App.tsx atual
export interface ContextoComando { agora: Date; perfil: PerfilUtilizador; modoDemo: boolean; }
export interface ResultadoComando<D = unknown> { estado: EstadoDominio; mensagem?: string; dados?: D; }
export interface DefinicaoComando<I, D = unknown> {
  nome: string;
  entrada: z.ZodType<I>;
  tipo: 'intencao' | 'edicao_registo';                 // edicao_registo exige versao na entrada
  permitido(perfil: PerfilUtilizador, ctx: ContextoComando): boolean;
  executar(estado: EstadoDominio, entrada: I, ctx: ContextoComando): ResultadoComando<D>;
}
export class ErroComando extends Error { constructor(public codigo: 'invalido' | 'proibido' | 'nao_encontrado' | 'conflito', msg: string) }
```

As entidades editáveis em `src/types/uhd.ts` ganham `versao?: number` (CandidatoSU, EpisodioUHD, EquipaTurno, AmostraBiologica, EquipamentoHospitalar, RegistoRecusa, ConflitoSync, RegistoMonitorizacaoVisita, PedidoVisitaNaoProgramada, RegistoAvaliacaoUHD, PoliticaElegibilidade, ConfiguracaoIntegracaoIT).

---

### Task 1: Fundações (npm, ramo, base de dados de desenvolvimento e de teste)

**Files:**
- Create: `shared/estado.ts`, `src/dominio/estadoInicial.ts`, `server/config.ts`, `server/db/cliente.ts`, `server/db/migrar.ts`, `server/test/bdTeste.ts`, `server/db/migrar.test.ts`, `drizzle.config.ts`, `docker-compose.yml` (só serviço `db` por agora)
- Modify: `package.json`, `src/App.tsx:123-200` (mover `PersistedState` e `buildCleanSeedState`), `src/types/uhd.ts` (`versao?`), `.env.example`, `vite.config.ts`, `metadata.json`
- Delete: `bun.lock`

**Interfaces:**
- Produces: `construirEstadoSeed(): EstadoDominio`; `lerConfig(env: NodeJS.ProcessEnv): Config`; `criarPool(url: string): pg.Pool`; `criarDb(pool): NodePgDatabase<typeof esquema>`; `migrar(pool: pg.Pool): Promise<void>`; `criarBaseTeste(): Promise<{ pool: pg.Pool; db: Db; terminar(): Promise<void> }>` (cria `uhd_teste_<aleatório>` a partir de `TEST_DATABASE_URL`, migra, apaga no fim).

- [ ] **Step 1:** `git checkout -b feat/postgresql`; `git add docs/` e commit "docs: desenho e plano PostgreSQL".
- [ ] **Step 2:** Atualizar `package.json`: `name` → `uhd-amadora-sintra`; remover `@google/genai`; adicionar `pg`, `drizzle-orm`, `zod`, `express-session`, `connect-pg-simple`; dev: `drizzle-kit`, `@types/pg`, `@types/express-session`, `@types/connect-pg-simple`. Scripts: `dev:server` (`tsx watch server/index.ts`), `dev` (Vite), `test` (`node --import tsx --test "src/**/*.test.ts" "server/**/*.test.ts"`), `db:gerar` (`drizzle-kit generate`), `build` (`vite build && esbuild server/index.ts --bundle --platform=node --format=esm --packages=external --outfile=dist-server/index.js`). Apagar `bun.lock`, correr `npm install`.
- [ ] **Step 3:** Remover `GEMINI_API_KEY`/`APP_URL` do `.env.example` e de `metadata.json`; acrescentar as variáveis das Global Constraints com valores de desenvolvimento (`DATABASE_URL=postgres://uhd:uhd@localhost:5433/uhd`, `TEST_DATABASE_URL=postgres://uhd:uhd@localhost:5433/postgres`). No `vite.config.ts`, retirar os comentários do AI Studio e adicionar `server.proxy['/api'] = 'http://localhost:3001'` (o servidor de desenvolvimento usa `PORT=3001`).
- [ ] **Step 4:** `docker-compose.yml` com serviço `db`: `postgres:17`, `POSTGRES_USER/PASSWORD/DB=uhd`, porta `5433:5432`, volume `uhd-pgdata`, healthcheck `pg_isready`. `docker compose up -d db`.
- [ ] **Step 5:** Mover `PersistedState` para `shared/estado.ts` (como `EstadoDominio`) e `buildCleanSeedState` para `src/dominio/estadoInicial.ts` (como `construirEstadoSeed`); o `App.tsx` importa de lá. Acrescentar `versao?: number` aos tipos listados acima.
- [ ] **Step 6: Escrever o teste** `server/db/migrar.test.ts`: `test('migrar aplica-se a uma base vazia e é idempotente')` — `criarBaseTeste()`, correr `migrar` uma segunda vez sem erro, `select 1` devolve 1.
- [ ] **Step 7:** Implementar `config.ts`, `cliente.ts`, `migrar.ts` (`drizzle-orm/node-postgres/migrator`, pasta `server/db/migrations`), `bdTeste.ts`. Ainda sem tabelas: `drizzle.config.ts` aponta para `server/db/esquema/index.ts` (vazio).
- [ ] **Step 8:** `npm test` → os 25 testes dos motores e o novo passam. `npx tsc --noEmit` sem erros.
- [ ] **Step 9:** Commit "chore: npm, Drizzle, base de teste e estado partilhado".

### Padrão das Tasks 2–10 (esquema + mapeador por agregado)

Cada uma destas tarefas cria as tabelas de um agregado em `server/db/esquema/<agregado>.ts`, gera a migração (`npm run db:gerar`; os `CHECK` que o Drizzle não exprima vão num SQL manual na mesma pasta de migrações), e um mapeador `server/estado/mapeadores/<agregado>.ts` com:

```ts
carregarX(tx: Tx, agora: Date): Promise<X[]>
gravarX(tx: Tx, antes: X | undefined, depois: X | undefined, ctx: ContextoGravacao): Promise<void>
// ContextoGravacao = { utilizadorId: string | null; agora: Date }
```

Regras de `gravarX`: `antes` indefinido → `INSERT`; `depois` indefinido → `DELETE`; ambos → `UPDATE … SET versao = versao + 1 WHERE id = $id AND versao = $antes.versao`; 0 linhas afetadas → `throw new ConflitoVersaoError(tabela, id)` (definido em `server/estado/erros.ts` na Task 2). Listas filhas: apagar e reinserir. Históricos (prescrições, sinais vitais, notas): só acrescentar. O objeto devolvido por `carregarX` inclui `versao`.

Teste obrigatório em cada uma (`server/estado/mapeadores/<agregado>.test.ts`), com `agora = new Date('2026-12-11T09:00:00Z')`:

```ts
test('<agregado>: seed grava e carrega sem perdas', async () => {
  // gravar cada item do seed com antes = undefined; carregar
  assert.deepEqual(semVersao(carregados), seed);   // semVersao retira o campo versao
});
test('<agregado>: update com versao antiga lança ConflitoVersaoError', ...);
```

`semVersao` e o seed de cada agregado vêm de `construirEstadoSeed()`.

### Task 2: Utilizadores, catálogos e configuração IT

**Files:** Create `server/db/esquema/{index,comum,acesso,catalogos,configuracao}.ts`, `server/estado/erros.ts`, `server/estado/mapeadores/{utilizadores,configuracaoIt}.ts` + testes.

**Interfaces:**
- Produces: tabelas `utilizadores`, `utilizador_grupos_ad`, `sessoes` (colunas exatas do connect-pg-simple: `sid varchar pk`, `sess json not null`, `expire timestamp(6) not null`, índice em `expire` — exceção técnica ao JSON, gerida pela biblioteca), `auditoria_acessos` (`id`, `utilizador_id`, `acao`, `entidade`, `entidade_id`, `ip`, `em`), `comandos_processados` (`id_comando pk`, `nome`, `utilizador_id`, `processado_em`), catálogos `motivos_incumprimento` (`codigo pk`, `descricao`, `ordem`), `tipos_procedimento` (`codigo pk`, `descricao`), `configuracao_it` (uma coluna por campo de `ConfiguracaoIntegracaoIT`, `id integer pk check (id = 1)`). Enums `role_utilizador`, `competencia_clinica`.
- `gravarUtilizadores(tx, perfis: PerfilUtilizador[])`, `carregarPerfilPorIdentificador(tx, id: string): Promise<PerfilUtilizador | null>` (procura por upn, samAccountName, nome curto ou nº mecanográfico, como `autenticarUtilizadorAD`), `carregarConfiguracaoIT(tx)`, `gravarConfiguracaoIT(tx, antes, depois, ctx)`.

- [ ] **Step 1:** Testes: seed `PERFIS_PILOTO` grava/carrega (`podeEditarPolitica`/`podeAcederBackoffice` recalculados por `resolverRBACPorGruposAD` são iguais aos do seed); `carregarPerfilPorIdentificador(tx, PERFIS_PILOTO[0].numeroMecanografico)` devolve esse perfil; `CONFIG_INTEGRACAO_IT_BASE` grava/carrega; `insert` direto com `raio_geofence_metros` fora dos `LIMITES` de `validarConfiguracaoIT` falha com código `23514`; segunda linha em `configuracao_it` falha.
- [ ] **Step 2:** Correr → falham.
- [ ] **Step 3:** Esquema, migração (inclui `INSERT` dos 11 motivos de `ORDEM_MOTIVOS_INCUMPRIMENTO_HFF`/`LABELS_MOTIVO_INCUMPRIMENTO_HFF` e dos procedimentos de `LABELS_PROCEDIMENTO`), mapeadores.
- [ ] **Step 4:** `npm test` passa. **Step 5:** Commit "feat(db): utilizadores, catálogos e configuração IT".

### Task 3: Equipas

**Files:** `server/db/esquema/equipas.ts`, `server/estado/mapeadores/equipas.ts` + teste.

- Tabelas `equipas` (nome, viatura, turno enum `Manha|Tarde`, `hora_saida time`, `hora_fim_turno time`, ativa, telefone, `ultima_lat`, `ultima_lon`), `equipa_membros` (`equipa_id`, `ordem`, `nome`, `utilizador_id` nulo), `equipa_competencias`.
- Produces: `carregarEquipas`, `gravarEquipa`.
- [ ] Testes do padrão com `SEED_EQUIPAS` (ordem dos profissionais preservada) → falham → implementar → passam → commit "feat(db): equipas".

### Task 4: Doentes, moradas, sinais vitais, candidatos SU e HL7

**Files:** `server/db/esquema/{doentes,candidatos}.ts`, `server/estado/mapeadores/{doentes,candidatos}.ts` + testes.

- Tabelas `doentes` (`processo unique`, nome, `data_nascimento date`, sexo, `morada_fiscal_hl7`), `moradas_internamento`, `sinais_vitais` (histórico; `CHECK` plausíveis: `pas 40–300`, `pad 20–200`, `fc 20–250`, `spo2 50–100`, `temp 30–45`), `candidatos_su` (+ colunas da validação humana), `candidato_procedimentos`, `candidato_validacoes_personalizadas`, `mensagens_hl7`.
- Produces: `garantirDoente(tx, dados: { processo; nome; idade; sexo; moradaFiscalHL7 }, agora): Promise<string>` (upsert por `processo`; `data_nascimento = 1 de janeiro de (ano(agora) − idade)`), `idadeEm(dataNascimento: string, agora: Date): number`, `carregarCandidatos`, `gravarCandidato`. Sinais vitais atuais = último `registado_em`; só se insere nova linha quando `registadoEm` muda.
- [ ] Testes do padrão com `SEED_CANDIDATOS_SU`; mais: dois candidatos com o mesmo `processo` partilham um único `doentes`; sinais vitais com `spo2 = 120` → `23514`. → implementar → commit "feat(db): doentes e candidatos SU".

### Task 5: Episódios e visitas

**Files:** `server/db/esquema/episodios.ts`, `server/estado/mapeadores/episodios.ts` + teste.

- Tabelas `episodios_uhd` (`data_admissao`, `data_alta_prevista`, estado enum, `risco_prioridade check 1–4`, …), `fichas_sobrevivencia` (1:1), `episodio_procedimentos`, `prescricoes` (`unique(episodio_id, versao)`), `notas_evolucao` (`ordem`), `visitas` (`unique(episodio_id, data)`, ordem na rota, tempo previsto, check-in/modo, check-out, atraso acumulado, lone worker).
- Derivados em `carregarEpisodios(tx, agora)`: `diaInternamento = dias(data_admissao → agora) + 1`; `previsaoAltaDias = dias(agora → data_alta_prevista)`; `altaHoje = previsaoAltaDias === 0`; campos de rota/check-in vêm da visita de `agora`. Na gravação, o inverso. (Verificar no seed que `altaHoje` é coerente com `previsaoAltaDias`; se não for, guardar `alta_hoje` numa coluna e registar a decisão no commit.)
- [ ] Testes do padrão com `SEED_EPISODIOS_UHD`; mais: alterar a prescrição grava nova linha em `prescricoes` e mantém a anterior; acrescentar nota insere 1 linha. → commit "feat(db): episódios, prescrições e visitas".

### Task 6: Logística (amostras, equipamentos, mala, indicadores)

- Tabelas `amostras_biologicas`, `equipamentos` (`codigo_patrimonio unique`), `mala_verificacoes` (`unique(data, item_chave)`), `indicadores_diarios` (`data pk`, `km_poupados numeric(8,1)`).
- Produces: `carregarAmostras/gravarAmostra`, `carregarEquipamentos/gravarEquipamento`, `carregarMala(tx, agora): Record<string, boolean>`, `gravarMala(tx, antes, depois, ctx)`, `carregarKmPoupados(tx, agora): number`, `gravarKmPoupados`.
- [ ] Testes do padrão com `SEED_AMOSTRAS`, `SEED_EQUIPAMENTOS`; `kmPoupadosHoje = 14.6` grava/carrega; mala de outro dia não aparece em `agora`. → commit "feat(db): logística".

### Task 7: Avaliações UHD e recusas

- Tabela `avaliacoes_uhd` com colunas próprias: `candidato_id` (texto, sem FK: os seeds usam ids que não são candidatos), `episodio_id` (FK nula), `processo`, `nome_doente`, `diagnostico` (registo histórico da decisão), `tipo_avaliacao`, `admissao_uhd`, `data_transferencia_prevista date`, avaliador médico e enfermeiro (nome, nº mecanográfico, `utilizador_id` nulo), `registado_por_nome`, `registado_por_mecanografico`, `registado_em_rotulo`, `ordem_insercao` identity, colunas de auditoria e `versao`; e `dados jsonb not null` com todos os restantes campos de `RegistoAvaliacaoUHD` (incluindo `motivosIncumprimento` e `outrosMotivosTexto`).
- `server/estado/mapeadores/esquemaFormularios.ts`: `esquemaDadosAvaliacao` (zod) para o conteúdo de `dados`; `gravarAvaliacao` valida com ele antes de escrever e `carregarAvaliacoes` valida ao ler (dados corrompidos → erro explícito).
- `registos_recusa` e `recusa_motivos` mantêm-se relacionais (já implementados).
- Vista `v_avaliacoes_uhd`: uma linha por avaliação, colunas próprias + uma coluna por campo de `dados` (texto/data/booleano com o tipo certo; motivos como texto separado por `; `).
- Remover a versão anterior desta tarefa (uma coluna por campo, `avaliacao_motivos_incumprimento`, `CHECK` do HFF) através de uma nova migração; a validação HFF passa para a API (Task 13a/14).
- [ ] Testes: round-trip de `SEED_AVALIACOES_UHD_INICIAIS` e `SEED_RECUSAS` (normalizadas) exatos e por ordem; `ConflitoVersaoError`; `dados` com campo de tipo errado → `gravarAvaliacao` lança erro de validação e nada é gravado; `insert` direto com `dados = '[]'` → `23514`; `v_avaliacoes_uhd` devolve as 2 avaliações do seed com `cuidador_nome` e `motivos_incumprimento` iguais aos do seed; motivo de recusa inexistente → `23503`. → commit "refactor(db): avaliações UHD com conteúdo em JSONB e vista de exportação".

### Task 8: Monitorizações de visita e pedidos não programados

- Tabela `monitorizacoes_visita` com colunas próprias: `episodio_id` (FK), `contexto_origem`, `autor_nome`, `autor_numero_mecanografico`, `registado_em`, `criado_offline`, `sincronizado`, `inclui_presencial`, `inclui_telefonica`, `nivel_prevencao` (enum P1–P4, nulo), `ordem_insercao` identity, auditoria, `versao`; e `dados jsonb not null` com `presencial`, `telefonica` (incluindo os slots da equipa) e `observacoes`. `nomeDoente` deriva do episódio → doente.
- `esquemaDadosMonitorizacao` (zod) em `esquemaFormularios.ts`, usado ao gravar e ao ler.
- `pedidos_visita_nao_programada` relacional (episódio, monitorização, nível P2/P4, competência, equipa sugerida, tempo estimado, motivo, estado, `ordem_insercao`).
- Vista `v_monitorizacoes`: uma linha por monitorização, colunas próprias + campos de `dados` (chegada/saída, escalão, tipo de equipa, nome e nº de cada slot, origem telefónica, observações).
- [ ] Testes: round-trip de `SEED_MONITORIZACOES_INICIAIS` exato e por ordem; `ConflitoVersaoError`; `dados` inválido → erro de validação sem gravar; `v_monitorizacoes` devolve as linhas do seed com `observacoes` e `nivel_prevencao` corretos; round-trip de um pedido não programado. → commit "feat(db): monitorizações de visita".

### Task 9: Eventos clínicos e conflitos de sincronização

- Tabelas `eventos_clinicos` (tipo enum, `payload jsonb not null default '{}'`), `conflitos_sync` (`evento_id` FK, `prescricao_episodio_id` + `prescricao_versao` FK composta para `prescricoes`, resolução enum).
- `carregarConflitos` reconstrói `eventoLocal` e `prescricaoServidor` a partir das FKs.
- [ ] Testes: evento e conflito gravados com dados construídos a partir de um episódio do seed carregam iguais; conflito com versão de prescrição inexistente → `23503`. → commit "feat(db): eventos clínicos e conflitos".

### Task 10: Política de elegibilidade e auditoria

- Tabelas `politicas_elegibilidade` (`ativa boolean`, índice único parcial `where ativa`), `criterios_elegibilidade`, `criterio_valores_permitidos`, `diagnosticos_elegiveis`, `auditoria_politica`.
- `gravarPolitica(tx, antes, depois, ctx)`: publicar = nova linha com `ativa = true` e a anterior `ativa = false` (histórico completo); `carregarPolitica` devolve a ativa.
- [ ] Testes: `POLITICA_DGS_BASE` grava/carrega; publicar duas versões deixa 2 linhas e 1 ativa; `aplicarAlteracaoPolitica` seguido de gravação devolve o critério alterado. → commit "feat(db): política de elegibilidade".

### Task 11: Repositório de estado e seed de demonstração

**Files:** `server/estado/repositorio.ts`, `server/estado/seed.ts` + testes.

**Interfaces:**
- Produces: `carregarEstado(tx: Tx, agora: Date): Promise<EstadoDominio>`; `persistirDiferencas(tx: Tx, antes: EstadoDominio, depois: EstadoDominio, ctx: ContextoGravacao): Promise<string[]>` (devolve ids alterados; compara por `id` em cada coleção, ignora `versao`, chama `gravarX` só nas entidades diferentes); `comTransacao<T>(db, fn: (tx) => Promise<T>): Promise<T>`; `seedDemoSeVazia(db, agora): Promise<boolean>` (true se carregou; usa `PERFIS_PILOTO`, `CONFIG_INTEGRACAO_IT_BASE`, `construirEstadoSeed()`).
- `estadoVazio(): EstadoDominio` (coleções vazias, política e configuração base).

- [ ] **Step 1: Testes:**
  - `seedDemoSeVazia` → `semVersao(await carregarEstado(tx, agora))` deep-equal a `construirEstadoSeed()` (com recusas normalizadas).
  - Segunda chamada devolve `false` e o número de linhas de `episodios_uhd` não muda.
  - Alterar 1 episódio → `persistirDiferencas` devolve exatamente `[id]`.
  - Duas transações carregam o mesmo estado e alteram o mesmo episódio: a segunda lança `ConflitoVersaoError`.
- [ ] **Step 2–4:** falham → implementar → passam. **Step 5:** commit "feat(db): repositório de estado e seed".

### Task 12: Servidor Express, sessões, autenticação e GET /api/estado

**Files:** `server/{app,index}.ts`, `server/auth/{autenticador,sessao}.ts`, `server/http/{sessao,estado,auditoria}.ts` + `server/http/sessao.test.ts`, `server/http/estado.test.ts`.

**Interfaces:**
- `interface Autenticador { autenticar(identificador: string, palavraPasse: string): Promise<{ ok: true; perfil: PerfilUtilizador } | { ok: false; erro: string }> }`; `AutenticadorPiloto` usa `carregarPerfilPorIdentificador` e a regra de palavra-passe ≥ 4 caracteres de `autenticarUtilizadorAD`. Escolhido por `AUTH_MODO`.
- `criarApp(deps: { db; pool; config; agora?: () => Date }): express.Express`.
- `exigirSessao` → `401 { erro: 'sessao_expirada' }`. Sessão `rolling`, `maxAge` = `timeoutBackofficeITMinutos` para `informatica_it`, senão `timeoutClinicoMinutos` (lidos de `configuracao_it` no login); cookie `httpOnly`, `sameSite: 'strict'`, `secure` = `COOKIE_SECURE`.
- Rotas: `POST /api/sessao {identificador, palavraPasse}` → `200 SessaoAD`/`401`; `GET /api/sessao` → `SessaoAD`/`401`; `DELETE /api/sessao` → `204`; `GET /api/estado` → `EstadoDominio` (registo `leitura_estado` em `auditoria_acessos`).
- `registarAcesso(tx, { utilizadorId, acao, entidade?, entidadeId?, ip })`.

- [ ] **Step 1: Testes** (servidor em `app.listen(0)`, `fetch` com cookie): login com nº mecanográfico do seed → 200 e `perfil.role` correto; palavra-passe `abc` → 401; `GET /api/estado` sem cookie → 401; com cookie → 200 e `episodios.length` igual ao seed; após o pedido existe uma linha em `auditoria_acessos` com `acao = 'leitura_estado'`; `DELETE /api/sessao` e depois `GET /api/estado` → 401.
- [ ] **Step 2–4:** falham → implementar (`index.ts`: `migrar` → `seedDemoSeVazia` se `SEED_DEMO` → `listen(PORT)`; em produção serve `dist/` e faz fallback para `index.html`) → passam. **Step 5:** commit "feat(api): sessões, autenticação piloto e estado".

### Tasks 13a–13d: Extrair os handlers do App.tsx para comandos puros

Para cada handler listado: criar uma `DefinicaoComando` com o mesmo comportamento sobre `EstadoDominio` (o corpo de `setState(prev => …)` passa a `executar`), mover `new Date()`/`Date.now()` para `ctx.agora`, devolver em `mensagem` o texto do toast atual. Geração de IDs: `crypto.randomUUID()`. A validação já existente (ex.: `validarRascunhoAvaliacaoUHD`) corre dentro de `executar` e lança `ErroComando('invalido', …)`. O `App.tsx` ainda não muda nesta fase. Permissões: comandos clínicos → `enfermeiro_uhd`, `medico_uhd`, `direcao_clinica`; `publicarPolitica` → `podeEditarPoliticaElegibilidade`; `guardarConfiguracaoIT` → `podeAcederBackofficeIT`; comandos de demo → `ctx.modoDemo` (e `reporDadosPiloto` só `informatica_it`).

Comandos de terreno incluem na entrada `registadoEm` (ISO) e `basePrescricaoVersao` capturados no clique, para que um reenvio offline preserve a hora real e a deteção de conflitos.

Cada ficheiro tem testes `src/dominio/comandos/<grupo>.test.ts` que, a partir de `construirEstadoSeed()`, verificam o efeito principal de cada comando e uma recusa de permissão por grupo.

- **13a `triagem.ts`:** `atualizarCandidato` (edicao_registo), `confirmarPinCandidato`, `submeterAvaliacaoUHD` (admissão cria episódio; recusa cria `RegistoRecusa`; testes para ambos e para rascunho inválido → `ErroComando('invalido')`), `gerarHL7` (contador = nº de candidatos com `hl7Raw` existentes), `simularRegressoSU`, `cancelarVisitaDoenteSU`.
- **13b `terreno.ts`:** `registarCheckIn`, `registarSinaisVitais`, `registarAdministracao`, `registarColheitaSangue`, `registarAtrasoCascata`, `registarCheckOut`, `registarMonitorizacaoVisita` (P2/P4 cria pedido; teste), `agendarVisitaNaoProgramada`, `resolverPedidoNaoProgramado`, `sincronizarEventosTerreno` (usa `sincronizarEventosOffline`; teste: evento com `basePrescricaoVersao` antiga gera conflito e não altera a prescrição).
- **13c `rotas.ts`:** `toggleEquipaAtiva`, `otimizarRotas` (soma `kmPoupadosHoje`), `reordenarParagem`, `transferirDoenteEquipa`, `resolverLoneWorker`, `toggleItemMala`, `entregarAmostraLab`, `avancarEstadoEquipamento`.
- **13d `gestao.ts`:** `publicarPolitica` (registo em `auditoriaPolitica`), `guardarConfiguracaoIT` (usa `validarConfiguracaoIT`; edicao_registo), `alterarPrescricaoServidor`, `resolverConflito`, `reporDadosPiloto` (devolve `construirEstadoSeed()`).
- `comandos/index.ts`: `export const COMANDOS: Record<string, DefinicaoComando<any>>` com todos.

Cada subtarefa: testes → falham → implementar → `npm test` passa → commit "feat(dominio): comandos de <grupo>".

### Task 14: POST /api/comandos/:nome

**Files:** `server/http/comandos.ts` + `server/http/comandos.test.ts`.

**Interfaces:**
- Pedido: `{ idComando: string (uuid), entrada: unknown }`. Resposta `200 { estado: EstadoDominio, mensagem?, dados? }`.
- Fluxo: sessão → comando existe (`404`) → `entrada` válida por zod (`400 { erro, detalhes }`) → `permitido` (`403`) → `idComando` já em `comandos_processados` (`200` com o estado atual, sem reexecutar) → transação: `carregarEstado` → para `edicao_registo`, `entrada.versao` diferente da atual → `409`; `executar` → `persistirDiferencas` → inserir `comandos_processados` → `registarAcesso` por id alterado → commit. `ConflitoVersaoError` em `intencao` → repetir até 3 vezes, depois `409`. `ErroComando` → código HTTP correspondente; violação de `CHECK`/FK do PostgreSQL → `400`.

- [ ] **Step 1: Testes:**
  - `registarSinaisVitais` como enfermeiro → 200, e `GET /api/estado` mostra os novos sinais.
  - Mesmo pedido repetido com o mesmo `idComando` → 200 e só 1 linha nova em `sinais_vitais`.
  - Perfil `informatica_it` a `registarSinaisVitais` → 403, nada gravado.
  - `submeterAvaliacaoUHD` com admissão "sim" e sem data de transferência → 400.
  - `atualizarCandidato` com `versao` antiga → 409.
  - Dois `registarCheckIn` em paralelo para episódios diferentes → ambos 200.
  - `reporDadosPiloto` com `MODO_DEMO=false` → 403.
- [ ] **Step 2–4:** falham → implementar → passam. **Step 5:** commit "feat(api): endpoint de comandos com idempotência e concorrência".

### Task 15: Frontend — cliente da API, sessão e estado

**Files:** Create `src/api/cliente.ts`; Modify `src/App.tsx`, `src/components/LoginADView.tsx`, `src/components/SessionTimeoutOverlay.tsx`.

**Interfaces:**
- `obterEstado(): Promise<EstadoDominio>`; `executarComando<D>(nome: string, entrada: unknown): Promise<ResultadoComando<D>>` (gera `idComando`); `iniciarSessao(id, pw): Promise<SessaoAD>`; `obterSessao(): Promise<SessaoAD | null>`; `terminarSessao(): Promise<void>`; `class ErroApi { estado: number; codigo: string }`.

- [ ] **Step 1:** Remover leitura/escrita de `STORAGE_KEY` no `App.tsx` (o tema continua em `localStorage`). Ao arrancar: `obterSessao()`; com sessão, `obterEstado()`; ecrã de carregamento enquanto não há estado.
- [ ] **Step 2:** Cada handler da lista das Tasks 13a–13d passa a `executarComando(nome, entrada)` → `setState(resultado.estado)` → `showToast(resultado.mensagem)`. Erros: `409` → toast "Este registo foi alterado por outro utilizador. Os dados foram atualizados." + `obterEstado()`; `400`/`403` → toast com a mensagem; `401` → mostrar `SessionTimeoutOverlay` em modo bloqueado e, depois do desbloqueio, repetir o comando.
- [ ] **Step 3:** Polling `obterEstado()` a cada 20 s e em `visibilitychange`; não substituir o estado enquanto há um comando em curso.
- [ ] **Step 4:** `LoginADView` chama `iniciarSessao`; o desbloqueio por reautenticação AD também; `handleTerminarSessao` chama `terminarSessao`.
- [ ] **Step 5:** Verificação: `docker compose up -d db`, `npm run dev:server` e `npm run dev`; em dois browsers (um normal e um privado), entrar como enfermeiro e como médico; registar sinais vitais num e ver aparecer no outro em ≤ 20 s; editar o mesmo candidato nos dois e confirmar o aviso de conflito no segundo; `npx tsc --noEmit` e `npm test` passam.
- [ ] **Step 6:** Commit "feat(frontend): estado e comandos através da API".

### Task 16: Modo Terreno — fila offline

**Files:** Modify `src/api/cliente.ts`, `src/App.tsx`; Test `src/api/filaOffline.test.ts`.

**Interfaces:**
- `FilaOffline` em `localStorage` (chave `uhd_fila_offline_v1`) com `{ idComando, nome, entrada, criadoEm }[]`; `enfileirar(pedido)`, `reenviarFila(executar): Promise<{ enviados: number; falhados: number }>` (ordem FIFO, para no primeiro erro de rede, remove os confirmados e os que deram 4xx, guardando estes para mostrar ao utilizador).
- `executarComando` em comandos de terreno: erro de rede (`TypeError`) ou `navigator.onLine === false` → `enfileirar` e aplicar o comando localmente sobre o estado atual (mesma `DefinicaoComando`, para o ecrã refletir a ação), marcando `criadoOffline: true`.
- Reenvio ao evento `online`, ao passar para `rede_hospital_hff` e no botão de sincronização manual existente. A limpeza de cache RGPD esvazia a fila.

- [ ] **Step 1: Testes** (`localStorage` simulado em memória): enfileirar 3 e reenviar com sucesso → fila vazia, `enviados = 3`; erro de rede no 2.º → `enviados = 1` e 2 ficam na fila pela mesma ordem; 409 no 1.º → removido da fila e devolvido como falhado; reenviar duas vezes o mesmo pedido usa o mesmo `idComando`.
- [ ] **Step 2–4:** falham → implementar → passam.
- [ ] **Step 5:** Verificação manual: no browser, DevTools → Offline, fazer check-in e sinais vitais no Modo Terreno, voltar Online → aparecem uma só vez na base (`docker compose exec db psql -U uhd -c "select count(*) from sinais_vitais"`).
- [ ] **Step 6:** Commit "feat(terreno): fila offline com reenvio idempotente".

### Task 17: Imagem Docker e instalação

**Files:** Create `Dockerfile`, `.dockerignore`, `README.md`; Modify `docker-compose.yml`, `.env.example`.

- `Dockerfile`: estágio `build` (`node:22-alpine`, `npm ci`, `npm run build`); estágio final `node:22-alpine` com `npm ci --omit=dev`, `dist/`, `dist-server/`, `server/db/migrations/`; utilizador não-root; `CMD ["node", "dist-server/index.js"]`.
- `docker-compose.yml`: serviço `app` (build local, porta `3000:3000`, `depends_on: db: condition: service_healthy`, variáveis das Global Constraints com `SEED_DEMO=true`, `MODO_DEMO=true`, `SESSION_SECRET` obrigatório via `${SESSION_SECRET:?}`).
- `README.md`: requisitos; instalação (`cp .env.example .env`, definir `SESSION_SECRET`, `docker compose up -d --build`); usar um PostgreSQL do hospital (definir `DATABASE_URL`, `docker compose up -d app`); atualização (`git pull && docker compose up -d --build`, migrações automáticas); cópia de segurança (`docker compose exec db pg_dump -U uhd -Fc uhd > uhd_AAAAMMDD.dump`) e restauro (`pg_restore --clean`); desenvolvimento local; utilizadores de demonstração.

- [ ] **Step 1:** Criar ficheiros. **Step 2:** `docker compose down -v && docker compose up -d --build` → `curl -s localhost:3000/api/sessao` dá 401 e `http://localhost:3000` mostra o login. **Step 3:** Entrar e navegar por todos os separadores sem erros na consola. **Step 4:** `docker compose restart app` → a contagem de episódios não muda. **Step 5:** Commit "feat(deploy): imagem Docker, compose e README".

### Task 18: Verificação final

- [ ] `npm test` (todos), `npx tsc --noEmit`, `npm run build` sem erros.
- [ ] Percorrer as 5 linhas da Review Focus e confirmar o teste ou verificação de cada uma.
- [ ] `grep -rn "localStorage" src` → só tema, fila offline e PIN/sessão do terreno.
- [ ] Commit final se houver ajustes.
