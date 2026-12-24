# Plano: ficha do doente, reunião da manhã e seguimento

Data: 2026-12-24 · Estado: etapas 1 a 5 programadas, com regras por aprovar pela equipa; falta a sessão da etapa 0 e a etapa 6 · **A medicação fica de fora** (ver «O que não entra»)

A ordem de todo o projeto está em [`2026-12-24-plano-geral-aplicacao.md`](2026-12-24-plano-geral-aplicacao.md). Este documento detalha as fases 1, 3 e 7, e parte da 8 e da 9.

O que vem antes e depois do internamento (proposta, avaliações, chegada a casa, continuidade após a alta) está em [`2026-12-24-percurso-do-doente.md`](2026-12-24-percurso-do-doente.md), que acrescenta a estes ecrãs sem os refazer. O texto abaixo é o plano original: «O que falta hoje» descreve a aplicação antes destas etapas.

## Em resumo

| Etapa | O que a equipa ganha | Depende de |
|---|---|---|
| 0. Esboço | Vê e experimenta os ecrãs antes de serem programados | Nada |
| 1. Ficha do doente | Tudo sobre um doente numa só página | Esboço aprovado |
| 2. Plano se piorar | Sabe o que fazer e a quem ligar, às 3 da manhã | Etapa 1 |
| 3. Reunião da manhã | Faz a reunião na app, sem papel | Etapas 1 e 2 |
| 4. NEWS2 | Uma pontuação de gravidade igual para todos | Médico aprovar as regras |
| 5. Indicadores da norma | Reinternamentos, regressos ao hospital, satisfação | Definições da direção |
| 6. Ligações para fora | Aparelhos em casa, app do doente, processo do hospital | SPMS, informática, proteção de dados |

Cada etapa é um PR próprio, ou mais do que um quando indicado. Cada PR deixa a app a funcionar e só se junta ao `main` com autorização. As etapas 4 e 5 podem trocar de ordem entre si; a 0, 1, 2 e 3 não.

A ficha vem antes da reunião porque a reunião é a ficha de cada doente, vista uma a seguir à outra. Fazer a reunião primeiro obrigava a refazê-la.

## O que já existe e se aproveita

- Alta com tipo de fecho, destino e autor; histórico dos sinais vitais; notas com autor e perfil; histórico de avaliações e monitorizações.
- Lista de internados ordenada por risco, equipas, rotas, mala.
- Regras no servidor, fila sem rede, registo de quem viu e alterou.

## O que falta hoje

- A informação de um doente abre em separadores de uma janela, sem uma vista de conjunto.
- A previsão de alta nasce em 4 dias e nenhum ecrã a deixa mudar.
- Só se escreve uma nota ao terminar uma visita.
- Não há alergias, problemas ativos, objetivos, critérios de alta, tarefas nem decisões da reunião.
- O regresso ao SU só existe como demonstração.

---

## Etapa 0: esboço para mostrar à equipa

**O que é.** Uma página com os ecrãs da ficha e da reunião, com doentes inventados. Dá para carregar nos botões, mas não grava nada.

**Como se usa.** Mostra-se a um médico e a um enfermeiro que façam a reunião e percorrem-se dois ou três doentes. Compara-se com a folha de papel, campo a campo, em `docs/fase-0/modelo-folha-reuniao.md`.

**Pronto quando:** a equipa disser o que falta, o que está a mais e em que ordem quer ver as coisas.

---

## Etapa 1: ficha do doente

### O que a equipa vê

Ao carregar num doente, em Internados, abre a ficha: ao lado da lista no computador, em ecrã inteiro no telemóvel.

1. **Cabeçalho, sempre visível:** nome, idade, processo, diagnóstico, dia de internamento, equipa, alertas ativos e **alergias**.
2. **Como está:** últimos sinais vitais, com a hora, e a evolução em gráfico.
3. **Plano de cuidados:** problemas ativos, objetivos, critérios de alta, data prevista de alta e destino previsto.
4. **O que se passou:** linha do tempo com avaliação, visitas, monitorizações, sinais vitais, notas, alertas e alta. Filtra-se por tipo.
5. **Quem está em casa:** cuidador, contactos, acesso à casa.
6. **Ações:** escrever nota, registar monitorização, agendar visita, dar alta.

Os doentes com alta passam a poder ser consultados, só para leitura.

### Regras

- **Alergias têm três estados:** «por confirmar», «sem alergias conhecidas» e «com alergias» (quais e que reação). Começa em «por confirmar» e a ficha mostra-o como aviso. Nunca se assume que não há.
- Um campo do plano por preencher mostra «por definir», não um valor suposto. A previsão de alta de 4 dias, posta automaticamente na admissão, passa a aparecer como «por confirmar» até alguém a rever.
- Cada alteração ao plano guarda quem, quando e o que estava antes. Nada se apaga.
- Se duas pessoas alterarem o mesmo plano, a segunda é avisada e não perde o que escreveu.
- Uma nota não se edita. Corrige-se com outra nota.
- A informática não vê a ficha.

### Como se faz

- **Base de dados:** `alergias_doente` (ligada ao doente, para valer no internamento seguinte) e `planos_cuidados` (uma linha nova por alteração, com autor e hora). Indicação, no episódio, de que a previsão de alta foi confirmada.
- **Comandos novos:** `registarAlergias`, `atualizarPlanoCuidados`, `escreverNota`. Os dois primeiros verificam a versão antes de gravar.
- **Leitura:** `GET /api/episodios/:id/ficha`, pedida só ao abrir o doente, com registo de acesso. A linha do tempo monta-se no servidor a partir das tabelas que já existem e não duplica dados.
- **Ecrã:** `FichaDoenteView.tsx` e componentes pequenos por secção. Substitui a janela de `CamasCapacidadeView.tsx`, reaproveitando os históricos atuais.
- **Horas antigas:** alguns registos só têm texto, como «Hoje 09:30», sem o dia certo. Usa-se a hora de gravação e indica-se «hora aproximada».

### Divide-se em três PR

1. Ficha só para leitura, com linha do tempo e doentes com alta.
2. Notas e alergias.
3. Plano de cuidados e previsão de alta.

**Pronto quando:** um profissional que não conhece o doente responde, sem sair da ficha, a «porque está internado, como está, qual é o plano, quando sai e a que é alérgico».

---

## Etapa 2: plano se piorar

### O que a equipa vê

Uma secção curta na ficha, com botão de acesso direto no Modo Terreno:

- **Sinais de alarme deste doente.**
- **O que fazer:** contactar o médico, visita urgente ou 112.
- **Contacto a qualquer hora.** O número geral vem da configuração; pode haver um específico do doente.
- **O que o doente deseja,** incluindo se aceita regressar ao hospital.
- **Limites ao tratamento,** se um médico os tiver decidido e registado no processo do hospital.

### Regras

- O enfermeiro pode propor sinais de alarme e contactos. **Só um médico** preenche ou altera os limites ao tratamento.
- «Por definir» é diferente de «sem limites». Enquanto estiver por definir, a app escreve: «Sem decisão registada: tratar sem restrições e contactar o médico». *Frase por aprovar por um médico.*
- Mostra quem decidiu e quando foi revisto. Um plano por rever há mais de X dias fica assinalado; o X é da equipa.

### Como se faz

- Tabela `planos_escalada`, com histórico, e comando `atualizarPlanoEscalada`; a permissão de cada campo verifica-se no servidor.
- **Sem rede:** com a página aberta, o plano continua visível. Se a página for fechada sem rede, não se consegue ver, porque a regra 7 do projeto não deixa guardar dados de doentes no telemóvel. A folha entregue ao doente em casa continua a ser necessária.

**Pronto quando:** todos os internados têm plano ou aparecem numa lista «por definir».

---

## Etapa 3: reunião da manhã

### O que a equipa vê

1. **Iniciar reunião:** data, quem está presente, camas ocupadas e livres, candidatos do Radar SU.
2. **Um doente de cada vez,** por ordem de risco: ficha resumida, o que aconteceu desde a última reunião e tarefas em aberto.
3. **Decidir, em cada doente:**
   - visita hoje: sim ou não, e quem vai;
   - alta: mantém a data, muda ou é hoje;
   - alterações ao plano;
   - tarefas, com responsável;
   - nota curta.
4. **Fechar:** resumo com as visitas do dia, altas previstas, tarefas e **doentes sem decisão**.

Usa-se com uma pessoa a registar, em ecrã partilhado. Pode interromper-se e continuar.

### Regras

- **Nenhum doente sai da rota por esquecimento.** Sem decisão, mantém-se na rota, assinalado. Só sai com «não» expresso, motivo e nome de quem decidiu.
- Um doente em alerta clínico não aceita «sem visita hoje» sem justificação de um médico. *Regra por confirmar.*
- Fechar com doentes por decidir é possível, mas pede confirmação e a lista fica no resumo.
- «Alta hoje» na reunião é uma previsão. A alta continua a registar-se no ecrã próprio, com destino.
- Depois de fechada, a reunião não se altera. Uma mudança durante o dia fica como decisão nova, com autor e hora.
- Há uma reunião por dia. Se dois a iniciarem, entram na mesma.

### Como se faz

- **Base de dados:** `reunioes`, `reuniao_decisoes` (só acrescenta; vale a mais recente do dia) e `tarefas` (texto, responsável, prazo, concluída por e quando).
- **Comandos:** `iniciarReuniao`, `registarDecisaoReuniao`, `fecharReuniao`, `criarTarefa`, `concluirTarefa`.
- **Rotas e mala:** `src/engine/geoRouting.ts` inclui hoje todos os internados. Passa a retirar só os que têm «não» expresso para o dia. A mala segue a rota.
- **Ecrã:** separador «Reunião» com `ReuniaoView.tsx`, que usa os componentes da ficha.
- **Impressão do resumo da reunião:** não entra enquanto a proteção de dados não disser o que pode ir em papel. A folha do percurso do doente é outra coisa e entra pelo [plano do percurso](2026-12-24-percurso-do-doente.md).

### Divide-se em três PR

1. Reunião e decisões, sem mexer nas rotas.
2. Tarefas.
3. Ligação às rotas e à mala.

A ligação às rotas fica para o fim porque é a única que pode tirar um doente de uma visita. Só avança depois de a equipa ter usado as decisões em alguns dias de teste.

**Pronto quando:** a equipa fizer uma reunião completa na app, com dados fictícios, sem recorrer à folha e sem demorar mais do que hoje.

---

## Etapa 4: pontuação de gravidade NEWS2

### O que a equipa vê

Ao medir sinais vitais, três campos novos: **frequência respiratória**, **está a receber oxigénio** e **estado de consciência**. A app soma e mostra a pontuação, o que contribuiu para ela e a evolução.

| Pontuação | Nível no NEWS2 |
|---|---|
| 0 a 4 | Baixo |
| 3 num só parâmetro | Baixo a médio: revisão urgente |
| 5 ou 6 | Médio: revisão urgente |
| 7 ou mais | Alto: resposta de emergência |

### Regras

- **Com um valor em falta não há pontuação.** Mostra «NEWS2 incompleto: falta a frequência respiratória» e nunca um número parcial, que pareceria baixo.
- **Os alertas atuais mantêm-se.** O NEWS2 soma-se a eles e nunca apaga um alerta.
- Quando os dois discordam, mostra-se o mais grave. Exemplo: um pulso de 115 é normal nos limites atuais da app, mas vale 2 pontos no NEWS2.
- A escala de oxigénio para doentes com insuficiência respiratória hipercápnica (alvo de 88 a 92%) só é ativada por um médico, doente a doente.
- Não se usa em grávidas nem em menores de 16 anos.
- As leituras antigas ficam sem pontuação.

### Como se faz

- `src/engine/news2.ts`, só com cálculo, com testes a todos os limites da tabela do Royal College of Physicians.
- Três colunas em `sinais_vitais`, que aceitam vazio, e a escala de oxigénio no episódio.
- Registos feitos sem rede com a versão anterior têm de continuar a ser aceites depois da atualização.
- **Dois PR:** primeiro só mostra; depois de a equipa validar, passa a ordenar a lista e a criar alertas.

**Pronto quando:** um médico aprovar por escrito a tabela, as respostas a cada nível e o que fazer quando discorda dos limites atuais.

---

## Etapa 5: indicadores da norma

| Indicador (Norma DGS 020/2018) | Hoje | O que falta |
|---|---|---|
| Tempo médio de internamento | Existe | Nada |
| Mortalidade | Contagem de óbitos | Separar os óbitos depois do regresso ao hospital |
| Reinternamento na UHD (30 dias, 3 e 6 meses) | Não | Calcular a partir dos internamentos do mesmo doente |
| Regresso ao hospital (antes e depois de 72 horas) | Só o destino de alta | Causa e hora; definição da direção |
| Idas não programadas ao SU | Só demonstração | Registo real: `registarIdaSU` |
| Elegíveis e admitidos | Admitidos | Definir «elegível» |
| Visitas por dia | Total | Média diária |
| Satisfação do doente e do cuidador | Não | Questionário na alta |
| Risco nutricional | Não | Rastreio nas primeiras 24 horas |

### Regras

- Sem dados, o indicador mostra «sem dados», nunca 0%.
- Cada número mostra a fórmula e quantos doentes entram na conta.
- Um regresso a **outro** hospital não chega à app. O indicador diz isso, para não parecer melhor do que é.
- O questionário não identifica quem respondeu, e só se mostra a partir de um número mínimo de respostas.
- O Excel continua sem dados de doentes.

**Divide-se em dois PR:** reinternamentos, visitas e idas ao SU; depois satisfação e nutrição.

**Pronto quando:** os números de um mês, calculados à mão com dados fictícios, forem iguais aos da app.

---

## Etapa 6: ligações para fora

Aqui não se programa sem respostas de terceiros. O primeiro passo de cada uma é uma reunião.

| Ligação | Primeiro passo | Antes de programar |
|---|---|---|
| **Aparelhos em casa** | Perguntar à SPMS como se recebem os dados da Telemonit SNS 24 | Quem vê os valores fora de horas, e em quanto tempo responde. Um aviso que ninguém vê é pior do que não haver aviso |
| **Processo clínico do hospital** | Perguntar à informática que sistema é e o que aceita receber | Decidir o que se escreve onde, para ninguém escrever duas vezes |
| **App do doente e cuidador** | Ver primeiro se a app do SNS já chega | Forma de o doente entrar, consentimento, proteção de dados e quem responde às mensagens |

---

## O que não entra neste plano

- **Medicação:** lista de medicamentos, doses, tomas, interações e conciliação. Fica para um plano próprio, com médico e farmácia. As **alergias** entram, porque fazem falta em qualquer contacto com o doente.
- Impressão do resumo da reunião.
- Reunião semanal multidisciplinar.
- Mapas oficiais ACOMP_M_HDOM.

## Decisões que preciso da equipa

| # | Pergunta | Quem responde | Para que etapa | Se não houver resposta, proponho |
|---|---|---|---|---|
| 1 | A app pode guardar notas e plano, ou isso só pode estar no processo do hospital? | Direção clínica, informática | 1 | Avançar com dados fictícios e com o aviso «não substitui o processo clínico» |
| 2 | Que campos tem a folha da reunião? | Quem faz a reunião | 0 e 3 | Os campos descritos na etapa 3 |
| 3 | Quem altera o plano e a previsão de alta? | Coordenação | 1 | Médicos e enfermeiros |
| 4 | Aprovam a frase para quem não tem limites ao tratamento decididos? | Médico | 2 | A etapa não avança |
| 5 | Pode um doente em alerta ficar sem visita? | Médico | 3 | Só com justificação de um médico |
| 6 | Aprovam o NEWS2 e as respostas a cada nível? | Médico | 4 | Mostrar a pontuação sem criar alertas |
| 7 | Como se contam os regressos ao hospital? | Direção | 5 | Contar só os que a app conhece e dizê-lo |

As perguntas 1 e 2 são as mais urgentes. Só a 4 trava uma etapa.

## Em todas as etapas

- Cumprem-se as oito regras do `CLAUDE.md`.
- Cada regra tem teste no motor e no comando. Cada alteração à base é testada sobre uma cópia com dados fictícios, sem perder registos.
- Experimenta-se em computador e telemóvel, com o servidor a falhar e, no Modo Terreno, sem rede.
- As regras clínicas novas são aprovadas por um clínico antes de entrarem no `main`.
- **Dados reais só depois** de a app usar as palavras-passe do hospital e de a proteção de dados autorizar. Hoje a entrada do piloto aceita qualquer palavra-passe com 4 ou mais caracteres.

## Riscos

| Risco | O que se faz |
|---|---|
| A equipa escrever tudo duas vezes | Campos curtos, só de coordenação; resolver cedo a pergunta 1 |
| A reunião ficar mais lenta do que o papel | Medir o tempo com o esboço e cortar campos |
| Um doente ficar sem visita por engano | Sem decisão, fica na rota; ligação às rotas só no último PR |
| Alertas a mais, que se deixam de ver | O NEWS2 começa só a mostrar; alertas depois da validação |
| Informação sensível à vista na sala | Bloqueio do ecrã e regra da equipa para ecrãs partilhados |

## Fontes

- [Norma DGS 020/2018](https://www.dgs.pt/directrizes-da-dgs/normas-e-circulares-normativas/norma-n-0202018-de-20122018-pdf.aspx): plano individual de cuidados, atendimento 24 horas, processo clínico, indicadores. Lida.
- [GIRFT e NHS England, enfermarias virtuais, 2024](https://gettingitrightfirsttime.co.uk/wp-content/uploads/2024/09/FINAL-Making-the-most-of-virtual-wards-September-2024-update.pdf): reunião diária com decisor sénior, NEWS2, plano de escalada, alta. Lida em parte.
- [Royal College of Physicians, NEWS2, 2017](https://www.rcp.ac.uk/media/a4ibkkbf/news2-final-report_0_0.pdf): tabela e níveis de resposta. Lida em parte.
- [Guia do utente, ULS da Região de Leiria, 2025](https://www.ulsrl.min-saude.pt/wp-content/uploads/sites/38/2025/05/Anexo-I-RE.ULSRL_.058-FI.ULSRL_.493.01-GUIA-DE-APOIO-AOS-CUIDADOS-DO-UTENTE-EM-HD-2025.05.09.pdf): aparelhos em casa, satisfação, carta de alta. Lido em parte.
- [SPMS, telemonitorização, 2025](https://www.spms.min-saude.pt/2025/09/spms-conclui-entrega-de-equipamentos-de-telemonitorizacao/): só o resumo de pesquisa.
- Este plano detalha e atualiza `docs/superpowers/specs/2026-12-14-centrar-no-doente-design.md`.
