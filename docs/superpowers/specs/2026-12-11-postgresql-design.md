# UHD Amadora-Sintra — Base de dados PostgreSQL e API

Data: 2026-12-11 · Estado: proposta para aprovação

## 1. Intenção

A plataforma UHD é hoje um protótipo que corre só no browser: todo o estado (16 coleções) é guardado num único bloco JSON no `localStorage` (`src/App.tsx:126`). O objetivo é começar a mostrar a plataforma a várias pessoas e instalá-la nos servidores do hospital, com vários utilizadores a trabalhar ao mesmo tempo sobre os mesmos dados.

Para isso precisa de uma base de dados "como deve ser": PostgreSQL, com um modelo relacional completo, uma API no servidor e instalação por Docker.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- PostgreSQL com modelo **híbrido** (opção B): as entidades centrais (doentes, candidatos, episódios, equipas, prescrições, visitas, logística, recusas, eventos, política, configuração) são totalmente relacionais; o conteúdo dos formulários HFF (avaliação e monitorização) fica em `JSONB`, com os campos de pesquisa e indicadores em colunas próprias, validação na API e uma vista SQL por formulário para exportação.
- API Node/Express no mesmo repositório; o browser deixa de ser a fonte de verdade.
- Vários utilizadores em simultâneo sem se sobreporem (controlo de versão por registo).
- Dados **fictícios** nesta fase (os seeds atuais carregados na base), mas modelo e API **preparados para dados reais**: dados do doente normalizados, permissões aplicadas no servidor, registo de acessos.
- Instalação com `docker compose up` (aplicação + PostgreSQL); a ligação à base é configurável por `DATABASE_URL`, para poder usar um PostgreSQL já existente no hospital.
- A experiência no ecrã mantém-se: as vistas atuais continuam a funcionar sem alterações visuais.

**Não-objetivos (ficam para depois)**
- Autenticação real contra o AD (LDAPS/OIDC). O login continua simulado, mas passa para o servidor, atrás de uma interface que permite trocar a implementação.
- Integração real com o Mirth Connect (HL7). A simulação "Ingerir mensagem HL7" passa a criar dados no servidor; um endpoint de ingestão real fica para depois.
- HTTPS (assume-se o proxy reverso do hospital), cifra em repouso, cópias de segurança automáticas (documenta-se o `pg_dump`).
- Reescrever o modo offline para IndexedDB ou dividir o `App.tsx` além do necessário.
- Remover ou redesenhar funcionalidades existentes.

**Anti-objetivos (seria um fracasso mesmo que funcionasse)**
- Guardar entidades centrais ou o estado inteiro como blocos JSON (opção C). Só são `JSONB`: o conteúdo dos formulários HFF (`avaliacoes_uhd.dados`, `monitorizacoes_visita.dados`) e o `payload` dos eventos clínicos (ver §5.6).
- Um utilizador apagar silenciosamente o trabalho de outro ao gravar.
- Permissões verificadas só no ecrã: tudo o que o RBAC proíbe tem de ser recusado pela API.
- Dados identificativos do doente duplicados por várias tabelas.

## 3. Restrições

- PC de desenvolvimento: Windows 11, Node 22, Docker 29 com Compose. **O Bun não está instalado**; passa-se a usar `npm` (o `bun.lock` é substituído por `package-lock.json`).
- Servidores do hospital: Linux com Docker (assumido); a imagem não pode depender de downloads em tempo de execução.
- Os motores em `src/engine/` e os 25 testes existentes têm de continuar a passar.
- Os tipos em `src/types/uhd.ts` continuam a ser o contrato do frontend; a API devolve os dados nesse formato.

## 4. Abordagens consideradas

| | Abordagem | Contrapartidas |
|---|---|---|
| A | Modelo totalmente relacional: cada campo é uma coluna, listas e relações em tabelas, API por entidade/ação. | A base garante qualidade e relações; integra diretamente com BI/Mirth; proteção campo a campo. Custo: cada alteração a um formulário exige uma migração; mais trabalho inicial. |
| **B (escolhida)** | Entidades centrais em colunas, conteúdo dos formulários em `JSONB`, validação na API, vistas SQL por formulário. | Formulários evoluem sem migrações; a garantia de qualidade fica na API e não na base. |
| C | Estado inteiro num único bloco JSON. | Rápido, mas não aguenta escritas concorrentes nem dados reais. Descartada. |

O utilizador começou por escolher a **A**. Depois de implementadas as entidades centrais (Tarefas 1–6), mudou para a **B** nos formulários: os campos dos formulários vão mudar com frequência e a prioridade é poder alterá-los sem migrações, mantendo desempenho, estabilidade e exportação fácil dos dados. As entidades centrais já construídas mantêm-se relacionais (coincidem com a B).

## 5. Desenho

### 5.1 Arquitetura

```
Browser (React, Vite)  ──HTTP /api──►  Servidor Node/Express  ──►  PostgreSQL 17
   estado em memória                     validação (zod)            modelo relacional
   fila offline (Modo Terreno)           RBAC + sessões             migrações Drizzle
```

- Um único processo Node serve a API em `/api/*` e, em produção, os ficheiros compilados do frontend.
- Em desenvolvimento: `docker compose up db` + `npm run dev` (Vite com proxy de `/api` para o servidor, que corre com `tsx watch`).
- **Drizzle ORM** + `drizzle-kit` para o esquema e as migrações, em TypeScript. As migrações SQL geradas ficam versionadas em `server/db/migrations/` e são revistas antes de entrar.
- Código novo em `server/` (API, base de dados, autenticação) e `shared/` (esquemas zod e mapeamentos partilhados com o frontend, se útil).

### 5.2 Convenções do modelo

- Chaves primárias `text` com valor por omissão `gen_random_uuid()::text`. Os seeds mantêm os IDs atuais (`eq-a`, …), pelo que o frontend não muda; os registos novos recebem UUIDs.
- Nomes de tabelas e colunas em `snake_case` português; a API converte para o `camelCase` dos tipos atuais.
- Tabelas que se editam têm `versao integer not null default 1`, `criado_em`, `atualizado_em`, `criado_por`, `atualizado_por` (FK para `utilizadores`).
- **Enums PostgreSQL** para máquinas de estado e listas técnicas que só mudam com o código (estado do episódio, semáforo, tipo de visita, etc.).
- **Tabelas de catálogo** para listas que a direção clínica pode querer alterar sem código: motivos de recusa/incumprimento HFF (11), tipos de procedimento, diagnósticos elegíveis.
- Datas e horas em `timestamptz`; datas de formulário (`YYYY-MM-DD`) em `date`; horas de formulário em `time`.
- Restrições `CHECK` para regras de campo que hoje estão só no ecrã (ex.: observações até 1500 caracteres, sinais vitais dentro de intervalos fisiológicos plausíveis, coordenadas dentro de Portugal continental).

### 5.3 Tabelas

**Pessoas e acesso**
- `utilizadores` — nome, cargo, `upn` (único), `sam_account_name`, `numero_mecanografico` (único), `role` (enum), `ativo`. `podeEditarPolitica` e `podeAcederBackoffice` não se guardam: são derivados pelo RBAC existente.
- `utilizador_grupos_ad` — (`utilizador_id`, `grupo`).
- `sessoes` — sessões do servidor (via `connect-pg-simple`).
- `auditoria_acessos` — quem leu ou alterou que entidade, quando e a partir de que IP. Escrita pela API em todas as operações sobre dados de doentes.

**Doente e entrada pela urgência**
- `doentes` — `processo` (único), nome, `data_nascimento`, sexo, `morada_fiscal_hl7`, contacto. **Normalização nova:** hoje nome, processo e idade estão repetidos em candidatos, episódios, avaliações, monitorizações, amostras, etc. Passam a existir só aqui; a idade é calculada pela API. (Os seeds só têm idade: o seed gera uma data de nascimento coerente.)
- `moradas_internamento` — `doente_id`, texto, código postal, freguesia, concelho (enum), lat, lon, confiança do geocoder, pin confirmado manualmente.
- `mensagens_hl7` — tipo (`ADT^A04`/`A08`/`ORU^R01`), timestamp, `raw`, `candidato_id`.
- `candidatos_su` — `doente_id`, diagnóstico, código, critério de exclusão absoluta, `morada_internamento_id`, janela horária sugerida, competência necessária, duração da visita, estado da triagem, motivo de recusa (FK catálogo) e as colunas da validação humana (cuidador 24h, habitação, consentimento, contacto validado, telefone, observações).
- `candidato_procedimentos` — (`candidato_id`, `procedimento`).
- `candidato_validacoes_personalizadas` — (`candidato_id`, `criterio_id`, `valor`).
- `sinais_vitais` — **histórico** (hoje só se guarda o atual): `doente_id`, `candidato_id`/`episodio_id` opcionais, PAS, PAD, FC, SpO2, temperatura, lactato, PCR, `registado_em`, `registado_por`. "Sinais atuais" = último registo.

**Internamento**
- `episodios_uhd` — `doente_id`, `candidato_origem_id`, diagnóstico, `data_admissao`, `data_alta_prevista`, estado (enum), risco/prioridade (1–4, `CHECK`), morada, competência, duração da visita, equipa atribuída, reavaliação até, detalhe de alerta SU, transporte de admissão, último nível de prevenção. `diaInternamento`, `previsaoAltaDias` e `altaHoje` são calculados pela API.
- `fichas_sobrevivencia` — 1:1 com o episódio (código do prédio, andar/elevador, estacionamento, campainha, animais, cuidadores, ponto de referência…).
- `episodio_procedimentos` — (`episodio_id`, `procedimento`).
- `prescricoes` — histórico versionado: (`episodio_id`, `versao`) único, descrição, janela, autor, data. A prescrição ativa é a de versão mais alta.
- `notas_evolucao` — `episodio_id`, texto, autor, data.
- `visitas` — **normalização nova** do estado diário que hoje está no episódio: `episodio_id`, `equipa_id`, `data`, ordem na rota, tempo previsto, check-in (hora e modo), check-out, atraso acumulado, lone worker em atraso. `visitaConcluidaHoje` = existe check-out na visita de hoje.

**Equipas e logística**
- `equipas` — nome, viatura, turno, hora de saída e de fim, ativa, telefone, última coordenada.
- `equipa_membros` — `equipa_id`, nome apresentado, `utilizador_id` opcional.
- `equipa_competencias` — (`equipa_id`, `competencia`).
- `amostras_biologicas` — `episodio_id`, `equipa_id`, tipo de análise, refrigerada, colhida em, limite de estabilidade, estado, entregue em.
- `equipamentos` — código de património (único), nome, `episodio_id`/`equipa_id` opcionais, estado.
- `mala_verificacoes` — (`data`, `equipa_id`, `item_chave`) único, verificado por, verificado em. Os itens da mala continuam a ser calculados pelo motor.
- `indicadores_diarios` — (`data`) com km poupados e outros acumulados do dia.

**Terreno e sincronização**
- `eventos_clinicos` — episódio, equipa, tipo (enum), timestamp, criado offline, sincronizado, versão da prescrição de base, resumo e `payload jsonb`. **Única exceção ao modelo relacional:** é um registo de eventos heterogéneo e imutável; os dados clínicos que interessam (sinais vitais, colheitas, check-in/out, monitorizações) são também gravados nas suas tabelas próprias.
- `conflitos_sync` — `evento_id`, `prescricao_servidor_id`, detetado em, resolvido, resolução (enum).

**Formulários HFF**
- `avaliacoes_uhd` — colunas próprias para o que se pesquisa e conta: `candidato_id`, `episodio_id`, `processo`/`nome_doente`/`diagnostico` (registo histórico da decisão), tipo de avaliação, admissão (sim/não), data de transferência prevista, avaliador médico e enfermeiro (nome e nº mecanográfico), registado por/em, `versao`. Todo o restante conteúdo do formulário (`RascunhoAvaliacaoUHD`: consentimento, contacto, cuidador, habitabilidade, morada decomposta, exequibilidade e justificações, estabilidade clínica, transporte, motivos de incumprimento, observações) fica em `dados jsonb not null` (`CHECK jsonb_typeof(dados) = 'object'`). As regras do HFF são validadas na API com `validarRascunhoAvaliacaoUHD` e o formato de `dados` com um esquema zod.
- `registos_recusa` + `recusa_motivos` — recusa, candidato/avaliação de origem, freguesia, texto de "outros", data (relacionais: alimentam os indicadores de recusa).
- `monitorizacoes_visita` — colunas próprias: episódio, contexto de origem, autor (nome e nº mecanográfico), registado em, criado offline, sincronizado, inclui presencial, inclui telefónica, nível de prevenção (P1–P4), `versao`. O restante (horas, deslocação, tipo de equipa, membros da equipa por slot, origem telefónica, observações) fica em `dados jsonb not null`. Validação na API com `validarRascunhoMonitorizacao` e esquema zod.
- `pedidos_visita_nao_programada` — episódio, monitorização de origem, nível (P2/P4), competência, equipa sugerida, tempo estimado, motivo, estado.
- **Vistas para exportação:** `v_avaliacoes_uhd` e `v_monitorizacoes` mostram cada formulário como tabela normal, uma coluna por campo (extraída do `JSONB`), para Excel/Power BI. Um campo novo no formulário só exige acrescentar uma linha à vista (migração SQL simples), nunca alterar tabelas.

**Política e configuração**
- `politicas_elegibilidade` — `policy_id`, nome, norma de referência, versão, ativa, autor, data. Cada publicação cria uma nova versão (histórico completo).
- `criterios_elegibilidade` — `politica_id`, categoria, label, descrição, parâmetro, operador, mínimo, máximo, unidade, severidade, ativo, origem.
- `criterio_valores_permitidos` — (`criterio_id`, `valor`).
- `diagnosticos_elegiveis` — (`politica_id`, `codigo`, `nome`).
- `auditoria_politica` — versão, autor, cargo, data, resumo.
- `configuracao_it` — uma única linha (`CHECK (id = 1)`) com uma coluna por parâmetro de `ConfiguracaoIntegracaoIT`, com `CHECK` para os limites já validados por `validarConfiguracaoIT`.

### 5.4 API

- `GET /api/estado` devolve o estado no formato `PersistedState` atual, montado a partir das tabelas. Assim as vistas não mudam.
- **Um endpoint por ação**, alinhado com os cerca de 30 handlers que hoje alteram o estado no `App.tsx` (`handleSubmeterAvaliacaoUHD`, `handleRegistarCheckIn`, `handlePublicarPolitica`, …). Ex.: `POST /api/avaliacoes`, `POST /api/episodios/:id/check-in`, `PUT /api/politica`. Cada endpoint:
  1. valida o corpo com zod;
  2. verifica a permissão (RBAC) com as funções existentes em `policyPermissions.ts`;
  3. corre os motores existentes no servidor quando a decisão é clínica (regras DGS, conflitos de prescrição, pedidos P2/P4);
  4. grava numa transação, com registo em `auditoria_acessos`;
  5. devolve o(s) registo(s) atualizado(s).
- **Concorrência:** as atualizações enviam a `versao` que o cliente leu; o `UPDATE … WHERE versao = $n` falha se outro utilizador gravou entretanto e a API responde `409 Conflict`. O ecrã avisa e recarrega o registo.
- **Atualização entre utilizadores:** o frontend volta a pedir `GET /api/estado` a cada 20 segundos e ao voltar ao separador. (Tempo real com LISTEN/NOTIFY fica para depois.)
- Ações só de demonstração (repor dados do piloto, simular HL7, simular regresso ao SU) ficam atrás de `MODO_DEMO=true`.

### 5.5 Autenticação e permissões

- `POST /api/sessao` valida o utilizador na tabela `utilizadores` com a regra atual do piloto (qualquer palavra-passe ≥ 4 caracteres) e cria uma sessão no servidor (cookie `httpOnly`, `SameSite=Strict`, guardada no PostgreSQL).
- A verificação está atrás de uma interface `Autenticador` com implementação `piloto`, escolhida por `AUTH_MODO`. As implementações `ldap` e `oidc` (variáveis `AD_*` do `.env.example`) ficam para a fase de dados reais.
- O timeout de sessão (30/15 min) passa a ser aplicado também no servidor.
- Os grupos AD continuam a ser mapeados para os perfis pelas funções existentes.

### 5.6 Modo Terreno (offline)

- Mantém-se a lógica atual: no terreno os registos ficam numa fila local (`localStorage`) e são enviados quando há rede.
- O envio passa a ser `POST /api/sync/eventos`, com o lote de eventos. O servidor deteta conflitos de prescrição com a lógica existente (`basePrescricaoVersao` contra a versão atual na base), grava os eventos sem conflito e cria `conflitos_sync` para os restantes. Nunca sobrescreve a prescrição do servidor.
- A limpeza de cache RGPD continua a apagar a fila local.

### 5.7 Instalação

- `Dockerfile` multi-estágio: compila o frontend e o servidor; a imagem final é `node:22-alpine` só com o necessário.
- `docker-compose.yml`: `db` (`postgres:17`, volume persistente, healthcheck) e `app` (depende do `db`; corre as migrações no arranque e, se `SEED_DEMO=true` e a base estiver vazia, carrega os dados fictícios).
- Variáveis: `DATABASE_URL`, `PORT`, `SESSION_SECRET`, `AUTH_MODO`, `MODO_DEMO`, `SEED_DEMO`. Para usar um PostgreSQL do hospital, basta apontar `DATABASE_URL` e arrancar só o serviço `app`.
- `README` com instalação, atualização e cópia de segurança/restauro com `pg_dump`/`pg_restore`.

### 5.8 Limpeza

- Remover `@google/genai` e a variável `GEMINI_API_KEY` (não são usados), renomear o pacote para `uhd-amadora-sintra`, retirar os comentários próprios do AI Studio no `vite.config.ts`.
- Script `npm test` para os testes existentes.

### 5.9 Testes

- Os 25 testes dos motores continuam a correr com `node:test`.
- Testes de integração da API contra um PostgreSQL real (base de teste no mesmo `docker compose`): migrações aplicam-se de raiz; seed carrega; cada endpoint grava e lê; `409` em escrita concorrente; RBAC recusa no servidor; `CHECK` das regras HFF recusa dados inválidos; sincronização offline cria conflitos sem sobrescrever.

## 6. Decisões tomadas pelo utilizador
- PostgreSQL, instalado com Docker; ligação configurável para um PostgreSQL existente.
- Dados fictícios nesta fase, preparado para dados reais.
- Modelo híbrido (opção B): entidades centrais relacionais; formulários HFF em `JSONB` com colunas de pesquisa, validação na API e vistas de exportação (mudança da A para a B depois das Tarefas 1–6).
- Vários utilizadores em simultâneo.

## 7. Decisões minhas (a confirmar na leitura)
- Drizzle ORM; Express 4; zod; `npm` em vez de Bun.
- Nova tabela `doentes` para eliminar a duplicação dos dados do doente; data de nascimento em vez de idade.
- Histórico de sinais vitais e de prescrições, em vez de guardar só o valor atual.
- Nova tabela `visitas` para o estado diário da rota.
- `payload jsonb` nos eventos clínicos como única exceção.
- IDs `text` para preservar os IDs dos seeds.
- `GET /api/estado` no formato atual + endpoints por ação, para não reescrever as vistas.
- Atualização por polling a cada 20 s.
- Ações de demonstração atrás de `MODO_DEMO`; "Repor dados do piloto" apaga os dados de todos os utilizadores, por isso fica reservada ao perfil Informática Hospitalar.
- Rascunhos dos formulários continuam só no ecrã; a base recebe apenas o registo submetido (é a esse que se aplicam os `CHECK`).
- Ficam no browser, como hoje: tema claro/escuro, PIN do Modo Terreno, estado da rede/GPS simulado.
- Cookie de sessão com `Secure` configurável (`COOKIE_SECURE`), ligado quando o proxy do hospital servir HTTPS.

## 8. Deixado ao construtor
- Organização interna de `server/` e nomes exatos dos endpoints.
- Detalhe das restrições `CHECK` de cada formulário, desde que reproduzam as regras já testadas em `uhdAssessment.ts` e `visitMonitoring.ts`.
- Ordem de migração dos handlers do `App.tsx`, desde que a aplicação funcione no fim de cada passo.
