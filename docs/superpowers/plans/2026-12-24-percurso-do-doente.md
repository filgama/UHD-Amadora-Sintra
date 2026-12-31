# Plano: o percurso do doente

**Estado: rascunho, para afinar. Nada disto está feito.**

## Como se liga aos outros planos

- O [plano geral](2026-12-24-plano-geral-aplicacao.md) manda na ordem de todo o projeto. Este plano é lá a fase «Percurso do doente».
- O [plano da ficha, reunião e seguimento](2026-12-24-reuniao-ficha-e-seguimento.md) já está quase todo programado. Este parte do que lá se fez: **acrescenta, não refaz**.
- Se dois documentos disserem coisas diferentes sobre o percurso, vale este.

| Parte deste plano | O que já existe na aplicação | O que se acrescenta |
|---|---|---|
| B, C. Entrada e pedido | Candidatos vindos da urgência, por mensagem do hospital | Outras portas, quem pediu e como |
| D. Avaliações | Um formulário único e o histórico de avaliações | Três partes e a decisão. O formulário único deixa de se usar para doentes novos |
| E, G. Percurso e história | Linha do tempo na ficha | A faixa é um resumo da linha do tempo, sem registos próprios. A folha para imprimir sai dos mesmos dados |
| F. Ida para casa | Pedido de transporte com estados; hora de entrada e saída de cada visita | Telefonema à chegada e destaque da primeira visita |
| G. Chamadas | Pedidos de visita não programada | As chamadas que não dão visita entram nesse mesmo registo, não numa lista nova |
| H. Alta | Alta com tipo, destino e autor | Aviso ao centro de saúde, lista do dia da alta e «contra parecer médico» |
| I. Ida ao hospital | «Foi para o hospital», «Voltou a casa» e alta por transferência; plano «Se piorar», que diz se o doente aceita voltar | O caminho escolhido e quem foi avisado |
| J. Depois da alta | Destino previsto, no plano de cuidados | Só o estado do pedido à RNCCI. O destino não se pergunta outra vez |
| Tarefas | Texto, responsável, prazo e conclusão | Se trava a alta e de quem depende |

## Para quem é

Médicos e enfermeiros do hospital, e a assistente social para a avaliação social. Não é para o doente nem para o cuidador.

Ao abrir um doente, têm de perceber em poucos segundos: quem é, de onde veio, o que já se passou, onde está agora e o que falta a seguir.

## O que a pesquisa mostrou

### As regras do SNS

Do modelo da ACSS para a hospitalização domiciliária (maio de 2020), ainda citado na circular 9/2025:

- **De onde vem o doente** é um indicador nacional, com cinco opções: urgência, internamento, consulta externa, hospital de dia e admissão direta.
- **Vindo do internamento**, o episódio do hospital fecha com destino «Hospitalização Domiciliária» e abre-se um novo. São dois episódios seguidos do mesmo doente.
- **Ida à urgência durante a hospitalização em casa:** fica dentro do mesmo episódio. É a regra que seguimos (decidido em 24/12/2026).
- **Se ficar internado no hospital:** dá-se alta da hospitalização domiciliária e começa um episódio de internamento.
- **Como sai:** alta clínica, alta contra parecer médico, transferência ou óbito. A nossa aplicação não tem «contra parecer médico».
- **Dias de estada:** contam desde a admissão na UHD, sem o dia da alta. Só para a faturação, quem veio da urgência conta desde a admissão na urgência.

A Norma da DGS 020/2018 está para ser revista (Despacho 10401/2025). Não encontrei versão nova. O plano tem de aguentar mudanças.

### SONHO e SClínico

- A ULS Amadora/Sintra anunciou a entrada em vigor dos dois nos seus hospitais a partir de 27 de junho de 2026 (Observador, 26/06/2026).
- O mesmo despacho encarrega a SPMS de adaptar os sistemas de informação à hospitalização domiciliária. Não encontrei nada publicado sobre como nem quando.
- Não encontrei documentação pública sobre como ligar uma aplicação externa.

O registo oficial fica no SClínico. A aplicação mostra o percurso e coordena a equipa, e não deve obrigar a escrever tudo duas vezes.

### Rede de Cuidados Continuados (RNCCI)

- O pedido parte da equipa de gestão de altas (EGA) do hospital, na plataforma GestCare CCI.
- **A espera é longa.** Em Lisboa e Vale do Tejo, metade dos doentes admitidos em 2024 esperou 14 dias ou mais por uma ECCI e 20 ou mais por uma unidade de convalescença (ERS). O internamento médio em casa foi de 9,3 dias em 2024.
- Por isso o pedido tem de ser pensado no início do internamento e não no dia da alta.
- Profissionais da ULS Lisboa Ocidental apontaram como dificuldade a falta de ligação entre o sistema da RNCCI e o SClínico (Revista de Enfermagem Referência, 2024).

### Exemplos premiados

| Exemplo | O que fazem | O que aproveitamos |
|---|---|---|
| **Cambridge** (HSJ Digital 2024) | Qualquer especialidade propõe um doente, com um pedido no processo clínico. Um enfermeiro fala com o doente antes de o aceitar. Se for à urgência, o internamento em casa fica em pausa e não fecha | Proposta formal, com autor e data. A «pausa» coincide com a regra da ACSS. O centro de saúde é avisado à entrada e à saída |
| **Royal Devon** (premiado em 2026, segundo o resumo da pesquisa) | Alguns doentes vão da urgência para casa sem passar por uma enfermaria. A equipa vê todos os doentes num só sistema | A entrada direta pela urgência |
| **Noroeste de Londres** (HSJ Digital 2026) | Um só modelo para vários hospitais, com registos partilhados | Só li resumos: a página do prémio não abriu |
| **Garcia de Orta** (Boas Práticas em Saúde, 2016) | Começou com 5 lugares e só doentes de Medicina, depois alargou à Cirurgia. Em cinco anos chegou aos 25. No primeiro ano, 85% vieram da urgência e 10% do internamento | Começar com poucos serviços e alargar. Mostrar no percurso as chamadas do doente ou da família |

#### Como funciona em Cambridge

1. O médico do serviço faz o pedido e discute o plano com a equipa de casa.
2. A equipa faz a triagem e vai ver o doente à enfermaria: medicamentos, equipamento, consultas e se quer mesmo ir.
3. O serviço dá alta e a equipa de casa admite. O centro de saúde recebe logo uma nota, com o aviso de que o doente está internado em casa.
4. Visita clínica todos os dias, como numa enfermaria, e telefone 24 horas.
5. No fim, segunda nota para o centro de saúde e recolha do equipamento.

**No nosso plano:** o pedido (C), ver o doente no serviço (D), os dois avisos ao centro de saúde (H).

#### Como funciona no Garcia de Orta (primeiro ano, 281 doentes)

- Só entra quem já tem diagnóstico. Os casos mais graves ficam primeiro 24 a 48 horas a estabilizar.
- 85% vieram da urgência, 10% do internamento, 4% da consulta e 1% dos centros de saúde.
- Houve 92 chamadas do doente ou da família, por sintomas novos ou agravamento.
- 22 doentes voltaram ao hospital. Alguns regressaram depois a casa.
- A nota de alta segue por email para o médico de família.

**No nosso plano:** as portas de entrada (B), as chamadas no percurso (G), a ida ao hospital com ou sem regresso (I), o aviso na alta (H).

#### Como funciona no Royal Devon

- A equipa contacta o doente ao longo do dia, e ele pode ligar 24 horas.
- Um médico especialista discute cada caso com a equipa todos os dias.
- Se piorar, volta ao hospital e, se for preciso, fica internado.
- As páginas que li não dizem quem propõe o doente nem como se avisa o centro de saúde.
- O prémio de 2026 foi por ligar aparelhos de eletrocardiograma ao processo clínico.

**No nosso plano:** a entrada direta pela urgência (B) e a ida ao hospital (I). A revisão diária já existe, na reunião da manhã. Os aparelhos que medem à distância ficam de fora.

### Outras unidades portuguesas (congresso nacional de 2025, sem prémio)

- **Coimbra:** 595 admissões em 1174 pedidos. 53% vieram do internamento, 42% da urgência e 5% da consulta.
- **Litoral Alentejano:** contacta sempre o médico de família na alta, pelo SClínico ou por telefone, e fala com a ECCI nos doentes complexos.
- **Beatriz Ângelo:** depois de reunir com lares e centros de saúde, as propostas dos lares passaram de 2 para 9 e as dos centros de saúde de 6 para 14, em seis meses.

## As portas de entrada

Proposta: usar as cinco opções da ACSS, com as duas mais usadas à cabeça.

1. **Urgência**
2. **Internamento**: o doente já está internado e faz o resto do internamento em casa.
3. **Consulta externa**
4. **Hospital de dia**
5. **Admissão direta**, por exemplo do centro de saúde ou de um lar.

Hoje a aplicação só tem a primeira.

Os números não são iguais em todo o lado. No Garcia de Orta, no primeiro ano, 85% vieram da urgência. Em Coimbra, o internamento é a primeira porta. No despacho nacional sobre 2024, só 12% vieram da urgência, 48% dos cuidados primários, 20% da consulta e 20% do hospital de dia; esse texto não menciona o internamento. Falta saber como é na nossa unidade.

## O percurso que queremos ver

São **oito passos, sempre os mesmos**, com o mesmo nome, a mesma ordem e o mesmo desenho nos candidatos, na ficha e na folha impressa (pedido em 24/12/2026).

| Passo | O que mostra | Hoje na aplicação |
|---|---|---|
| 1. Urgência, ou o nome do serviço | Hora de chegada à urgência, ou o dia em que foi internado | Só a hora da urgência, sem o dia |
| 2. Pedido | Quem pediu, como e quando | Não existe |
| 3. Avaliações | Médica, de enfermagem e social | Um só formulário, sem parte da assistente social |
| 4. Decisão | Admitido ou não, porquê e quando. O dia da decisão é o da admissão | Existe, mas o histórico não mostra o resultado |
| 5. Em casa | Dia e hora da chegada, e o telefonema | Só a data prevista |
| 6. 1.ª visita | Dia, hora e quem foi | Existe, mas sem destaque |
| 7. Dia a dia | Visitas, sinais, notas, chamadas e idas ao hospital | Existe, menos as chamadas |
| 8. Alta | O que falta, dia, tipo, destino e aviso ao centro de saúde | Existe, menos o aviso |

## As partes, por ordem

### A. Quem é o doente
- Usar a data de nascimento que vem na mensagem do hospital. Hoje é ignorada e grava-se 1 de janeiro do ano calculado pela idade.
- Mostrar a data ao lado do nome. Quando não se sabe, «por confirmar».
- **Pronto quando:** nenhuma data de nascimento inventada aparece como certa.

### B. De onde vem
- Guardar a porta de entrada (as cinco da ACSS), o serviço, quem propôs, o dia e a hora.
- No doente do internamento, guardar também o dia em que foi internado no hospital.
- Mostrar isso na lista de candidatos e na ficha.
- **Pronto quando:** se distingue à primeira vista um doente da urgência de um do internamento.

### C. O pedido, venha de onde vier
- Hoje um médico do internamento avisa por uma extensão da equipa ou por um pedido de colaboração no SClínico. A aplicação **não cria um terceiro pedido**.
- A equipa da UHD regista que o pedido chegou: identificação do doente, serviço, quem pediu, quando, e se foi por telefone ou pelo SClínico.
- A história clínica não se copia para a aplicação.
- O ecrã deixa de se poder chamar só «Radar SU», porque passa a ter várias portas.
- **Pronto quando:** um doente do internamento chega a casa sem passar por uma urgência inventada.

### D. Três avaliações e uma decisão
Combinado com o responsável do projeto em 24/12/2026.

1. **Médica:** processo visto no SClínico, situação clínica, critérios, tratamento e exames.
2. **Enfermagem:** doente visto no serviço, medicamentos, ensino, o que é preciso levar para casa.
3. **Social:** família e cuidador, condições da casa, apoios que já tem ou precisa. É feita pela assistente social, que passa a ter acesso próprio.

- Fazem-se por qualquer ordem, ou ao mesmo tempo. Cada uma grava-se sozinha, com nome e hora.
- Cada uma acaba com uma conclusão: favorável, favorável com condições, ou desfavorável com o motivo.
- **Só com as três feitas se abre a decisão da equipa**, e logo que a última fica pronta. Não se espera pela reunião da manhã.
- **A avaliação social é sempre da assistente social** (decidido em 24/12/2026). À noite e ao fim de semana há uma de chamada. Ninguém a substitui e não há avaliação social provisória.
- Fora de horas, a parte social mostra «Chamar a assistente social de serviço». Quem a chamar regista a hora, e o tempo de espera fica à vista. A aplicação não faz a chamada.
- A decisão guarda se foi aceite ou não, porquê, quem decidiu e quando. É a resposta para quem pediu.
- Uma parte por fazer diz «por fazer». Nunca conta como favorável.
- Mantém-se: sem data de consentimento não há admissão, e só um médico ou a direção clínica admite contra os critérios.
- **Um profissional sozinho já não admite** (decidido em 24/12/2026). Cada um faz a sua avaliação e a decisão é da equipa. O enfermeiro deixa de poder admitir por si, como hoje pode.
- A decisão é registada por um médico ou pela direção clínica, em nome da equipa.
- Uma análise por medir continua «por validar» e aparece junto da decisão. Nunca conta como normal.
- Hoje a avaliação é um só formulário, enviado de uma vez por uma pessoa. Esta é a maior mudança do plano.
- **Pronto quando:** se vê, para cada doente proposto, o que falta, por quem e há quanto tempo.

### E. O percurso à vista
- Uma faixa horizontal com os oito passos, no topo do candidato, da ficha e da folha impressa. Debaixo de cada passo, o dia e a hora:
  - `Urgência → Pedido → Avaliações → Decisão → Em casa → 1.ª visita → Dia a dia → Alta`
- Bola cheia: feito. Bola vazia verde: onde está agora. Bola vazia cinzenta: por fazer.
- **O resto da ficha e da folha segue os mesmos passos**, com as mesmas palavras e a mesma bola ao lado do título. Quem vê um passo na faixa encontra-o logo em baixo.
- Uma ida à urgência não é um passo: aparece dentro do «Dia a dia», porque o internamento continua.
- Se a decisão for não admitir, o percurso acaba aí e os passos seguintes dizem «não se aplica».
- No telemóvel, os oito passos ficam em duas linhas de quatro.
- Um passo sem registo diz «por confirmar». Nunca aparece como feito.
- **Pronto quando:** se percebe onde está o doente sem abrir mais nada.

### F. Chegada a casa e primeira visita
- **Suposição de trabalho, por confirmar com a equipa:** o doente vai de ambulância, porque continua internado e à responsabilidade do hospital.
- Usar o pedido de transporte que a aplicação já tem (pedido, confirmado, a caminho, concluído) e ligá-lo ao percurso. A aplicação só regista: não chama a ambulância.
- Outro transporte continua possível, para os casos em que não seja assim.
- **Telefonema à chegada** (combinado em 24/12/2026): a equipa da UHD liga ao doente ou à família. Confirma que chegou bem, que tem os medicamentos e que sabe para que número ligar.
- Só depois desse telefonema se marca «Em casa», com a hora de chegada e quem ligou.
- Se ninguém atender, regista-se a tentativa e o doente continua «chegada por confirmar». Nunca passa sozinho a «Em casa».
- Se algo não estiver bem, escreve-se o quê, e fica à vista da equipa.
- **Primeira visita com médico e enfermeiro juntos** (suposição de trabalho de 24/12/2026, por confirmar com a equipa). Fica registado quem foi.
- Se só um puder ir, a visita regista-se na mesma e a ficha mostra que falta o outro. A aplicação não impede.
- Mostrar o tempo desde a admissão até à primeira visita, na ficha e nas Métricas. A norma (ponto 8e) pede-a nas primeiras 24 horas.
- Começa só por informar, sem alarme.

### G. A história completa
- As chamadas do doente ou da família, no registo dos pedidos de visita não programada, que já existe. Uma chamada pode acabar sem visita.
- O resultado de cada avaliação, com o motivo quando não foi admitido e a justificação quando houve exceção médica.
- Os internamentos anteriores em casa, a um toque na ficha.

#### Imprimir o percurso

Decidido em 24/12/2026, sem esperar pela proteção de dados. O responsável do projeto considera-a **muito importante** e quer a organização da folha dos Formulários Clínicos. Há um [exemplo em PDF](2026-12-24-percurso-exemplo.pdf), com dados fictícios.

Um botão «Imprimir / PDF» na ficha abre a impressão do browser, que também guarda como PDF. Serve durante o internamento e depois da alta.

| O que vem dos Formulários | O que muda para o percurso |
|---|---|
| Cabeçalho com o símbolo da ULS, título e código QR que abre o registo (pede sempre a entrada na aplicação) | O QR abre a ficha do doente e não leva dados do doente |
| Caixa com a identificação do doente | Junta data de nascimento, de onde veio, dia de internamento e alergias |
| Secções com título, e cada resposta ao pé da sua pergunta | O título da secção fica numa coluna à esquerda. Visitas, chamadas e idas ao hospital vão agrupadas por dia |
| Obrigatório por preencher aparece com um traço | Diz «por confirmar», «por definir», «por medir» ou «por fazer» |
| Rodapé com quem imprimiu, quando, e «Página 1 de 2» | Em todas as páginas, com o nome e o processo do doente em cima, para uma folha solta não se perder |

- **Leitura em três níveis**, pedida em 24/12/2026 porque a primeira versão estava amontoada: o nome do doente em grande; os títulos das secções; e em cada dado a pergunta pequena, a resposta a negrito e o pormenor a cinzento.
- Espaço em vez de linhas: só um traço entre secções. A decisão é a única caixa com fundo.
- O que falta tem uma moldura tracejada, para se ver também a preto e branco.
- **Ordem da folha:** identificação e alergias, faixa, os oito passos pela ordem da faixa, e no fim o plano se piorar, que não é um passo.
- Só tem o que está na ficha e diz «não substitui o processo clínico».
- Só imprime quem pode ver a ficha. O servidor regista quem pediu e quando, antes de abrir a impressão. Se não conseguir registar, não imprime e diz porquê.
- Sem rede não se imprime, para não sair uma folha desatualizada.
- O PDF guardado fica no computador de quem o guardou, fora do controlo da aplicação. O ecrã lembra-o antes de imprimir.
- **Pronto quando:** a folha de um internamento comprido sai sem cortar linhas nem textos, a preto e branco, e o que falta está à vista.

### H. Fechar o ciclo
Como é hoje, segundo o responsável do projeto (24/12/2026): a alta da UHD é como uma alta de internamento. A nota de alta faz-se no SClínico e fica no Registo de Saúde Eletrónico, que os centros de saúde podem consultar. Ninguém avisa o centro de saúde.

- **A aplicação não repete a nota de alta** nem a envia.
- A nota estar disponível não quer dizer que alguém a viu. Por isso regista-se o aviso ao centro de saúde, na admissão e na alta: quem avisou, quando e como. A norma pede as duas coisas (pontos 8d e 8f).
- **Avisa-se em todas as altas** (decidido em 24/12/2026). Se houver algo para o centro de saúde fazer (penso, análises, consulta), escreve-se o quê e até quando, e a alta aparece em destaque.
- Lista curta no dia da alta, com quem fez e quando: visita da alta com médico e enfermeiro, como pede a norma (ponto 8e-f), nota de alta feita no SClínico e entregue ao doente, centro de saúde avisado, equipamento recolhido.
- O que ficar por fazer não impede a alta, mas continua à vista até alguém o resolver.

### I. Ida ao hospital e saída
O doente em casa já está internado. Voltar ao internamento é «uma transferência de serviço» (Despacho 9323-A/2018), não uma entrada nova.

Três caminhos, aceites pelo responsável do projeto em 24/12/2026 e **por confirmar** com a coordenação da UHD e quem gere as camas:

| Situação | Caminho |
|---|---|
| Piora, mas está estável e há cama | Direto ao internamento, com cama pedida pelo médico da UHD |
| Está instável, precisa de exames urgentes, não há cama ou é de noite | Urgência, avisada antes pela UHD |
| Perigo de vida | 112, e a UHD avisa a urgência |

- O plano «Se piorar» do doente aparece junto da escolha: o que fazer, os limites ao tratamento e se aceita voltar ao hospital.
- O médico escolhe o caminho. A aplicação regista a escolha, o motivo, a hora e quem foi avisado. Não sugere nem decide.
- Em perigo de vida liga-se primeiro e regista-se depois.
- O motivo pode não ser clínico: também acontece por cansaço de quem cuida ou por vontade do doente.
- Até haver desfecho, o doente aparece como «no hospital, à espera de decisão», com as horas a contar.
- De noite (24h às 8h) o despacho manda as urgências para o serviço de urgência, por indicação do médico da UHD.
- A entrada direta segue a guia espanhola e o hospital de Tudela. Não encontrámos um regulamento português que descreva esse circuito.
- Para comparar: em Gaia voltaram 155 de 2253 doentes (7%), em Torres Vedras 87 de 1003 (8,7%).

- **Ir à urgência não fecha o internamento em casa** (decidido em 24/12/2026, segundo a regra da ACSS). Fica em pausa: o doente sai da rota e volta a ela quando regressar. Só fecha se ficar internado no hospital.
- O desfecho já se regista: voltou a casa (o internamento continua) ou ficou internado (fecha com transferência). Passa a pedir-se no mesmo sítio, em vez de só lembrar.
- Acrescentar a alta contra parecer médico, também nas Métricas.

### J. Preparar a continuidade desde o início
- Na ficha, uma linha «Depois da alta», que mostra o destino previsto já escrito no plano de cuidados.
- Se for RNCCI: pedido feito ou por fazer, em que dia, e se já há vaga. A aplicação só regista. O pedido continua a ser feito pela EGA no GestCare.
- **Pronto quando:** na reunião da manhã se vê quem vai precisar da rede e ainda não tem pedido.

## Como isto entra nos ecrãs

Há um [modelo para experimentar](2026-12-24-modelo-candidatos.html), com doentes fictícios. Descarrega-se e abre-se no browser. Serve para discutir o fluxo: as perguntas das avaliações são exemplos e estão por validar.

**Princípio:** nenhum menu novo. Cada coisa entra num ecrã que já existe.

### Candidatos (hoje «Radar SU»)
- Uma só lista para a urgência e o internamento. Cada linha mostra de onde vem o doente e o estado das três avaliações.
- Três filtros: «À minha espera», «Prontos a decidir» e «Todos». O número no menu conta só o que espera por quem está a ver.
- Ao abrir o doente: quem é, a faixa do percurso, as três avaliações e a decisão no fim.
- Cada pessoa vê aberta a sua parte e lê as outras. Só preenche a sua, e o servidor confirma-o.
- «Faltam 2 respostas. Ir para a primeira.» A avaliação só se conclui completa.
- Pode sair e continuar depois: o rascunho fica cifrado no aparelho, como já acontece nas visitas.
- O médico pode devolver uma avaliação com uma nota. As respostas continuam lá, a decisão volta a fechar e o doente reaparece a quem tem de rever.

### Ficha do internado
- A faixa do percurso (E) fica no topo.
- **«O que falta para a alta»** usa as tarefas que já existem, com três informações novas: se trava a alta, quem da equipa a resolve, e se depende de nós ou se está à espera de fora.
- No dia da alta aparece a lista curta da parte H.
- **«Imprimir percurso»:** ver a parte G.

### Reunião da manhã
Antes de passar aos doentes, mostra o que ficou da noite e por assumir, os candidatos parados e há quanto tempo, e as altas travadas.

### Tarefas
Sugestão: não criar um ecrã «As minhas tarefas» nem a página «O meu dia», prevista na proposta de 14/12/2026. Seriam mais listas para vigiar; o filtro «À minha espera» faz esse papel. As avaliações estão em Candidatos, as restantes na ficha e na reunião. Se a equipa sentir falta, junta-se depois.

### Falta desenhar
- A admissão contra os critérios, com a justificação do médico.
- A chegada a casa e o telefonema (F), e a ida ao hospital (I).
- O registo do pedido (C) e a chamada da assistente social fora de horas.

### O que vem das outras aplicações
| De onde | Entra | Fica de fora |
|---|---|---|
| Gestão de Altas | O que trava a alta, quem resolve, à espera de fora | As três escalas (fragilidade, autonomia, complexidade social), até a equipa dizer se as usa. Os limites estão por validar |
| Formulários Clínicos | Contar o que falta, devolver com nota, folha para imprimir | O construtor de formulários e o motor de processos. A assinatura no ecrã precisa de parecer jurídico. As substituições por ausência ficam para depois |
| Pulso | A passagem do que ficou da noite | A telemonitorização |

## Por que ordem se faz

Cada etapa é entregue e experimentada antes de começar a seguinte. Nenhuma começa sem o sim do responsável do projeto.

| Etapa | O que inclui | O que fica a funcionar | Tem de estar decidido antes |
|---|---|---|---|
| P1. Quem é e de onde vem | A, B, C | Registar um candidato do internamento, com data de nascimento e origem certas | 14.5, 14.6 |
| P2. As três avaliações | D, acesso da assistente social, página do candidato | O doente é avaliado pelos três e a decisão fica registada | 14.1, 14.3, 14.4, tema 7 |
| P3. O percurso à vista | E, F, G | A faixa, a chegada a casa, a primeira visita, a história e a folha do percurso para imprimir | 14.7 a 14.11 |
| P4. Preparar a alta | H, J, o que trava a alta, reunião | Vê-se na reunião o que impede cada alta | 14.12, 14.14 |
| P5. Ida ao hospital | I | Os três caminhos e o desfecho | 14.13 |

As etapas chamam-se P1 a P5 para não se confundirem com as fases do plano geral.

**Sugestão:** P1 a P3 antes do piloto com doentes reais, porque mudam a forma como o doente entra. P4 e P5 podem vir durante o piloto: a alta e a ida ao hospital já se registam hoje, com menos pormenor.

### Cuidados em todas as etapas
- **Avaliações antigas:** ficam como estão, legíveis, marcadas como feitas no formulário anterior. Não se inventa quem fez cada parte.
- **Doentes do internamento:** podem chegar sem os dados da urgência. O que faltar aparece por medir e nunca conta como normal.
- **Duas pessoas ao mesmo tempo:** cada avaliação grava-se à parte, para ninguém apagar o trabalho do outro.
- **Avaliação mudada antes da decisão:** o servidor volta a confirmar as três no momento de admitir.
- **Falhas de rede:** só se diz «gravado» depois de confirmado ou guardado na fila, e o mesmo registo não entra duas vezes.
- **Testes:** cada regra nova leva teste no motor e no comando. Os ecrãs experimentam-se em computador, em telemóvel e com o servidor a falhar.

## O que não entra

- Medicação.
- Aparelhos que medem à distância.
- Ligação automática ao SONHO, ao SClínico ou ao GestCare: é a fase 8 do plano geral e depende do hospital e da SPMS.
- Qualquer mudança nos critérios ou nos limites clínicos.
- Um ecrã para o doente ou para o cuidador.

## O que falta decidir

As perguntas estão todas num só sítio: tema 14 de [perguntas por confirmar](../../fase-0/perguntas-por-confirmar.md#14-percurso-do-doente). Neste plano, «14.3» quer dizer a pergunta 3 desse tema.

## Fontes

- [Modelo da ACSS, 2020](https://www.acss.min-saude.pt/wp-content/uploads/2020/07/Modelo-Acompanhamento-Hospitalizacao-Domiciliaria-SNS.pdf) e [circular 9/2025](https://www.acss.min-saude.pt/wp-content/uploads/2016/11/Circular_Normativa_2025.pdf)
- [Norma DGS 020/2018](https://normas.dgs.min-saude.pt/2018/12/20/hospitalizacao-domiciliaria-em-idade-adulta/)
- [Despacho 10401/2025](http://www.aenfermagemeasleis.pt/2025/09/03/designacao-da-coordenacao-da-hospitalizacao-domiciliaria-ao-incremento-da-respetiva-atividade-ao-desenvolvimento-das-unidades-de-hospitalizacao-domiciliaria-em-centros-de-responsabilidade-integrado/)
- [Números nacionais de 2024](https://foreveryoung.sapo.pt/alargada-hospitalizacao-domiciliaria-a-todos-os-hospitais-do-sns/)
- [SONHO e SClínico na ULS Amadora/Sintra](https://observador.pt/2026/06/26/uls-amadora-sintra-avisa-para-atrasos-no-atendimento-com-entrada-em-vigor-de-novos-sistemas-informaticos-a-partir-de-sabado/)
- [Esperas na RNCCI, ERS](https://www.ers.pt/media/pxwb3wym/rncci_2025_pub.pdf), [papel da EGA, ACSS](https://www.acss.min-saude.pt/2016/07/22/referenciacao/) (só o resumo) e [estudo de Lisboa Ocidental](https://revistas.rcaap.pt/referencia/article/download/37468/27513/178711)
- [Cambridge e Royal Devon](https://www.epicshare.org/share-and-learn/efficiency-and-satisfaction-with-hospital-at-home) (página do fabricante do sistema) e [Cambridge, o circuito](https://www.cuh.nhs.uk/our-services/virtual-wards/) e [2023](https://blog.hettshow.co.uk/cambridge-university-hospitals-virtual-ward-lessons-from-the-first-500)
- [Royal Devon](https://www.royaldevon.nhs.uk/services/acute-hospital-at-home-ahah/). O prémio de 2026 vem do resumo da pesquisa: o documento não abriu
- [Noroeste de Londres](https://www.hsj.co.uk/news/hsj-digital-awards-2026-driving-virtual-wards-and-hospital-at-home-through-digital/7041632.article) (só o resumo)
- [Garcia de Orta, primeiro ano](https://www.spmi.pt/revista/vol24/vol24_n4_2017_290_295.pdf) e [cinco anos](https://justnews.pt/noticias/hospitalizacao-domiciliaria-do-hgo-5-anos-a-inspirar-a-criacao-de-novas-unidades-em-portugal)
- [Congresso nacional de 2025](https://www.admedic.pt/uploads/programa_5-congresso-de-hospitalizacao-domicili-ria.pdf)
- [Despacho 9323-A/2018, texto reproduzido](http://www.aenfermagemeasleis.pt/2018/10/03/estrategia-de-implementacao-de-unidades-de-hospitalizacao-domiciliaria-no-servico-nacional-de-saude-sns/)
- [Guia espanhola de hospitalização em casa, SEHAD 2020](https://www.sehad.org/images/site/proyectoHAD2020/03-%20GUIA%20PRACTICA%20CLINICA%20HAD%20201108.pdf) e [hospital de Tudela](https://somivran.es/revista-internistas/impacto-de-la-hospitalizacion-a-domicilio/)
- Regressos ao hospital: [Gaia, congresso de 2024](https://www.admedic.pt/uploads/programa_4-congresso-de-hospitalizac-a-o-domicilia-ria.pdf) e [Torres Vedras, congresso de 2026](https://www.admedic.pt/uploads/programa_6-congresso-de-hospitalizacao-domicili-ria.pdf)
