# Fase 1 — Fechar o ciclo do doente

Data: 2026-12-14 · Estado: proposta para aprovação
Faz parte de: [plano para centrar a aplicação no doente](2026-12-14-centrar-no-doente-design.md)
Contexto: [Fase 0 — percurso do doente na app](../../fase-0/percurso-do-doente-na-app.md)

## Porquê

Hoje um internamento na aplicação nunca fecha de verdade.

- O único caminho para `alta_concluida` é o botão «Remover da Rota de Hoje (regresso ao SU)» (`cancelarVisitaDoenteSU`, src/dominio/comandos/triagem.ts). Esse botão não regista como acabou o internamento, para onde foi o doente nem quem decidiu.
- Os números de Produção das Métricas ficam, por isso, pouco fiáveis.

A **alta oficial e a nota de alta fazem-se no SClínico/SONHO**. A aplicação só precisa de um registo curto, para coordenar a equipa: tirar o doente da lista, libertar a vaga e contar bem nas Métricas.

A Fase 1 inclui também duas peças que a ficha do doente (Fase 2) vai precisar. O **histórico dos sinais vitais** já está guardado, mas ninguém o vê. As **notas** não têm autor nem tipo.

### Como o SONHO organiza os episódios (confirmado pelo utilizador)

- A **urgência** é um episódio próprio. Para passar do SU para o internamento, dá-se alta da urgência e faz-se uma admissão ao internamento.
- A **UHD é um serviço de internamento** com código próprio. Dentro de um episódio de internamento, o doente pode ser transferido para outro serviço.
- *(Ultrapassado em 24/12/2026: uma ida à urgência fica no mesmo internamento e só o fecha se o doente ficar no hospital. Ver o [plano do percurso](../plans/2026-12-24-percurso-do-doente.md), parte I.)* **Um doente internado não volta ao SU.** Se piora, é transferido para outro serviço do hospital, e isso fecha o internamento na UHD.

## Objetivos

1. Há um botão **«Teve alta»** que regista o fim do internamento na UHD: data, tipo de fecho, destino e quem registou.
2. O botão atual «Remover da Rota de Hoje (regresso ao SU)» passa a ser um fecho por **transferência para o hospital**, registado com os mesmos dados.
3. As **Métricas** contam as altas pela data registada e mostram o tipo de fecho e o destino.
4. O **histórico dos sinais vitais** de um internamento pode ser lido, e há uma vista mínima para o ver.
5. Cada **nota** nova fica com autor, perfil (médica/enfermagem) e hora real.

## Não-objetivos

- **Integração com o Mirth** (mensagens ADT): fica para mais tarde, por decisão do utilizador. O registo manual desta fase foi desenhado para ser alimentado depois pela integração; ver o anexo.
- **Nota de alta:** continua no SClínico.
- **Ficha do doente completa e linha do tempo:** são a Fase 2.

## Desenho

### 1. Comando `registarAlta` e janela «Teve alta»

- **Quem pode registar:** médico e enfermeiro (`permitirClinico`). Quem pode dar a alta está por confirmar na Fase 0.
- **Entrada:**
  - `episodioId`;
  - `data` — por omissão hoje; não pode ser futura nem anterior à admissão;
  - `tipoFecho` — obrigatório;
  - `destino` — obrigatório quando o tipo de fecho é alta clínica;
  - `observacao` — opcional, até 300 caracteres.
- **Efeito:**
  - o estado passa a `alta_concluida`;
  - `data_alta` fica com a data indicada;
  - são guardados o tipo de fecho, o destino, `alta_registada_por` e `origem_alta = 'manual'`;
  - fecham-se os pedidos não programados pendentes do episódio e o doente sai das rotas.
- **Só episódios ativos:** num episódio já com alta, o comando dá «conflito».
- **Interface:**
  - o botão «Teve alta» fica na linha do doente em Internados UHD (mais tarde também na ficha);
  - abre uma janela curta com os campos acima e o aviso «A alta oficial e a nota de alta fazem-se no SClínico.»

### 2. Transferência para o hospital

- O botão «Remover da Rota de Hoje (regresso ao SU)» passa a chamar-se **«Transferido para o hospital»**.
- Abre a mesma janela com o tipo de fecho `transferencia_hospitalar` já escolhido. Pede a data e uma observação opcional, por exemplo o serviço para onde foi.
- `cancelarVisitaDoenteSU` deixa de fechar o episódio diretamente. Passa a ser um caso de `registarAlta`, ou é retirado se ninguém mais o usar.
- O estado `alerta_su` e o comando de demonstração `simularRegressoSU` mantêm-se só para a demonstração. Os textos visíveis deixam de dizer «regresso ao SU» e passam a dizer «a caminho do hospital».

### 3. Anular uma alta registada por engano

- Comando `anularAlta`, para médico ou enfermeiro, só no próprio dia ou no dia seguinte ao registo.
- O episódio volta a `ativo`. Limpam-se `data_alta`, o tipo, o destino, a origem, quem registou e a observação. Os pedidos que tinham sido fechados não são reabertos.
- É a **única** forma de reabrir um episódio. Os comandos de terreno continuam a recusar episódios com alta.

### 4. Tipos de fecho e destinos

Seguem a Norma DGS 020/2018. Os rótulos e a lista final ficam por confirmar na Fase 0. A lista vive em `shared/`, com rótulos em pt-PT, e serve a interface, a validação e as Métricas.

- **Tipo de fecho:**
  - `alta_clinica`;
  - `transferencia_hospitalar` (agravamento, ou vontade do doente);
  - `transferencia_outra` (outra instituição);
  - `obito`.
- **Destino** (quando é alta clínica):
  - `csp` (médico de família / USF / UCSP);
  - `ecci`;
  - `ecscp` (cuidados paliativos);
  - `rncci`;
  - `consulta_externa`;
  - `erpi` (lar);
  - `sem_seguimento`;
  - `outro`.

### 5. Base de dados

- **Em `episodios_uhd`** passam a existir:
  - `tipo_fecho` (enum, null);
  - `destino_alta` (enum, null);
  - `origem_alta` (`manual` | `hospital`, null — `hospital` fica reservado para a integração);
  - `alta_registada_por` (text, null);
  - `observacao_alta` (text, null).
- **Em `notas_evolucao`** passam a existir `autor_id`, `autor_nome` e `perfil` (`medico` | `enfermeiro` | `outro`). A hora vem da coluna `criado_em`, que já existe. As notas antigas ficam com estes campos a null, aparecem como «sem autor» e mantêm o «HH:MM» no texto.
- **Mapeador:** mantém a regra de pôr `data_alta` na transição para `alta_concluida`, mas passa a usar a data que vem no comando em vez da data de hoje.
- **Altas antigas:** as que foram fechadas pelo botão antigo não são preenchidas à força. Ficam sem tipo nem destino.
- **Migração:** uma nova, gerada com `npm run db:gerar`.

### 6. Notas com autor

- Cada comando que acrescenta uma nota guarda o autor e o perfil a partir de `ctx`, ou seja, do utilizador da sessão.
- O texto novo deixa de levar a hora no início. A apresentação continua a mostrar «HH:MM · texto».
- Nos tipos (`src/types/uhd.ts`), `notasEvolucao` passa de `string[]` para objetos `{ texto, autorNome?, perfil?, criadaEm? }`. Todos os sítios que leem ou escrevem notas são adaptados, incluindo a fila offline.
- Comandos da fila offline que cheguem a um episódio já com alta são recusados com «Este episódio já teve alta.». Vão para a lista de recusados que já existe, com o texto visível para o profissional o poder copiar para o SClínico.

### 7. Histórico de sinais vitais

- **Endpoint de leitura:** `GET /api/episodios/:id/sinais-vitais`, que devolve os registos do episódio por ordem cronológica (no máximo os 200 mais recentes). Exige sessão e perfil clínico ou direção; o perfil IT recebe 403.
- **Vista mínima:** na janela do doente em Internados UHD, um separador «Sinais vitais». Mostra uma tabela com data/hora, PA, FC, SpO₂, T, lactato e PCR, e realça os valores fora do normal. O gráfico fica para a Fase 2.

### 8. Métricas

- As altas contam pela `data_alta`.
- **Produção** ganha novas linhas:
  - altas por tipo de fecho, incluindo «Sem tipo de fecho»;
  - altas clínicas por destino, incluindo «Sem destino».
- A nota de Produção «A alta só é registada quando…» passa a «Altas registadas na app pela equipa (a alta oficial é a do SClínico).».
- O Excel acompanha as mesmas mudanças.

## Testes que provam a Fase 1

- **`registarAlta`:**
  - grava a data, o tipo, o destino e o autor;
  - recusa uma data futura ou anterior à admissão;
  - exige destino na alta clínica;
  - dá conflito num episódio já com alta;
  - fecha os pedidos pendentes;
  - recusa o perfil IT.
- **«Transferido para o hospital»:** fecha como `transferencia_hospitalar` com os dados registados.
- **`anularAlta`:** reabre no próprio dia e no dia seguinte e recusa depois disso. Os comandos de terreno continuam a recusar episódios com alta.
- **Notas:** as novas guardam o autor e o perfil; as antigas carregam sem erro; a fila offline que chega a um episódio com alta é recusada com a mensagem certa.
- **Sinais vitais:** o endpoint devolve os registos por ordem, respeita o limite e as permissões (IT recebe 403).
- **Métricas:** as altas por tipo, incluindo «sem tipo», somam o total; as altas por destino somam as altas clínicas.

## Por confirmar (não bloqueia a construção)

- Quem pode registar e anular a alta. Por agora: médico e enfermeiro.
- A lista final dos destinos.

## Deixado a quem constrói

- Nomes internos, organização dos ficheiros e textos de erro, seguindo os padrões do projeto.
- O desenho visual da janela «Teve alta» e da tabela de sinais vitais, dentro do sistema EDS que a app já usa.

---

## Anexo — integração com o Mirth (fase futura, não construir agora)

Decisões já tomadas, para não se perderem:

- **Formato:** o Mirth converte as mensagens HL7 em JSON e envia-as por HTTPS para a app, com token e lista de IPs permitidos. A app responde com o ACK, ignora as mensagens repetidas e regista tudo na auditoria. Foi esta a abordagem A escolhida pelo utilizador; ficaram de fora o HL7 em bruto e o MLLP.
- **Eventos relevantes:**
  - A03, alta no serviço UHD: fecha o episódio;
  - A02, transferência da UHD para outro serviço: fecha como `transferencia_hospitalar`;
  - A13, alta anulada: reabre, só se a alta tiver vindo do hospital;
  - A01, admissão: pode vir a criar ou confirmar o internamento.
- **Ligação ao episódio da app:** primeiro pelo n.º de episódio do hospital, depois pelo n.º de processo. O código do serviço da UHD fica configurável.
- **Quando chegar, a alta do hospital prevalece sobre a manual:** corrige a data e passa `origem_alta` a `hospital`.
