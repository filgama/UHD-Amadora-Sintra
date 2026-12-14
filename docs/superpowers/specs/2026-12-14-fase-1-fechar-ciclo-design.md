# Fase 1 — Fechar o ciclo do doente

Data: 2026-12-14 · Estado: proposta para aprovação
Faz parte de: [plano para centrar a aplicação no doente](2026-12-14-centrar-no-doente-design.md)
Contexto: [Fase 0 — percurso do doente na app](../../fase-0/percurso-do-doente-na-app.md)

## Porquê

Hoje um internamento na aplicação nunca fecha de verdade. O único caminho para `alta_concluida` é o botão «Remover da Rota de Hoje (regresso ao SU)» (`cancelarVisitaDoenteSU`, src/dominio/comandos/triagem.ts). Isso tem três consequências:
- os números de Produção nas Métricas não são fiáveis;
- não fica registado como acabou o internamento nem para onde foi o doente;
- uma ida ao SU é tratada como alta, o que não corresponde ao SONHO.

A **alta oficial faz-se no SClínico/SONHO**. A UHD é um **serviço de internamento com código próprio**. O **Mirth** do hospital já recebe e envia mensagens HL7 para vários sistemas. Regra que decidimos: **a alta regista-se uma vez, no sistema do hospital, e a aplicação recebe-a pelo Mirth.**

A Fase 1 inclui ainda duas peças que a ficha do doente (Fase 2) vai precisar:
- o **histórico dos sinais vitais** está guardado, mas ninguém o vê;
- as **notas** não têm autor nem tipo.

## Objetivos

1. A aplicação recebe do Mirth, em JSON, a **alta** (A03), a **transferência para outro serviço** (A02), a **anulação da alta** (A13), a **entrada no SU** (A04) e a **admissão noutro serviço** (A01) dos doentes com internamento UHD ativo.
2. Existe um botão manual **«Teve alta»** para quando a mensagem não chega.
3. O regresso ao SU passa a ser um **alerta**, não uma alta.
4. As **Métricas** contam as altas pela data oficial e mostram o tipo de fecho e o destino.
5. O **histórico dos sinais vitais** de um internamento pode ser lido, e há uma vista mínima para o ver.
6. Cada **nota** nova fica com autor, perfil (médica/enfermagem) e hora real.

## Não-objetivos

- Fazer a nota de alta: esta continua no SClínico.
- Criar o internamento a partir da admissão no SONHO (A01/A02). Fica para depois; a Fase 1 só lê o n.º de episódio do hospital quando a mensagem o traz.
- A ficha do doente completa e a linha do tempo, que são a Fase 2.
- Ouvir MLLP diretamente; o Mirth trata disso.
- Interpretar HL7 em bruto; o Mirth converte para JSON (decisão do utilizador: abordagem A).

## Abordagens consideradas (integração)

| | Escolha |
|---|---|
| **A. O Mirth converte HL7 → JSON e faz POST HTTPS para a app** | **Escolhida pelo utilizador.** A app fica simples e testável; a tradução fica no Mirth, onde a equipa de IT já faz este trabalho. |
| B. O Mirth reencaminha HL7 v2 em bruto e a app interpreta-o | Rejeitada: mais código e mais frágil perante as variações do SONHO. |
| C. A app ouve MLLP | Rejeitada: mais infraestrutura, e o Mirth já faz este papel. |

## Desenho

### 1. Contrato de integração (Mirth → app)

`POST /api/integracao/adt`, com corpo JSON:

```json
{
  "idMensagem": "MSH-10 (controlo da mensagem)",
  "evento": "A01 | A02 | A03 | A04 | A13",
  "dataHora": "2026-12-14T10:32:00+00:00",
  "processo": "n.º de processo hospitalar (PID-3)",
  "episodioHospital": "n.º de episódio (PV1-19), opcional",
  "codigoServico": "serviço do episódio (PV1-3 / PV1-10); no A02, o serviço de destino",
  "codigoServicoAnterior": "só no A02: serviço de origem (PV1-6), opcional",
  "tipoFecho": "alta_clinica | transferencia | obito | regresso_hospital — opcional",
  "destino": "código de destino — opcional"
}
```

- **Autenticação:** cabeçalho `Authorization: Bearer <INTEGRACAO_TOKEN>`, comparado em tempo constante. Opcionalmente também `INTEGRACAO_IPS` (lista de IPs permitidos). Sem token configurado, o endereço fica desligado (404). Não usa sessão nem cookie.
- **Configuração:** `UHD_CODIGO_SERVICO` diz qual é o código de serviço da UHD.
- **Validação** com zod. Uma mensagem inválida dá 400 e não altera nada.
- **Idempotência:** `idMensagem` é único. Uma mensagem repetida devolve 200 com `"duplicada": true` e não altera nada.
- **Resposta:** `200 { "resultado": "aplicada" | "ignorada" | "duplicada", "motivo"? }`. O Mirth trata a resposta 200 como ACK. «Ignorada» cobre os casos «sem internamento UHD ativo para este processo» e «serviço não é a UHD».
- **Registo:** guarda-se cada mensagem numa tabela `integracao_mensagens`, só com os metadados (idMensagem, evento, processo, resultado, motivo, recebida_em), sem o corpo completo. Cada alteração ao estado fica também na auditoria, com o utilizador técnico «integracao_mirth».

### 2. Efeito de cada evento

| Evento | Condição | Efeito |
|---|---|---|
| **A03 — alta** | `codigoServico` = UHD e há episódio ativo (não `alta_concluida`) para o processo | Estado → `alta_concluida`; `data_alta` = data de `dataHora` em hora de Lisboa; tipo de fecho e destino, se vierem; `origem_alta = 'hospital'`. Fecha os pedidos não programados pendentes do episódio e tira-o das rotas. |
| A03 | episódio já fechado manualmente | Corrige `data_alta` para a data oficial, passa `origem_alta` a 'hospital' e mantém o tipo e o destino manuais quando a mensagem não os traz. |
| **A13 — alta anulada** | episódio fechado com `origem_alta = 'hospital'` | Reabre o episódio (estado anterior à alta, ou `internado` estável), limpa `data_alta`, o tipo, o destino e a origem. Esta é a **única** forma de reabrir um episódio; os comandos de terreno continuam a recusar episódios com alta. |
| **A02 — transferência** | `codigoServicoAnterior` = UHD (ou o episódio do hospital guardado coincide) e o serviço de destino não é a UHD | Fecha o internamento UHD como A03, com `tipoFecho = regresso_hospital` e `destino = null`. É o caso do doente que piora e passa para uma enfermaria no mesmo episódio de internamento. |
| **A01 — admissão noutro serviço** | processo com episódio UHD ativo e serviço ≠ UHD | Não fecha (no SONHO o doente não pode ter dois internamentos; o fecho deve chegar por A03/A02). Põe o episódio em `alerta_su` com o detalhe «Admitido em <serviço> (SONHO)», para a equipa confirmar com «Teve alta». |
| **A04 — entrada no SU** | processo com episódio UHD ativo; **não se filtra pelo serviço** (o A04 traz o código da urgência) | Estado → `alerta_su`, com detalhe «Entrada no SU às HH:MM (SONHO)». Sem alta. |
| Qualquer evento | sem episódio ativo / outro serviço | `ignorada` com motivo. |

Quando há mais de um episódio ativo para o mesmo processo (não deveria acontecer), usa-se o mais recente e regista-se no motivo.

### 3. Botão manual «Teve alta»

- Novo comando `registarAlta`, para médico ou enfermeiro (por agora `permitirClinico`; quem pode dar a alta está por confirmar na Fase 0).
- Entrada: `episodioId`, `data` (por omissão hoje; não pode ser futura nem anterior à admissão), `tipoFecho` (obrigatório), `destino` (obrigatório quando o tipo de fecho é alta clínica), `observacao` opcional (curta).
- Efeito: igual ao A03, mas com `origem_alta = 'manual'` e `alta_registada_por` = utilizador.
- Na interface, o botão fica na linha do doente em Internados UHD (e mais tarde na ficha), numa janela curta com estes campos e o aviso «A alta oficial e a nota de alta fazem-se no SClínico».
- **Reabrir por engano:** um comando `anularAltaManual`, apenas para altas manuais e apenas no próprio dia ou no dia seguinte. A alta que veio do hospital só se anula com A13.

### 4. Tipos de fecho e destinos

Seguem a Norma DGS 020/2018; os rótulos e a lista final ficam por confirmar na Fase 0.

- **Tipo de fecho:**
  - `alta_clinica`;
  - `regresso_hospital` (agravamento ou vontade do doente);
  - `transferencia`;
  - `obito`.
- **Destino**, quando o tipo é alta clínica:
  - `csp` (médico de família / USF / UCSP);
  - `ecci`;
  - `ecscp` (cuidados paliativos);
  - `rncci`;
  - `consulta_externa`;
  - `erpi` (lar);
  - `sem_seguimento`;
  - `outro`.
- **Mensagens do Mirth:** o Mirth envia os códigos já convertidos para estes valores; um valor desconhecido fica a `null`, com nota no motivo.
- **Onde vive a lista:** em `shared/`, com os rótulos em pt-PT, para servir a interface, a validação e as Métricas.

### 5. Regresso ao SU deixa de ser alta

- `cancelarVisitaDoenteSU` deixa de mudar o estado para `alta_concluida`. Passa a tirar o doente da rota de hoje e a deixar o episódio em `alerta_su`.
- O alerta «doente no SU» em Internados UHD passa a oferecer duas ações:
  - «Voltou para casa», que volta a `internado`;
  - «Teve alta», que abre o `registarAlta` com o tipo de fecho `regresso_hospital` sugerido.
- O comando de demonstração `simularRegressoSU` continua, para a demo.

### 6. Base de dados

- Em `episodios_uhd`:
  - `tipo_fecho` (enum, null);
  - `destino_alta` (enum, null);
  - `origem_alta` (`hospital` | `manual`, null);
  - `alta_registada_por` (text, null);
  - `episodio_hospital` (text, null);
  - `observacao_alta` (text, null, curta).
- Nova tabela `integracao_mensagens`, com `id_mensagem` único.
- Em `notas_evolucao`:
  - `autor_id`;
  - `autor_nome`;
  - `perfil` (`medico` | `enfermeiro` | `outro`);
  - `criada_em` (timestamptz).

  As notas antigas ficam com estes campos a null e aparecem como «sem autor».
- A regra atual do mapeador mantém-se: `data_alta` é posta na transição para `alta_concluida`. Passa, porém, a aceitar a data que vem no comando ou na mensagem, em vez de usar sempre a data de hoje.
- Migração nova, gerada com `npm run db:gerar`.

### 7. Notas com autor

- Cada comando que acrescenta uma nota guarda o autor e o perfil a partir de `ctx` (o utilizador da sessão), e a hora real.
- O texto deixa de levar a hora no início, porque a hora passa a ser um campo. A apresentação continua a mostrar «HH:MM · texto».
- Os tipos (`src/types/uhd.ts`) passam `notasEvolucao` de `string[]` para objetos `{ texto, autorNome?, perfil?, criadaEm? }`. Todos os sítios que leem ou escrevem notas ficam adaptados, incluindo a fila offline.

### 8. Histórico de sinais vitais

- Um endpoint de leitura `GET /api/episodios/:id/sinais-vitais` devolve os registos do episódio por ordem cronológica (com o limite de 200 mais recentes). Exige sessão e perfil clínico ou direção.
- **Vista mínima:** na janela do doente em Internados UHD, um separador «Sinais vitais» com uma tabela (data/hora, PA, FC, SpO₂, T, lactato, PCR) e o valor fora do normal realçado. O gráfico fica para a Fase 2.

### 9. Métricas

- As altas contam pela `data_alta` oficial.
- **Novas linhas em Produção:**
  - altas por tipo de fecho;
  - altas clínicas por destino.
- **Notas de Produção:** a nota «A alta só é registada quando…» é removida e substituída por: «Altas recebidas do SONHO ou registadas manualmente na app.».
- O Excel acompanha as mesmas mudanças.

## Testes que provam a Fase 1

- **Integração (A01, A02, A03, A04, A13):**
  - um A02 que sai da UHD fecha como transferência e um A02 entre outros serviços é ignorado; um A01 noutro serviço gera o alerta sem fechar;
  - aplicar, ignorar (outro serviço, sem episódio ativo) e duplicada;
  - token em falta ou errado dá 401, e sem configuração dá 404;
  - JSON inválido dá 400.
- **Correção pelo hospital:** um A03 depois de uma alta manual corrige a data e a origem.
- **A13:** reabre uma alta do hospital, mas não uma alta manual.
- **A04:** um doente ativo passa a `alerta_su` sem `data_alta`.
- **`registarAlta`:** validações da data (futura, antes da admissão), destino obrigatório na alta clínica, fecho dos pedidos pendentes.
- **`cancelarVisitaDoenteSU`:** já não fecha o episódio.
- **Notas novas:** guardam o autor e a hora; as antigas carregam sem erro.
- **Sinais vitais:** o endpoint devolve os registos por ordem e respeita as permissões.
- **Métricas:** as altas por tipo e por destino somam o total de altas.

## Como o SONHO organiza os episódios (confirmado pelo utilizador)

- A urgência é um episódio próprio. Para passar do SU para o internamento, dá-se alta da urgência e faz-se uma admissão ao internamento (A01).
- Dentro de um episódio de internamento, o doente pode ser transferido entre serviços (A02). A UHD é um desses serviços, com código próprio.
- Por isso o filtro pelo código da UHD vale para o A03 (alta dada no serviço UHD) e para o A02 (saída da UHD), mas não para o A04 (urgência) nem para o A01 noutro serviço, que se reconhecem pelo n.º de processo.

## Decisões da verificação do construtor (decididas por mim; rever)

1. **Como encontrar o episódio:** procura-se primeiro pelo `episodio_hospital`, se a app já o guardou. Se não houver correspondência, pelo `doentes.processo` e, por fim, pelo `numero_processo_uhd`. Considera-se só o episódio UHD ativo; se houver mais de um, usa-se o mais recente e regista-se isso no motivo.
2. **Reabrir** (A13, «Voltou para casa», anular alta manual): o episódio volta sempre a `ativo`. Limpa-se o detalhe do alerta do SU e `reavaliacaoAte`. Não se guarda o estado anterior.
3. **Mensagens fora de ordem:** aplicam-se pela ordem em que chegam.
   - O A04 só se aplica a um episódio ativo, por isso um A04 tardio depois de um A03 fica «ignorada».
   - O A13 só se aplica a uma alta com origem «hospital»; sem ela fica «ignorada».
   - Um A03 com data anterior à admissão fica «ignorada».
4. **Escritas da integração:** usam o mesmo circuito dos comandos (versões, auditoria, idempotência). O utilizador técnico «integracao_mirth» é criado por migração em `utilizadores`, com um perfil técnico próprio que só pode executar os comandos de integração. Funciona igual em modo demo.
5. **Fila offline:** os comandos que chegam a um episódio já com alta são recusados com «Este episódio já teve alta.». Vão para a lista de recusados que já existe, com o texto visível para o profissional poder copiar a nota para o SClínico.
6. **Métricas sem tipo ou destino:** contam em «Sem tipo de fecho» e em «Sem destino». As altas antigas não são preenchidas à força; as somas fecham com essas linhas.
7. **Notas:** a hora de cada nota passa a vir da coluna `criado_em`, que já existe. As notas antigas mantêm o «HH:MM» no texto.

## Por confirmar (não bloqueia a construção)

- Quem pode dar alta manual. Por agora: médico e enfermeiro.
- A lista final dos destinos e os códigos que o Mirth vai enviar.
- Os campos exatos das mensagens do SONHO onde vêm o serviço e o episódio (PV1-3 ou PV1-10; PV1-19). O contrato JSON isola a app desta questão.

## Deixado a quem constrói

- Nomes internos, organização dos ficheiros e textos de erro, seguindo os padrões do projeto.
- O desenho visual da janela «Teve alta» e da tabela de sinais vitais, dentro do sistema EDS que a app já usa.
