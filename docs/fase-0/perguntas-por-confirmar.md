# Perguntas por confirmar — decisões da equipa ou da ULS

Fase 0 · «Conhecer o trabalho real»

Este documento lista o que **só a equipa ou a ULS podem decidir**. Cada ponto diz porque importa à aplicação, o que já se sabe, as opções (quando as há) e quem deve responder. Nada aqui é decisão tomada.

Legenda do que já se sabe: **[Confirmado]** li a fonte · **[Inferência]** conclusão minha a validar · **[Desconhecido]** nada se sabe publicamente sobre esta unidade.

Antes de decidir, ler `enquadramento-e-boas-praticas.md`.

## Resumo

| # | Tema | Quem decide | Bloqueia |
|---|---|---|---|
| 1 | Registo clínico oficial | Direção clínica, informática (SPMS/ULS) | O que a app pode guardar (Fases 1 a 3) |
| 2 | Quem dá a alta | Coordenação médica | Registo de alta (Fase 1) |
| 3 | Destinos de alta | Coordenação, ULS | Registo de alta e Métricas (Fase 1) |
| 4 | Campos da reunião da manhã | Equipa | Modo reunião (Fase 3) |
| 5 | Reunião semanal multidisciplinar | Coordenação e equipa | Âmbito da Fase 3 |
| 6 | Proteção de dados (RGPD) e impressão | Encarregado de proteção de dados, direção | Resumo impresso, notas (Fases 1 e 3) |
| 7 | Quem vê o quê | Direção, informática | Perfis e «O meu dia» (Fase 4) |
| 8 | Indicadores e extrações oficiais | Direção, gestão da ULS | Métricas |
| 9 | Notas e hábitos de registo | Médicos e enfermeiros | Notas com autor (Fase 1) |
| 10 | Limites dos sinais vitais e análises em falta | Coordenação médica | Alertas no Modo Terreno e em Internados |
| 11 | Ficha, plano se piorar e reunião | Coordenação médica | Uso real da ficha e da reunião |
| 12 | NEWS2 | Coordenação médica, direção clínica | Alertas e ordenação pelo NEWS2 |
| 13 | Indicadores da norma, satisfação e nutrição | Direção clínica, qualidade | Uso oficial dos números |
| 14 | Percurso do doente | Equipa clínica, assistentes sociais | Etapas P1 a P5 do plano do percurso |

---

## 1. Onde fica o registo clínico oficial e o que a aplicação pode guardar

**Porque importa.** Define se a aplicação é só coordenação ou se o que lá se escreve tem de ser replicado no sistema do hospital. Decide se se podem guardar notas clínicas, sinais vitais e prescrição, e se o profissional teria de escrever tudo duas vezes.

**O que já se sabe.**
- A norma exige «processo individual eletrónico, baseado nos sistemas de informação em uso no hospital» para registos clínicos, prescrição de MCDT e nota de alta (Norma DGS 020/2018, ponto 11; Despacho 9323-A/2018, art. 16.º). [Confirmado]
- O Despacho 10401/2025 atribui à SPMS a adequação dos sistemas de informação da HD. [Confirmado]
- O responsável do projeto indicou, em 24/12/2026, que os pedidos de colaboração e a nota de alta se fazem no SClínico. Falta saber o que mais lá se regista sobre estes doentes.

**Perguntas.**
- Qual é o sistema do processo clínico dos doentes da UHD? Todos os profissionais têm acesso?
- O que se regista lá, e o que fica só em papel ou no caderno?
- Há alguma integração entre esse sistema e esta aplicação (a aplicação já usa mensagens HL7 do hospital para candidatos)?
- A direção ou a informática aceitam uma ferramenta de coordenação fora desse sistema? Quem aprova?

**Opções (a validar).**
| Opção | Efeito |
|---|---|
| A. A app é só coordenação: sem texto clínico livre, só decisões e tarefas | Mais simples e mais fácil de aprovar; a equipa continua a escrever o clínico no sistema oficial |
| B. A app guarda notas curtas de coordenação, claramente marcadas como «não substituem o registo clínico» | Útil na reunião; precisa de regra sobre o que pode lá estar |
| C. A app guarda registo clínico e envia ao sistema oficial | Exige integração; fora do âmbito atual |

**Quem responde.** Direção clínica, informática da ULS.

---

## 2. Quem dá a alta

**Porque importa.** O registo de alta (Fase 1) tem de saber quem pode registá-la e se precisa de assinatura ou validação.

**O que já se sabe.**
- A norma diz que a UHD é responsável pela gestão do processo «desde a admissão à alta» e que no dia da alta clínica deve haver **visita interdisciplinar (médico e enfermeiro)**; a nota de alta é redigida «conforme o pressuposto legal» (Norma DGS 020/2018, ponto 8e-f). [Confirmado]
- A norma **não diz** que profissão assina a alta. [Confirmado como ausência]
- Na prática, quem decide e assina nesta unidade: **[Desconhecido]**. Inferência: tipicamente um médico, mas tem de se confirmar.

**Perguntas.**
- Quem decide a alta? Quem a assina? Quem a comunica ao doente?
- A alta é decidida na reunião da manhã ou durante a visita?
- O enfermeiro pode propor a alta? O assistente social?
- Há alguma checklist da alta (domicílio, transporte, medicação, CSP)?

**Opções.**
| Opção | Efeito |
|---|---|
| Só o médico regista a alta na app | Simples; a app tem o perfil `medico_uhd` |
| Qualquer profissional regista «alta prevista»; só o médico confirma | Fiel ao circuito de planeamento e confirmação |
| Registo na app sem valor legal; o oficial no sistema do hospital | Depende da pergunta 1 |

**Quem responde.** Coordenador médico.

---

## 3. Destinos de alta

**Porque importa.** A Fase 1 pede «destino» como campo do registo de alta; as Métricas dependem de categorias estáveis (por exemplo, readmissão e mortalidade).

**O que já se sabe.**
- A norma distingue três encerramentos: **alta clínica, transferência, óbito** (ponto 8f). O retorno ao hospital tem duas causas: **desejo do doente/familiar** ou **agravamento clínico** (ponto 8g). [Confirmado]
- À alta, a norma e o algoritmo falam de: sem necessidade de continuidade de cuidados; com continuidade (USF, UCSP, ECSCP, ECCI, ERPI, consulta externa, rede de cuidados continuados, equipa comunitária de cuidados paliativos); retorno ao internamento convencional; óbito. [Confirmado]
- Os indicadores nacionais incluem reinternamento na UHD (30 dias, 3 e 6 meses), readmissão ao hospital (menos de 72 h e mais de 72 h) e mortalidade. [Confirmado]
- **Não há lista oficial fechada de destinos** nos textos que li. Que lista usa esta unidade: **[Desconhecido]**.

**Perguntas.**
- Que destinos usam hoje, com as palavras da equipa?
- Há codificação imposta pela ULS ou por sistemas oficiais (por exemplo, para os mapas ACOMP_M_HDOM)?
- «Regresso ao hospital» distingue-se por causa (agravamento vs. vontade do doente) e por destino (enfermaria, SU)?
- Como se regista a transferência para outra unidade?

**Proposta de partida (a validar, não decidida).**
Domicílio sem continuidade · Domicílio com seguimento nos cuidados de saúde primários · Rede de cuidados continuados · Cuidados paliativos comunitários · Consulta externa · Regresso ao hospital por agravamento · Regresso ao hospital por vontade do doente · Transferência para outra unidade · Óbito · Outro (com texto livre).

**Quem responde.** Coordenação da UHD, com a direção.

---

## 4. Campos da folha da reunião da manhã

**Porque importa.** Se a app não tiver os campos da folha, a equipa continua a usar o papel. Se tiver campos a mais, torna-se mais lenta do que o papel.

**O que já se sabe.**
- A norma prevê reunião clínica diária onde se definem o número e o tipo de visitas (Despacho 9323-A/2018, art. 13.º; Norma DGS 020/2018, 8e). [Confirmado]
- Os campos da folha: **[Desconhecido]**; é o objetivo de `modelo-folha-reuniao.md`.

**Perguntas.**
- Quais são os campos? Quais são obrigatórios e quais ocasionais?
- Quanto tempo leva a reunião e quanto tempo por doente?
- Que informação lhe falta hoje durante a reunião?
- Quem escreve? Em que momento?
- A folha é guardada? Por quanto tempo? Por quem?

**Opções (depois de ver a folha).**
| Opção | Efeito |
|---|---|
| Reproduzir os campos da folha tal como estão | Adoção rápida; pode herdar defeitos do papel |
| Reproduzir só os campos usados em todas as reuniões; o resto fica na ficha | Mais rápido; precisa de validação do que é «essencial» |
| Reunião com ecrã partilhado e uma pessoa a registar | Depende do que há na sala |

**Quem responde.** Médicos e enfermeiros que fazem a reunião.

---

## 5. Reunião semanal multidisciplinar

**Porque importa.** Se existir, decide se a Fase 3 tem de suportar dois tipos de reunião (diária e semanal), com participantes, pontos e atas diferentes.

**O que já se sabe.**
- A norma portuguesa não descreve reunião semanal. Só refere «reuniões diárias no serviço» (algoritmo da Norma 020/2018). [Confirmado]
- No NHS England, a orientação para infeção respiratória refere reuniões multidisciplinares pelo menos semanais sobre a recuperação e o percurso seguinte [confirmado por fonte secundária].
- Na UHD Amadora-Sintra: **[Desconhecido]**.

**Perguntas.**
- Existe reunião semanal? Quem participa (inclui assistente social, farmácia, nutrição, outras especialidades)?
- O que se discute que não se discute na diária (casos longos, altas difíceis, casos sociais, indicadores)?
- Fica registada? Em que formato?
- Faria sentido tê-la na app, ou é mais útil só a diária?

**Opções.**
| Opção | Efeito |
|---|---|
| Só a reunião diária na Fase 3 | Menor âmbito; resolve o uso diário |
| Diária e semanal com a mesma lista de doentes, vistas diferentes | Mais útil, mais trabalho |
| Semanal fora da app | Sem custo; a app não ajuda aos casos complexos |

**Quem responde.** Coordenação e equipa.

---

## 6. Proteção de dados (RGPD) e o que se pode imprimir

**Porque importa.** O plano prevê um resumo da reunião que pode ser impresso. Papel com dados de saúde é um risco: perde-se, esquece-se na viatura, fica numa sala. Também decide o que pode estar no ecrã da sala de reuniões.

**O que já se sabe.**
- Dados de saúde são categoria especial no RGPD; o tratamento tem de ter base legal, minimização e segurança. [Conhecimento geral; não pesquisei a política desta ULS]
- Política da ULS sobre impressão, aplicações externas ao processo clínico e avaliação de impacto: **[Desconhecido]**.
- A norma admite um processo em papel complementar com critérios, prescrição, consentimento e checklist (ponto 11b). [Confirmado]

**Perguntas.**
- Quem é o encarregado de proteção de dados da ULS? Esta aplicação já passou por avaliação (por exemplo, avaliação de impacto)?
- Que dados de doentes podem estar no resumo impresso: nome completo, iniciais, número de processo, diagnóstico?
- Onde e durante quanto tempo se guardam as folhas? Como se destroem?
- O resumo pode sair da sala de reuniões, ir na viatura, ser fotografado?
- A aplicação pode ser aberta num ecrã partilhado na sala?
- Quanto tempo se guardam as decisões da reunião na app?

**Decidido pelo responsável do projeto em 24/12/2026:** a folha do percurso do doente imprime-se, sem esperar por esta resposta. As opções abaixo ficam só para o resumo da reunião.

**Opções para a impressão.**
| Opção | Efeito |
|---|---|
| Não imprimir; ecrã partilhado na sala | Sem papel; precisa de ecrã e de regra para ecrãs partilhados |
| Imprimir só com cama e iniciais, sem diagnóstico | Menor risco; menos útil |
| Imprimir completo, com regras de guarda e destruição | Mais útil; maior risco e mais regras |

**Quem responde.** Encarregado de proteção de dados e direção.

---

## 7. Quem pode ver o quê

**Porque importa.** A Fase 4 («O meu dia») e as notas clínicas dependem de perfis e permissões. A aplicação já tem quatro perfis (`enfermeiro_uhd`, `medico_uhd`, `direcao_clinica`, `informatica_it`); é preciso saber se chegam e o que cada um vê.

**O que já se sabe.**
- Os perfis existem no código; o que cada perfil deve ver, não foi definido com a equipa. [Desconhecido]
- A aplicação usa sessão com Active Directory e timeouts; isso ajuda mas não define permissões por perfil.

**Perguntas.**
- A assistente social passa a ter acesso próprio (decidido em 24/12/2026). O que pode ver e fazer, além da sua avaliação? Sugestão: ver a ficha, sem alterar dados clínicos, e tratar das tarefas.
- O nutricionista e a farmácia usam a app? Precisam de perfil próprio?
- A direção vê dados individuais de doentes ou só agregados?
- A informática vê dados clínicos ou só configuração?
- Um enfermeiro vê todos os doentes ou só os da sua equipa?
- Alguém precisa de acesso de leitura sem poder editar (internos, estudantes)?
- Quem pode apagar ou corrigir uma nota?

**Quem responde.** Direção e informática.

---

## 8. Indicadores e extrações oficiais

**Porque importa.** As Métricas substituem o Excel manual. Se a ULS já reporta indicadores por outro canal, a app tem de usar as mesmas definições ou criará números diferentes.

**O que já se sabe.**
- Indicadores nacionais: tempo médio de internamento, reinternamentos, readmissões, mortalidade, número médio de visitas diárias, % elegíveis/admitidos, satisfação (Despacho 9323-A/2018, art. 19.º; Norma 020/2018). [Confirmado]
- Os indicadores do CRI de HD estão no anexo II da Portaria n.º 310/2024/1, que **não li**. [Lacuna]
- Se esta UHD está organizada em CRI e que mapa oficial reporta: **[Desconhecido]**.

**Perguntas.**
- Que indicadores são pedidos à UHD e com que definição? Quem os extrai e de onde?
- A UHD faz parte de um CRI? Os incentivos dependem destes números?
- Os mapas oficiais (por exemplo ACOMP_M_HDOM) já cobrem tudo? O plano deixa-os para outro trabalho.

**Quem responde.** Direção e gestão da ULS.

---

## 9. Notas e hábitos de registo

**Porque importa.** A Fase 1 quer notas com autor, data e tipo (médica ou de enfermagem). Isto só ajuda se não duplicar o que já se escreve no sistema oficial.

**Perguntas.**
- O que escrevem hoje depois de uma visita, e onde?
- Duplicam informação entre papel, sistema do hospital e app?
- Que tipos de nota faz sentido distinguir?
- Uma nota na app pode ser lida pela equipa toda?

**Quem responde.** Médicos e enfermeiros.

---

## 10. Limites dos sinais vitais e análises em falta

**Porque importa.** Estes limites decidem quando um doente aparece em alerta. Limites largos escondem um doente em risco; limites apertados geram alertas a mais, que se deixam de ver.

**O que já se sabe.**
- PA de 180/110 mmHg ou mais: «avaliar e iniciar tratamento imediatamente»; PAD de 100 a 109 é hipertensão de grau 2 (Norma DGS 020/2011, atualizada em 2013). [Confirmado]
- Um protocolo de cuidados domiciliários (Chemung County, EUA) manda contactar o médico com PAD abaixo de 50 ou acima de 110. [Confirmado, mas é um serviço local de outro país]
- O NEWS2 não pontua a PAD: diz que não acrescenta valor na gravidade da doença aguda, mas que deve ser registada (Royal College of Physicians, 2017). [Confirmado]
- Não encontrei limites publicados para hospitalização domiciliária em Portugal. [Lacuna]

**O que a aplicação usa, até ser confirmado.**
| Sinal | Alerta clínico | Reavaliar em 60 min | Origem |
|---|---|---|---|
| PAD | abaixo de 50, ou 110 e acima | 100 a 109 | Fontes acima; o limite de 50 foi também indicado pelo responsável do projeto |
| PAS | abaixo de 90 ou acima de 180 | 90 a 99, 151 a 180 | Alerta: já existia. Reavaliar acima de 150: indicado pelo responsável do projeto |
| FC | abaixo de 50 ou acima de 125 | 50 a 59, 121 a 125 | Alerta: já existia. Normal de 60 a 120: indicado pelo responsável do projeto |
| SpO2 | abaixo de 90 | 90 a 93 | Já existia |
| Temperatura | abaixo de 35,5, ou 39,0 e acima | 37,8 a 38,9 | Já existia |

Valores que se registam sem perguntas (indicados pelo responsável do projeto, exceto a SpO2, o mínimo da PAS e o máximo da PAD): PAS 30 a 220, PAD 30 a 250, FC 30 a 200, SpO2 1 a 100, temperatura 30 a 42. Fora deles a app pergunta se o valor está certo; confirmado, grava e dá alerta. Só recusa o que não se consegue medir: PAS acima de 300, PAD abaixo de 10, FC fora de 20 a 300, temperatura fora de 25 a 45.

Análise em falta na admissão: o critério fica «por validar» e um enfermeiro pode admitir. É o comportamento atual e o responsável do projeto quis mantê-lo.

Prioridade na lista (1 é a mais alta), até ser confirmada: 1 com alerta clínico, a caminho do hospital ou com pedido de visita por resolver, 2 com reavaliação pedida, 3 nos restantes. Desce quando os sinais voltam ao normal ou quando o pedido de visita se resolve. Só serve para ordenar.

**Perguntas.**
- Dentro da mesma prioridade, as listas mostram primeiro quem já está em alerta e só depois a ordem alfabética. Está bem assim?
- Estes níveis de prioridade estão certos? Que outras situações deviam subir um doente na lista?
- Estes limites servem para os doentes desta unidade?
- O NEWS2 dá a pontuação máxima a SpO2 de 91% ou menos; a aplicação só alerta abaixo de 90. Deve subir? E nos doentes com DPOC, com alvo de 88 a 92%?
- A FC normal até 120 deixa sem reavaliação os valores de 106 a 120, que antes a pediam; o NEWS2 já pontua a partir de 91. Está bem assim?
- Uma PAS acima de 150 deve pedir reavaliação em 60 minutos, como agora, ou dar logo alerta clínico?
- Um médico deve poder definir limites próprios para um doente?
- A coordenação médica concorda que um enfermeiro admita com uma análise por medir? **Ultrapassada em 24/12/2026** pelo plano do percurso: a decisão passa a ser da equipa, registada por um médico ou pela direção clínica. Até isso estar programado, a aplicação continua como está.

**Quem responde.** Coordenação médica, com a enfermagem.

---

## 11. Ficha, plano se piorar e reunião da manhã

**Porque importa.** São regras que já estão na aplicação, para se poder experimentar, mas nenhuma foi aprovada por um médico.

**O que a aplicação faz, até ser confirmado.**
- Só um médico, ou a direção clínica, altera os limites ao tratamento. A direção clínica conta como médico.
- Tirar da visita do dia um doente em alerta só pode ser feito por um médico ou pela direção clínica, com motivo.
- Sem decisão na reunião, o doente fica na rota.
- Quando não há limites escritos, a ficha diz «por definir». Não diz o que fazer.
- Um doente registado como tendo ido para o hospital sai da rota até alguém registar que voltou a casa.

**Perguntas.**
- Estas regras estão certas?
- A ficha deve dizer «Sem decisão registada: tratar sem restrições e contactar o médico»? A frase não foi posta, por precisar da aprovação de um médico.
- Ao fim de quantos dias se deve rever o plano se piorar? Hoje mostra-se só a data.

**Quem responde.** Coordenação médica.

---

## 12. NEWS2

**Porque importa.** É uma pontuação calculada a partir dos sinais vitais. Mostrá-la pode bastar para a aplicação ser considerada dispositivo médico, mesmo sem criar alertas (ver ponto 2.1 do [plano geral](../superpowers/plans/2026-12-24-plano-geral-aplicacao.md)).

**O que a aplicação faz, até ser confirmado.** Mostra a pontuação e o nível, segundo a tabela do Royal College of Physicians (2017). Sem todas as medições diz «incompleto» e não dá total. **Não cria alertas nem muda a ordem dos doentes.** Só um médico, ou a direção clínica, põe um doente no alvo de oxigénio 88 a 92%, com motivo.

**Perguntas.**
- A unidade usa ou quer usar o NEWS2 em casa?
- O que faz a equipa em cada nível? A aplicação não o diz.
- Deve criar alertas ou ordenar doentes?
- Se a resposta sobre dispositivo médico demorar, a pontuação deve ficar escondida nos doentes reais?

**Quem responde.** Coordenação médica e direção clínica; a parte do dispositivo médico, o hospital com apoio jurídico.

---

## 13. Indicadores da norma, satisfação e nutrição

**Porque importa.** Os números só se comparam com os de outras unidades se forem contados da mesma maneira.

**O que a aplicação faz, até ser confirmado.** A fórmula de cada indicador está escrita por baixo da tabela, em Métricas. O reinternamento conta só regressos à UHD, porque a app não conhece os outros. A mortalidade não inclui quem morreu depois de voltar ao hospital. A satisfação é uma nota de 1 a 5, anónima, e a média só aparece com 5 respostas ou mais.

**Perguntas.**
- Que doente conta como «elegível»? Esse indicador não foi feito por falta desta definição.
- O reinternamento deve contar qualquer regresso ao hospital? De onde vem essa informação?
- As 72 horas contam da hora de admissão ou das 0h desse dia?
- Que questionário de satisfação usa o hospital? Quem o entrega e quem o passa para a app?
- 5 respostas chegam para proteger quem respondeu?
- Que instrumento se usa no rastreio nutricional? A app guarda só «com risco» ou «sem risco».

**Quem responde.** Direção clínica e gabinete da qualidade.

---

## 14. Percurso do doente

**Porque importa.** São as decisões de que depende o [plano do percurso](../superpowers/plans/2026-12-24-percurso-do-doente.md). As sugestões são minhas ou suposições de trabalho: nenhuma está decidida.

**O que já está decidido** pelo responsável do projeto, em 24/12/2026: três avaliações antes da decisão; a social é sempre da assistente social, com uma de chamada à noite e ao fim de semana; decisão final da equipa, registada por um médico ou pela direção clínica; telefonema à chegada a casa; ida à urgência dentro do mesmo internamento, segundo a ACSS; impressão do percurso; aviso ao centro de saúde em todas as altas. Os números 14.2 e 14.17 eram perguntas que ficaram assim respondidas.

| # | Pergunta | Etapa | Sugestão |
|---|---|---|---|
| 14.1 | Um «não» evidente pode fechar o pedido sem as três avaliações? | P2 | Sim, com motivo escrito |
| 14.3 | Que perguntas entram em cada avaliação, sobretudo na social? | P2 | Partir do formulário atual e fechar com as assistentes sociais |
| 14.4 | A assistente social de chamada vem ao hospital ou avalia por telefone? | P2 | Aceitar as duas formas e registar qual foi. Ela própria escreve, com o seu acesso |
| 14.5 | Que serviços aparecem na lista? | P1 | Começar pelos que já mandam doentes, mais «Outro» |
| 14.6 | Que nome dar ao «Radar SU»? | P1 | «Candidatos» |
| 14.7 | Mostrar também os dias que já esteve no hospital? | P3 | Sim, à parte. O «Dia N» continua a contar desde a admissão na UHD |
| 14.8 | As 24 horas até à primeira visita contam desde a admissão ou desde a chegada a casa? | P3 | A norma diz «após a admissão». Usar a mesma regra nas 72 horas do tema 13 |
| 14.9 | O doente vai sempre de ambulância? | P3 | Assumir que sim, com possibilidade de escolher outro transporte |
| 14.10 | Quem marca «Chegou a casa»? | P3 | Quem fizer o telefonema à chegada: qualquer médico ou enfermeiro da UHD |
| 14.11 | A primeira visita é sempre com médico e enfermeiro? | P3 | Assumir que sim |
| 14.12 | Quem fala com a equipa de gestão de altas, e quando? | P4 | Decidir na reunião da manhã, nos primeiros dias |
| 14.13 | Um doente estável pode ir direto a uma cama do internamento? Quem a pede, a quem, e em que horário? | P5 | Sim, se houver cama, pedida pelo médico da UHD |
| 14.14 | Por que meio se avisa o centro de saúde: email, telefone ou outro? | P4 | Ver com a equipa o que os centros de saúde preferem |
| 14.15 | O registo de visitas fica só nesta aplicação? Os Formulários Clínicos têm um igual | Nenhuma | Sim, para não registar duas vezes |
| 14.16 | Quantos lugares tem a unidade? A aplicação diz 10, outro documento da ULS diz 12 | Nenhuma | Confirmar com a coordenação |

**Quem responde.** Equipa clínica e assistentes sociais. A 14.13 também precisa de quem gere as camas.

---

## Como recolher as respostas

Para cada pergunta, registar: **quem respondeu** (função, sem nome), **data**, **resposta nas palavras dele**, **se é consenso ou opinião individual** e **quem mais devia confirmar**. Se houver respostas diferentes, manter as duas.
