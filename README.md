# UHD Amadora-Sintra

Aplicação do piloto de Unidade de Hospitalização Domiciliária (UHD) da ULS Amadora/Sintra: React no browser, API Express e PostgreSQL.

## Requisitos

- Docker e Docker Compose (v2) no servidor.
- Para desenvolvimento local: Node 22 e npm.

## Instalação

```
cp .env.example .env
# editar .env e definir SESSION_SECRET (mínimo 32 caracteres), por exemplo:
openssl rand -hex 32                                                    # bash
-join ((1..32) | % { '{0:x2}' -f (Get-Random -Max 256) })               # PowerShell
docker compose up -d --build
```

A aplicação fica em `http://<servidor>:3000` (porta alterável com `APP_PORT` no `.env`). As migrações da base de dados correm sozinhas no arranque. Numa base vazia o arranque grava sempre os utilizadores do piloto, a configuração IT base e a política de elegibilidade base; com `SEED_DEMO=true` grava também os dados clínicos de demonstração (equipas, candidatos, episódios…).

Verificar o estado: `docker compose ps` (o serviço `app` fica `healthy`) ou `curl http://localhost:3000/api/saude` (devolve `{"ok":true}`).

### Variáveis de ambiente (serviço `app`)

| Variável | Notas |
| --- | --- |
| `SESSION_SECRET` | Obrigatória, mínimo 32 caracteres aleatórios. |
| `POSTGRES_PASSWORD` | Palavra-passe do PostgreSQL do contentor (por omissão `uhd`). **Alterar antes do primeiro arranque**; evitar `@ : / ? #`. |
| `COOKIE_SECURE` | `false` por omissão (HTTP). Passar a `true` assim que a aplicação for servida por HTTPS; com `true` o browser não envia o cookie de sessão por HTTP. |
| `TRUST_PROXY` | Vazio por omissão. Atrás de um proxy inverso do hospital, defina `1` (um proxy) ou `loopback`; **não use `true`** (confia em todos os intermediários e permite falsificar o IP); sem isto o IP registado na auditoria é o do proxy e `COOKIE_SECURE=true` não funciona. O proxy tem de enviar `X-Forwarded-For` e `X-Forwarded-Proto`. |
| `APP_PORT`, `DB_PORT` | Portas publicadas no servidor (3000 e 5433). |

`AUTH_MODO=piloto`, `MODO_DEMO=true` e `SEED_DEMO=true` estão fixos no `docker-compose.yml` (ver "Antes de usar com dados reais").

A porta da base de dados está publicada apenas em `127.0.0.1` (para `psql`/`pg_dump` no próprio servidor). Em produção pode remover-se o mapeamento `ports` do serviço `db`: a aplicação usa a rede interna do Compose.

## Usar um PostgreSQL do hospital

O ficheiro `docker-compose.externo.yml` (versionado, não é preciso editar o `docker-compose.yml`) corre apenas a aplicação. No `.env` defina `DATABASE_URL` (ex.: `postgres://utilizador:palavra@servidor:5432/uhd`) e `SESSION_SECRET`:

```
docker compose -f docker-compose.externo.yml up -d --build
```

Atualização neste modo: `git pull` e depois o mesmo comando. A base tem de existir e o utilizador precisa de permissão para criar tabelas (as migrações são automáticas). As cópias de segurança passam a ser da responsabilidade de quem gere esse PostgreSQL.

TLS: acrescente `?sslmode=require` ao `DATABASE_URL`. Se o servidor usar a CA interna do hospital, coloque o certificado em `./certs/ca-hospital.pem`, descomente no `docker-compose.externo.yml` as linhas `volumes` e `NODE_EXTRA_CA_CERTS` e volte a arrancar.

## Atualização

```bash
git pull && docker compose up -d --build
```

As migrações pendentes são aplicadas no arranque; os dados mantêm-se no volume `uhd-pgdata`.

## Cópia de segurança e restauro

Comandos de uma linha, válidos em PowerShell e em bash (o ficheiro é criado dentro do contentor e depois copiado, sem redirecionamentos):

```
docker compose exec -T db pg_dump -U uhd -Fc uhd -f /tmp/uhd.dump
docker compose cp db:/tmp/uhd.dump ./uhd_AAAAMMDD.dump
```

Restauro (substitui o conteúdo da base):

```
docker compose stop app
docker compose cp ./uhd_AAAAMMDD.dump db:/tmp/uhd.dump
docker compose exec -T db pg_restore -U uhd -d uhd --clean --if-exists /tmp/uhd.dump
docker compose start app
```

Para cópias automáticas e cifradas, e para ensaiar o restauro: [docs/fase-4/copias-e-vigilancia.md](docs/fase-4/copias-e-vigilancia.md).

O volume da base guarda a palavra-passe com que foi criado: o `POSTGRES_PASSWORD` do `.env` tem de ser sempre o mesmo, senão a aplicação deixa de ligar. Agende a cópia e guarde os ficheiros fora do servidor. (No Git Bash do Windows, prefixe os comandos com `MSYS_NO_PATHCONV=1` para os caminhos `/tmp` não serem convertidos.)

## Exportar dados dos formulários

Os dados das avaliações e das monitorizações estão nas vistas `v_avaliacoes_uhd` e `v_monitorizacoes`. Exportar para CSV:

```
docker compose exec -T db psql -U uhd -d uhd -c "\copy (select * from v_avaliacoes_uhd) to '/tmp/avaliacoes.csv' csv header"
docker compose cp db:/tmp/avaliacoes.csv ./avaliacoes.csv
```

O mesmo para `v_monitorizacoes`.

## Métricas

O separador **Métricas** mostra os indicadores do mês escolhido e o acumulado desde 1 de janeiro, em quatro secções: **Referenciação**, **Produção**, **Visitas e monitorização** e **Indicadores da Norma DGS 020/2018** (a fórmula de cada um está por baixo da tabela). Na secção fechada **Formulários** há uma tabela por pergunta da Avaliação UHD e da Monitorização de visita. Os números são calculados no servidor. O ecrã não se atualiza sozinho: recarrega quando muda o ano ou o mês.

- **Quem vê:** direção clínica, médicos e enfermeiros da UHD. A Informática (IT) não vê (acesso recusado, 403).
- **Datas:** em hora de Lisboa. Os dias de internamento contam o dia da admissão e não o da alta.
- **Taxa de ocupação:** dias de internamento ÷ (camas × dias do período). Taxas e médias são recalculadas em cada período e mostram «—» quando não há base de cálculo.
- **Não admissões:** uma não admissão com vários motivos conta em cada um deles.
- **Data da alta:** `episodios_uhd.data_alta` é preenchida quando o episódio fica em «alta concluída». Nos episódios antigos foi preenchida com a data da última alteração.

**Excel.** O botão «Exportar Excel» gera `UHD – Métricas – <mês> <ano>.xlsx`, com as folhas «Mês», «Ano» (janeiro a dezembro e a coluna «Acumulado (janeiro–<mês>)») e uma folha por formulário. O ficheiro tem só números agregados, nunca nomes nem números de processo. Cada exportação fica registada na auditoria (`exportar_metricas`).

**Demonstração.** Com `SEED_DEMO=true`, a demonstração inclui 12 meses de histórico fictício para as métricas.

**Alta na aplicação.** Em «Internados UHD», «Mais ações» e depois «Teve alta» regista o fim do internamento (data, tipo de fecho, destino na alta clínica, observação e quem registou) e «Transferido para o hospital» faz o mesmo quando o doente segue para o hospital. Uma alta registada por engano pode ser anulada no próprio dia ou no dia seguinte, em «Altas recentes». É um registo de coordenação da equipa: a alta oficial e a nota de alta fazem-se no SClínico.

**Lacunas.** Não há integração automática com o SClínico/SONHO: se a equipa não registar a alta, o doente continua na lista e os números de Produção (altas, demora média, dias de internamento, ocupação, internados no fim do mês) ficam errados. As altas anteriores a este registo não têm tipo de fecho nem destino. O reinternamento só conta regressos à UHD. Ainda não são recolhidas as visitas por profissional. A lista de indicadores ainda não foi acertada com os mapas oficiais (ACOMP_M_HDOM).

## Desenvolvimento local

```bash
cp .env.example .env          # SESSION_SECRET pode ficar vazio em desenvolvimento
docker compose up -d db       # PostgreSQL em localhost:5433
npm ci
npm run dev:server            # API (porta 3001 segundo o .env)
npm run dev                   # frontend Vite em http://localhost:3000
npm test                      # testes (usam TEST_DATABASE_URL)
npx tsc --noEmit              # verificação de tipos
```

Migrações novas: alterar o esquema em `server/db/esquema/` e correr `npm run db:gerar`.

## Utilizadores de demonstração

Com `AUTH_MODO=piloto` o utilizador é identificado por nº mecanográfico, nome de utilizador ou email, e **aceita qualquer palavra-passe com 4 ou mais caracteres**.

| Perfil | Nome | Nº mecanográfico | Utilizador |
| --- | --- | --- | --- |
| Enfermagem | Enf.ª Sofia Antunes | `41820` | `sofia.antunes` |
| Medicina | Dr. Tiago Mendes | `30914` | `tiago.mendes` |
| Direção clínica | Dra. Helena Vasconcelos | `21405` | `helena.vasconcelos` |
| Informática (backoffice) | Eng. Rui Cardoso | `50211` | `rui.cardoso` |

As ações "Repor dados do piloto", "Ingerir HL7" e "Simular ADT^A04 (Doente UHD no SU)" só existem com `MODO_DEMO=true` (repor só para Informática).

## Antes de usar com dados reais

O ponto da situação, com quem assina cada linha, está em [docs/fase-4](docs/fase-4/README.md). O primeiro arranque marca a base como de treino ou real; depois não arranca no outro modo.

O modo piloto **não valida palavras-passe**. Antes de introduzir dados de doentes:

- [ ] Autenticação real por Active Directory implementada e `AUTH_MODO` alterado (pendente; o piloto não serve para dados reais).
- [ ] `MODO_DEMO=false` e `SEED_DEMO=false` no `docker-compose.yml`. Com `SEED_DEMO=false` a aplicação arranca sem dados clínicos, mas com a configuração IT base, a política de elegibilidade base ativa e os utilizadores do piloto (tabela acima), para ser possível entrar e configurar. Esses utilizadores de piloto **têm de ser substituídos** quando a autenticação real por AD for implementada.
- [ ] `SESSION_SECRET` e `POSTGRES_PASSWORD` fortes e únicos; `.env` fora do controlo de versões e com acesso restrito.
- [ ] HTTPS no proxy inverso, com `COOKIE_SECURE=true` e `TRUST_PROXY` definido.
- [ ] Porta da base de dados não exposta (remover o mapeamento `ports` do `db`).
- [ ] Cópias de segurança agendadas e restauro testado.
- [ ] Acertar com a equipa o registo da alta na aplicação (a alta oficial continua no SClínico e não há integração automática); sem ele os números de Produção nas Métricas não são fiáveis.

## Terreno sem rede

- A aplicação abre sem rede depois de ter sido aberta uma vez com rede. No telemóvel, instala-se em «Adicionar ao ecrã principal» e abre logo no Modo Terreno.
- Só os ficheiros da aplicação ficam guardados para isso (`src/sw.js`). As respostas do servidor nunca ficam, por isso a lista de doentes não aparece se a aplicação for fechada e reaberta sem rede.
- Os registos por enviar, os recusados, os de emergência e o que está a meio de ser escrito ficam no dispositivo, cifrados (`src/api/cofre.ts`). O que está a meio apaga-se ao gravar, ao terminar a sessão ou passadas 24 horas.
- Tudo isto precisa de HTTPS. Sem HTTPS a aplicação não abre sem rede, e a fila fica sem cifra no `localStorage`, como antes.
- A cifra protege contra quem copie os ficheiros do telemóvel. Não protege de quem o tenha na mão desbloqueado: o telemóvel precisa de código.
