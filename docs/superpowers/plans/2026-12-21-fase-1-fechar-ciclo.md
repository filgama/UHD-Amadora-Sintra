# Fase 1 — Fechar o ciclo do doente: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Registar o fim do internamento na UHD (data, tipo de fecho, destino, autor), dar autor às notas, mostrar o histórico de sinais vitais e contar as altas nas Métricas por tipo e destino.

**Architecture:** Dois comandos de domínio novos (`registarAlta`, `anularAlta`) no circuito existente (comando puro → diff → mapeador). O histórico de sinais vitais é um GET próprio, no padrão de `server/http/metricas.ts`. A interface acrescenta uma janela de alta e dois separadores na janela do doente.

**Tech Stack:** Node 22, TypeScript, Express 4, Drizzle, PostgreSQL 17, zod 4, React 19, node:test via tsx.

**Spec:** `docs/superpowers/specs/2026-12-14-fase-1-fechar-ciclo-design.md`

## Global Constraints

- Textos visíveis em pt-PT com acentos. Datas civis sempre em hora de Lisboa.
- Sem integração Mirth/ADT. `origem_alta = 'hospital'` existe no enum mas nada o escreve.
- Quem regista e anula: `permitirClinico` (enfermeiro, médico, direção clínica). O perfil IT é recusado.
- `anularAlta` é a única forma de reabrir um episódio; os comandos de terreno continuam a recusar episódios com alta.
- Altas antigas não são preenchidas à força: ficam sem tipo nem destino.
- Migrações só com `npm run db:gerar`; renomear o ficheiro e a `tag` do journal para um nome legível (como a 0017). Nunca editar migrações já existentes.
- Testes de base de dados usam `localhost:5433`. Nunca `docker compose down -v`; não mexer nas BD `uhd` e `uhd_metricas_verif`.
- Commits terminam com `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Não fazer push.

## Review Focus

1. Alta registada com data anterior a hoje: `data_alta` e as Métricas usam a data indicada, não a de hoje (Task 2, Task 3).
2. Dois profissionais registam a alta do mesmo doente: o segundo recebe «Este episódio já teve alta.» (Task 2).
3. Anular a alta quando o mesmo doente já tem outro internamento ativo: recusado com conflito (Task 2).
4. Alta com nota offline por enviar: a nota recusada fica visível para copiar (Task 1).
5. Duas notas com o mesmo texto de autores diferentes: ficam as duas, cada uma com o seu autor (Task 1).

---

### Task 1: Notas com autor

**Files:**
- Modify: `src/types/uhd.ts:328`, `server/db/esquema/episodios.ts:128-141`, `server/estado/mapeadores/episodios.ts` (carregar e `sincronizarNotas`), `src/dominio/comandos/terreno.ts:398,570`, `src/dominio/comandos/triagem.ts:230,285`, `src/data/seedAmadoraSintra.ts` (6 seeds), `src/api/aplicacaoLocal.ts`, `src/components/ModoTerrenoView.tsx:448+`
- Create: `src/dominio/notas.ts`, migração `0018_notas_autor.sql`
- Test: `src/dominio/notas.test.ts`, `server/estado/mapeadores/episodios.test.ts`, `terreno.test.ts`, `triagem.test.ts`, teste existente de `aplicacaoLocal`

**Interfaces — Produces:**
- `src/types/uhd.ts`: `type PerfilNota = 'medico' | 'enfermeiro' | 'outro'`; `interface NotaEvolucao { texto: string; autorId?: string; autorNome?: string; perfil?: PerfilNota; criadaEm?: string /* ISO */ }`; `EpisodioUHD.notasEvolucao: NotaEvolucao[]`
- `src/dominio/notas.ts`: `criarNota(texto: string, ctx: ContextoComando): NotaEvolucao`; `cabecalhoNota(n: NotaEvolucao): string`
- `DescricaoRecusado.texto?: string`

- [ ] **Step 1: Testes que falham**
  - `criarNota('Estável', ctxTeste('medico_uhd'))` → `{ texto: 'Estável', autorId, autorNome, perfil: 'medico', criadaEm: ctx.agora.toISOString() }`; `enfermeiro_uhd` → `'enfermeiro'`; `direcao_clinica` → `'outro'`.
  - `cabecalhoNota` com autor → `'11/12/2026 09:00 · <nome> (Medicina)'` (enfermeiro → `(Enfermagem)`, outro → sem parêntesis); sem autor → `'Sem autor'`.
  - Mapeador: uma nota nova guarda e relê autor, perfil e hora; uma linha antiga (autor null) relê como `{ texto }` apenas; duas notas de texto igual e autores diferentes ficam duas linhas com o autor certo; retirar uma nota continua a lançar erro.
  - `registarCheckOut` com `notaFinal` e `agendarVisitaNaoProgramada`: o texto novo não começa por `HH:MM ·` e a nota tem `autorNome`.
  - `descreverRecusado` de um `registarCheckOut` com `notaFinal: 'Penso trocado'` → `texto === 'Penso trocado'`; de um `registarMonitorizacaoVisita`, `texto` = `dados.observacoes`; sem texto, o campo não existe.
- [ ] **Step 2: Correr e ver falhar** — `node --import tsx --test src/dominio/notas.test.ts server/estado/mapeadores/episodios.test.ts src/dominio/comandos/terreno.test.ts src/dominio/comandos/triagem.test.ts`
- [ ] **Step 3: Esquema e migração.** Em `notas_evolucao`: `autor_id text null references utilizadores(id) on delete set null`, `autor_nome text null`, `perfil` enum `perfil_nota` (`medico|enfermeiro|outro`) null. Correr `npm run db:gerar`.
- [ ] **Step 4: Mapeador.** Carregar `criadaEm` só quando a linha tem `autor_nome` (as antigas e as do seed ficam `{ texto }`). `sincronizarNotas(tx, antes: NotaEvolucao[], depois: NotaEvolucao[], …)`: a identidade de uma nota é `texto + autorId + criadaEm`; `criado_em` = `nota.criadaEm ?? agora`.
- [ ] **Step 5: Comandos, seeds e recusados.** Todas as escritas usam `criarNota`; os textos perdem a hora inicial (o texto de admissão passa a «Admitido em UHD (…)»). Os seeds passam a `{ texto }`. Em ModoTerrenoView, quando há `texto`, mostrá-lo por baixo do motivo, selecionável, com o rótulo «Texto escrito:».
- [ ] **Step 6: Testes a passar** (os do Step 2 e o de `aplicacaoLocal`), `npx tsc --noEmit`.
- [ ] **Step 7: Commit** — `feat(notas): autor, perfil e hora em cada nota`

### Task 2: Registar e anular a alta

**Files:**
- Create: `shared/alta.ts`, `shared/datas.ts`, `src/dominio/comandos/alta.ts`, `src/dominio/comandos/alta.test.ts`, migração `0019_registo_alta.sql`
- Modify: `server/estado/datas.ts` (passa a reexportar de `shared/datas.ts`), `src/types/uhd.ts`, `server/db/esquema/episodios.ts`, `server/estado/mapeadores/episodios.ts`, `src/dominio/comandos/index.ts`, `src/dominio/comandos/triagem.ts` (retirar `cancelarVisitaDoenteSU`; mensagem de `simularRegressoSU`)
- Test: também `server/estado/mapeadores/episodios.test.ts`, `server/http/comandos.test.ts`, `gestao.test.ts:56-70`, `triagem.test.ts`

**Interfaces — Produces:**
- `shared/alta.ts`:
  - `TIPOS_FECHO = ['alta_clinica','transferencia_hospitalar','transferencia_outra','obito'] as const`, `type TipoFecho`
  - `DESTINOS_ALTA = ['csp','ecci','ecscp','rncci','consulta_externa','erpi','sem_seguimento','outro'] as const`, `type DestinoAlta`
  - `LABELS_TIPO_FECHO`: «Alta clínica», «Transferência para o hospital», «Transferência para outra instituição», «Óbito»
  - `LABELS_DESTINO_ALTA`: «Médico de família (USF/UCSP)», «ECCI», «Equipa de cuidados paliativos (ECSCP)», «Rede de Cuidados Continuados (RNCCI)», «Consulta externa», «Lar (ERPI)», «Sem seguimento», «Outro»
  - `interface RegistoAlta { data: string; tipoFecho: TipoFecho; destino?: DestinoAlta; observacao?: string; origem: 'manual' | 'hospital'; registadaPorId?: string; registadaPor: string; registadaEm: string }`
  - `podeAnularAlta(alta: RegistoAlta | undefined, agora: Date): boolean` — origem manual e `diasEntre(dataLisboa(registadaEm), dataLisboa(agora)) <= 1`
- `EpisodioUHD.alta?: RegistoAlta` (ausente nas altas antigas)
- Comandos: `registarAlta { episodioId, data: 'AAAA-MM-DD', tipoFecho, destino?, observacao? }` e `anularAlta { episodioId }`

- [ ] **Step 1: Testes que falham** (`alta.test.ts`; `ctx.agora` = 2026-12-11)
  - Grava estado `alta_concluida` e `alta` completa (com `origem: 'manual'` e o nome do perfil), com a data indicada `2026-12-10`.
  - `invalido`: data futura; data anterior à admissão (`hoje − (diaInternamento − 1)`); data impossível (`2026-02-30`); alta clínica sem destino; destino com outro tipo de fecho; observação com 301 caracteres (recusada pelo zod).
  - `nao_encontrado` para um episódio inexistente; `conflito` «Este episódio já teve alta.» na segunda alta.
  - Os pedidos `pendente` e `agendada_rota` do episódio passam a `resolvida`, os de outros episódios não mudam, e `visitaNaoProgramadaPendente` fica `false`.
  - `permitido`: enfermeiro, médico e direção sim; IT não.
  - `anularAlta`: no próprio dia e no dia seguinte volta a `ativo`, sem `alta`, sem `alertaSuDetalhe` e sem `reavaliacaoAte`; dois dias depois → `conflito`; alta antiga sem registo → `conflito`; episódio ativo → `conflito`; mesmo doente (`processo`) com outro episódio ativo → `conflito`. Os pedidos fechados não reabrem.
  - `cancelarVisitaDoenteSU` já não existe em `COMANDOS`; `registarAlta` e `anularAlta` existem.
- [ ] **Step 2: Testes do mapeador e HTTP que falham**
  - Gravar e reler `alta`; `episodios_uhd.data_alta` = `alta.data`, mesmo que não seja hoje.
  - Anular limpa `data_alta` e todas as colunas da alta.
  - Uma linha antiga (`alta_concluida` com `tipo_fecho` null) carrega sem `alta` e, ao gravar outra alteração, mantém a `data_alta`.
  - HTTP: `POST /api/comandos/registarAlta` como IT → 403; repetida → 409 com a mensagem.
- [ ] **Step 3: Esquema e migração.** Em `episodios_uhd`: enums `tipo_fecho`, `destino_alta`, `origem_alta`; colunas `tipo_fecho`, `destino_alta`, `origem_alta`, `alta_registada_por_id` (FK utilizadores, on delete set null), `alta_registada_por`, `alta_registada_em` (timestamptz), `observacao_alta`, todas null. `npm run db:gerar`.
- [ ] **Step 4: Implementar** comandos e mapeador. `data_alta` = `alta?.data ?? dataLisboa(agora)` na transição para `alta_concluida`, e null ao sair. Mover `dataLisboa`, `diasEntre` e `somarDias` para `shared/datas.ts`.
- [ ] **Step 5: Retirar `cancelarVisitaDoenteSU`.** Para o projeto compilar até à Task 4, em `src/App.tsx` o handler atual passa a chamar `registarAlta` com a data de hoje e `transferencia_hospitalar`. A mensagem de `simularRegressoSU` diz «a caminho do hospital».
- [ ] **Step 6: Testes a passar** (os ficheiros listados), `npx tsc --noEmit`.
- [ ] **Step 7: Commit** — `feat(alta): registar e anular o fim do internamento`

### Task 3: Leituras — Métricas por fecho e destino, histórico de sinais vitais

**Files:**
- Modify: `server/metricas/indicadores.ts` (`brutoProducao`, `producao`), `shared/metricas.ts` (`NOTA_PRODUCAO`), `server/app.ts:43`, `server/estado/seedHistorico.ts:256` (tipo e destino determinísticos nas altas históricas, pelo menos uma sem tipo)
- Create: `shared/sinaisVitais.ts`, `server/http/sinaisVitais.ts`, `server/http/sinaisVitais.test.ts`
- Test: `server/metricas/indicadores.test.ts`, `server/metricas/excel.test.ts`

**Interfaces:**
- Consumes: `TIPOS_FECHO`, `DESTINOS_ALTA` e rótulos (Task 2)
- Produces:
  - chaves `altas_fecho:<tipo>`, `altas_fecho:sem_tipo`, `altas_destino:<destino>`, `altas_destino:sem_destino`
  - `GET /api/episodios/:id/sinais-vitais` → `{ registos: RegistoSinais[] }`, `interface RegistoSinais { registadoEm: string /* ISO */; pas; pad; fc; spo2; temp: number; lactato?: number; pcr?: number }`

- [ ] **Step 1: Testes das Métricas que falham.** Com altas dos quatro tipos, uma sem tipo e uma clínica sem destino: a soma de `altas_fecho:*` = `altas` no mês, no acumulado e em cada mês da série; a soma de `altas_destino:*` = `altas_fecho:alta_clinica`; uma alta com data no mês anterior conta nesse mês. O Excel «Mês» tem as linhas novas e a nota nova.
- [ ] **Step 2: Testes do endpoint que falham.** Ordem cronológica ascendente; com 205 registos devolve os 200 mais recentes; registos de outro episódio não aparecem; IT → 403; sem sessão → 401; episódio inexistente → 404 `{ erro: 'nao_encontrado' }`; `Cache-Control: no-store`; escreve auditoria `leitura_sinais_vitais` (entidade `episodio`).
- [ ] **Step 3: Implementar.** Rótulos: «Altas – <tipo>», «Altas – Sem tipo de fecho», «Destino – <destino>», «Destino – Sem destino» (nível 1, logo a seguir a «Altas»). `NOTA_PRODUCAO` = «Altas registadas na app pela equipa (a alta oficial é a do SClínico).»
- [ ] **Step 4: Testes a passar** (`server/metricas/*.test.ts`, `server/http/sinaisVitais.test.ts`, `server/estado/repositorio.test.ts`, `server/http/estado.test.ts`), `npx tsc --noEmit`.
- [ ] **Step 5: Commits** — `feat(metricas): altas por tipo de fecho e destino` e `feat(sinais-vitais): histórico do episódio`

### Task 4: Ecrã Internados UHD e documentação

**Files:**
- Create: `src/components/RegistarAltaDialogo.tsx`, `src/components/HistoricoSinaisVitais.tsx`, `src/components/ListaNotas.tsx`, `src/dominio/altaUi.ts`, `src/dominio/altaUi.test.ts`, `src/api/sinaisVitais.ts`
- Modify: `src/components/CamasCapacidadeView.tsx`, `src/App.tsx`, `README.md`

**Interfaces:**
- Consumes: comandos e `podeAnularAlta` (Task 2), endpoint (Task 3), `cabecalhoNota` (Task 1)
- Produces: `altaUi.ts`: `erroFormularioAlta(f, dataAdmissao: string, hoje: string): string | null`; `foraDoNormal(campo: 'pas'|'pad'|'fc'|'spo2'|'temp'|'lactato'|'pcr', valor: number): boolean`; `altasAnulaveis(episodios, agora): EpisodioUHD[]`

- [ ] **Step 1: Testes que falham** de `altaUi`: as mesmas regras do comando; `foraDoNormal` reutiliza os limiares que o projeto já tenha (procurar em `src/engine`) e só define os que faltem; `altasAnulaveis` devolve só as altas manuais de hoje e de ontem, da mais recente para a mais antiga.
- [ ] **Step 2: Janela «Teve alta».** `role="dialog"`, `aria-modal`, foco inicial, Esc fecha, como a janela do doente. Campos: data (hoje por omissão, `min` = admissão, `max` = hoje), tipo de fecho, destino (só na alta clínica), observação (300, com contador). Aviso: «A alta oficial e a nota de alta fazem-se no SClínico.» Botão final «Registar alta», desativado durante o envio. Só fecha quando o servidor aceita; em erro mantém o que foi escrito.
- [ ] **Step 3: Ligar em Internados UHD.**
  - Botão «Teve alta» nas ações da linha.
  - O alerta `alerta_su` passa a «Doente a caminho do hospital», com o botão «Transferido para o hospital», que abre a janela com esse tipo escolhido. O estado da linha «No SU (Cancelar)» passa a «A caminho do hospital».
  - Secção «Altas recentes», só quando `altasAnulaveis` não é vazio: nome, tipo, data, quem registou e «Anular alta» com confirmação.
  - Separadores novos na janela do doente: «Sinais vitais» (tabela, valores fora do normal realçados com cor e texto acessível, estados a carregar / erro com «Tentar de novo» / vazio) e «Notas» (`cabecalhoNota` + texto).
  - `App.tsx`: `onRegistarAlta` e `onAnularAlta` devolvem se o servidor aceitou; retirar `handleCancelarVisitaDoenteSU`. A alta não entra em `COMANDOS_FILAVEIS`.
  - No 409 com `codigo` `conflito`, mostrar a mensagem do servidor em vez de «alterado por outro utilizador» (só `conflito_versao` mantém essa).
- [ ] **Step 4: README.** Atualizar «Lacunas» e «Antes de usar com dados reais»: já há registo de alta na app; a alta oficial continua no SClínico e não há integração automática.
- [ ] **Step 5: Verificar** — `altaUi.test.ts`, `npx tsc --noEmit`, `npm run build`, e a bateria completa em duas partes paralelas (`src/**` e `server/**`).
- [ ] **Step 6: Commit** — `feat(internados): janela de alta, sinais vitais e notas do doente`
