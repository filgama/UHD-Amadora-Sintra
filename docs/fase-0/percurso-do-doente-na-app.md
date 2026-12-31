# O percurso do doente na aplicação, tal como estava a 14/12/2026

> **Retrato antigo.** Muito do que aqui se diz que falta já foi feito: alta, ficha, plano, notas com autor, ida ao hospital. O que se quer a seguir está no [plano do percurso do doente](../superpowers/plans/2026-12-24-percurso-do-doente.md).

Fase 0 — «Conhecer o trabalho real» · Análise feita a partir do código (ramo `feat/internados-uhd`), sem alterar nada · 14/12/2026

**Para quem é:** gestão clínica. Não é preciso saber programar. As referências ao código estão na coluna «Onde está no código» e nas notas finais.

**O que este documento é e não é:** descreve o que a aplicação faz hoje, tal como o código a faz. Não foi testada com utilizadores. Onde o código não permite ter a certeza do que a equipa faz na prática, isso fica indicado como «a confirmar com a equipa».

---

## 1. Resumo em dez linhas

1. O percurso **começa bem** (Radar SU → avaliação → admissão ou recusa) e **está bem registado**: a avaliação guarda quem avaliou, as respostas e, se for recusa, os motivos.
2. O percurso **não fecha**: não existe um ecrã nem um comando de «dar alta». O único modo de um doente sair da lista é o botão «Remover da Rota de Hoje», que, por baixo, marca o episódio como alta concluída, sem destino, sem motivo e sem autor.
3. Os sinais vitais **ficam todos guardados na base de dados**, mas o ecrã só mostra o último valor. O histórico existe e ninguém o vê.
4. As notas de evolução **são escritas e guardadas, mas não aparecem em nenhum ecrã**. Têm só texto e hora; não têm autor nem tipo.
5. Não há plano de cuidados, objetivos do internamento nem critérios de alta. Há apenas «previsão de alta em N dias», que é um número definido por defeito na admissão (4 dias) e que nenhum ecrã permite alterar.
6. A informação de **um** doente está espalhada por **sete ecrãs**. Não existe uma «ficha do doente» onde se veja tudo junto.
7. Médicos e enfermeiros têm **exatamente as mesmas permissões**. A diferença está só nos formulários (quem aparece como avaliador, em que linha da equipa se preenche) e no encaminhamento dos alertas P2 (enfermeiro) e P4 (médico).
8. O «regresso ao SU» só pode ser assinalado por um comando de **demonstração**. Em uso real não há forma de a aplicação saber que o doente voltou ao SU.
9. A «prescrição» é apenas um texto e uma janela horária. O botão «Ajustar prescrição» só acrescenta as palavras «(dose ajustada)» ao texto; não se escreve nem se escolhe nada.
10. Já existe muito material para construir uma **linha do tempo** do doente (avaliações, monitorizações, sinais vitais, eventos de terreno), mas falta juntá-lo e falta o que não se grava (alta, notas com autor, mudanças de plano).

---

## 2. O percurso passo a passo

Legenda de perfis: **enfermeiro** = `enfermeiro_uhd`; **médico** = `medico_uhd`; **direção** = `direcao_clinica`; **IT** = informática, sem acesso clínico.
Nota importante: quase todos os comandos clínicos usam a mesma regra, «qualquer enfermeiro, médico ou direção» (`permitirClinico`)¹. Quando abaixo se diz «clínico», é isto.

### Passo 1 — Candidato no Serviço de Urgência (Radar SU)

| | |
|---|---|
| **Ecrã** | Separador **Radar SU**. Lista de candidatos pendentes com semáforo verde/amarelo/vermelho (aplicação automática dos critérios DGS). Tem filtros por cor, pesquisa e uma vista «avaliados/recusados» para reavaliação. |
| **Quem faz** | Clínico (enfermeiro, médico ou direção). |
| **Como o candidato chega** | Mensagem HL7 vinda do SU (canal Mirth). Em demonstração, há um botão que gera candidatos falsos (`gerarHL7`, só com modo demo). |
| **O que o utilizador faz** | Vê os sinais vitais do candidato, a decisão automática (semáforo), confirma a validação humana (cuidador 24 h, condições da habitação, consentimento, contacto, telefone) e confirma a morada no mapa. |
| **Comandos** | `atualizarCandidato` (validação humana e morada) · `confirmarPinCandidato` (ajuste do pin no mapa). |
| **O que fica guardado** | Candidato (`candidatos_su`, tipo `CandidatoSU`), com os sinais vitais de entrada (`sinais_vitais`), mensagem HL7 original (`mensagens_hl7`), validação humana e morada. |
| **O que o utilizador vê depois** | O candidato continua na lista de pendentes com as validações atualizadas. Simulação «E se admitir?» do impacto nas rotas (What-If). |

### Passo 2 — Avaliação UHD: admitir ou recusar

| | |
|---|---|
| **Ecrã** | Mesmo separador **Radar SU**, painel à direita: formulário «Avaliação UHD» (`AvaliacaoUHDForm`). |
| **Quem faz** | Clínico. O formulário preenche sozinho o avaliador médico ou enfermeiro conforme o perfil de quem abre (médico/direção → campo do médico; enfermeiro → campo do enfermeiro). A outra pessoa tem de ser preenchida à mão ou vem da avaliação anterior. |
| **O que se preenche** | Tipo (primeira avaliação/reavaliação), consentimento, cuidador, habitabilidade, morada, exequibilidade (terapêutica, MCDT, outras especialidades, dispositivos), estabilidade clínica, **decisão sim/não**, data prevista e tipo de transporte, motivos de recusa, observações. |
| **Comando** | `submeterAvaliacaoUHD` (validado também no servidor, incluindo se há vaga). |
| **Se for «sim» (admissão)** | Cria o episódio de internamento (ver passo 3). |
| **Se for «não» (recusa)** | O candidato fica «recusado», cria-se um registo de recusa com os motivos oficiais HFF. Pode ser reavaliado mais tarde. |
| **O que fica guardado** | `avaliacoes_uhd` (`RegistoAvaliacaoUHD`: respostas, quem avaliou, número mecanográfico, hora). Em recusa: `registos_recusa` + `recusa_motivos` (`RegistoRecusa`). |
| **O que o utilizador vê depois** | Mensagem de confirmação. Em recusa, o candidato passa para a vista de avaliados. Em admissão, o doente aparece em «Internados UHD». As avaliações ficam consultáveis no separador «Avaliação UHD» da janela do doente (em Internados). |

### Passo 3 — Admissão e transferência para casa

| | |
|---|---|
| **Ecrã** | Não há ecrã próprio: acontece no momento de submeter a avaliação com «sim». O doente passa a ser visível em **Internados UHD**, **Mapa e rotas** e **Mala e material**. |
| **Quem faz** | Clínico (o mesmo passo 2). |
| **O que o sistema faz sozinho** | Escolhe a equipa (a recomendada pelo ecrã, senão a primeira ativa), põe o doente no fim da rota dessa equipa, cria uma ficha de acesso à casa («ficha de sobrevivência») com valores por defeito, copia os sinais vitais do candidato, copia os procedimentos previstos e cria uma «prescrição» inicial com texto genérico («Plano admissão UHD (código)»). |
| **Valores por defeito que ninguém escolhe** | Dia de internamento 1; **previsão de alta 4 dias**; risco 3; estacionamento «Moderado»; campainha «Funcional»; animais «Sem registo»; código do prédio «Confirmar na 1ª visita»². |
| **Transferência para casa** | Só se grava a **data prevista** e o **tipo de transporte** (própria viatura, ambulância sentado/cadeira/maca, outro). Não há registo de que a transferência realmente aconteceu, nem da hora de chegada a casa, nem de quem a fez. |
| **Mudança de equipa/viatura** | `transferirDoenteEquipa` (ecrã Mapa e rotas): muda o doente de equipa e recalcula ETAs e mala. Isto é só uma mudança de rota, não é «transferência» clínica. |
| **O que fica guardado** | `episodios_uhd` (`EpisodioUHD`: doente, morada, equipa, diagnóstico, datas de admissão e alta prevista, estado, risco), `fichas_sobrevivencia`, `episodio_procedimentos`, `prescricoes` (versão 1), `notas_evolucao` (primeira nota «Admitido em UHD…»). |
| **O que o utilizador vê depois** | Mensagem «admitido em cama virtual UHD». Linha nova em Internados UHD. |

### Passo 4 — O dia a dia do internado

#### 4.1 Lista «Internados UHD» (`CamasCapacidadeView`)

Uma tabela por doente, por ordem de risco (1 = mais urgente), com filtros «Todos / Alertas / Alta».

| Coluna | O que mostra |
|---|---|
| Doente / diagnóstico | Nome, diagnóstico, freguesia, procedimentos, transporte e data de transferência. |
| Estado clínico | Estável, Alerta clínico, Reavaliar em 60 min, Alta prevista hoje, «No SU»; visita não programada pendente; atraso em cascata; visita concluída. |
| Sinais vitais | **Só o último valor**: PA, FC, SpO₂, temperatura. |
| Equipa / janela | Equipa e janela horária da prescrição. |
| Internamento | «Dia N» e «Alta em N dias» / «Alta hoje». |
| Ações | «Monitorizar (n)», «Avaliação UHD (n)», «Abrir no Terreno», «Ajustar prescrição». |

Acima da tabela aparecem os **alertas operacionais**: pedidos P2/P4, doentes no SU, alerta de trabalhador isolado (lone worker), divergências de prescrição.

**Quem faz:** clínico. **Janela do doente** (abre ao clicar em «Monitorizar»): cabeçalho com o doente e três separadores: **Novo registo** (formulário de monitorização), **Monitorizações** (histórico), **Avaliação UHD** (a avaliação de admissão).

#### 4.2 Visitas e rotas

| | |
|---|---|
| **Ecrã** | **Mapa e rotas** (`MapaRotasView`). |
| **O que faz** | Ativar/desativar equipas, otimizar rotas, subir/descer a paragem na rota, mudar o doente de equipa, resolver alerta «lone worker». |
| **Comandos** | `toggleEquipaAtiva`, `otimizarRotas`, `reordenarParagem`, `transferirDoenteEquipa`, `resolverLoneWorker`. |
| **O que fica guardado** | Posição na rota e visita do dia (`visitas`: chegada, saída, atraso), equipa do episódio. |
| **Nota** | Não existe o passo «decidir se o doente tem visita hoje». A visita existe porque o doente está na lista; a reunião da manhã não tem lugar na aplicação. |

#### 4.3 Mala e logística

| | |
|---|---|
| **Ecrã** | **Mala e material** (`MalaLogisticaView`). |
| **O que faz** | Lista de verificação da mala por equipa, gerada a partir dos procedimentos dos doentes da equipa; amostras biológicas (colhida → em transporte → entregue ao laboratório); equipamentos (em domicílio → recolhido → higienização → pronto). |
| **Comandos** | `toggleItemMala`, `entregarAmostraLab`, `avancarEstadoEquipamento`. |
| **O que fica guardado** | `mala_verificacoes`, `amostras_biologicas`, `equipamentos` (ligados ao episódio). |

#### 4.4 Modo Terreno (visita no telemóvel)

| | |
|---|---|
| **Ecrã** | **Modo Terreno** (`ModoTerrenoView`). Funciona também sem rede («Trabalhar sem rede», em «Opções do turno»), com fila de envio e sincronização. |
| **Quem faz** | Clínico, em visita ao domicílio. |
| **Passos no ecrã** | **1.** Chegada ao domicílio (check-in por GPS ou manual) e registo de atrasos. **2.** Sinais vitais, administração de terapêutica, colheita de sangue, nota de evolução rápida. **3.** Monitorização de visita (o mesmo formulário da lista). **4.** Concluir visita (check-out). |
| **Também mostra** | Ficha de acesso à casa (prédio, andar, campainha, estacionamento, animais, cuidador). |
| **Comandos** | `registarCheckIn`, `registarAtrasoCascata`, `registarSinaisVitais`, `registarAdministracao`, `registarColheitaSangue`, `registarMonitorizacaoVisita`, `registarCheckOut`, `sincronizarEventosTerreno`. |
| **O que fica guardado** | Cada ação gera um evento em `eventos_clinicos` (`EventoClinicoLog`, com tipo, hora, se foi criado offline, texto-resumo e os dados). Os sinais vitais vão também para `sinais_vitais`. A nota final do check-out vai para `notas_evolucao`. |
| **O que acontece com os sinais vitais** | O sistema classifica automaticamente: crítico → o doente passa a «Alerta clínico» e risco 1; desvio ligeiro → «Reavaliar em 60 min» e risco 1; normal → volta a «Estável»³. |

#### 4.5 Monitorização de visita e pedidos de visita não programada (P2/P4)

| | |
|---|---|
| **Ecrã** | Formulário `MonitorizacaoVisitaForm`, aberto na janela do doente (Internados) ou no passo 3 do Terreno. |
| **O que se preenche** | **Presencial** (programada/não programada, chegada, saída, tempo de deslocação, equipa) e/ou **Telefónica** (origem, data, hora, nível de prevenção P1–P4, equipa) + observações. A equipa é pré-preenchida pelo perfil: enfermeiro → linha de enfermagem; médico/direção → linha de medicina. |
| **Regra P2/P4** | Se a monitorização telefónica for **P2**, o sistema cria um pedido de visita não programada para um **enfermeiro especialista**. Se for **P4**, para um **médico**. Escolhe a equipa mais adequada e estima o tempo de deslocação. O doente passa a risco 1. |
| **Comandos** | `registarMonitorizacaoVisita` → pode criar um pedido. Depois, `agendarVisitaNaoProgramada` (acrescenta a visita à rota da equipa sugerida) ou `resolverPedidoNaoProgramado` («Marcar resolvido»). |
| **O que fica guardado** | `monitorizacoes_visita` (`RegistoMonitorizacaoVisita`, com autor e número mecanográfico) e `pedidos_visita_nao_programada` (`PedidoVisitaNaoProgramada`). |
| **O que o utilizador vê depois** | Alerta laranja/vermelho no topo de «Internados UHD», com os botões «Adicionar visita à rota» e «Marcar resolvido». Uma visita presencial «não programada» fecha automaticamente o pedido pendente. |

#### 4.6 Sinais vitais

Registam-se no Terreno (passo 2). No ecrã de Internados aparece só o **último valor** (ver lacunas). O candidato do SU também tem sinais vitais de entrada, usados na regra DGS.

#### 4.7 Prescrição

| | |
|---|---|
| **Onde se vê** | Internados: só a janela horária. Terreno: o texto da prescrição. |
| **Onde se altera** | Botão «Ajustar prescrição» em Internados (`alterarPrescricaoServidor`, qualquer clínico). **O comando acrescenta a expressão «(dose ajustada)» ao texto existente e sobe a versão.** Não se escolhe medicamento, dose ou via. |
| **O que fica guardado** | `prescricoes`: histórico das versões, com `atualizadoPor` e hora. É uma das poucas coisas com autor. |
| **Divergências** | Se uma administração registada no Terreno (offline) se baseou numa versão antiga da prescrição, gera-se um **conflito**, que o clínico resolve em Internados («manter servidor» ou «validar o terreno») com `resolverConflito`. |

#### 4.8 Notas

| | |
|---|---|
| **Onde se escrevem** | Terreno (nota de evolução rápida, com 4 frases-atalho; vira a «nota final» do check-out) e como efeito automático de alguns comandos (admissão, reavaliação, visita não programada). |
| **O que fica guardado** | `notas_evolucao`: **só texto, hora e ordem**. O autor, o tipo (médica/enfermagem) e a ligação à visita **não existem**. A hora vai dentro do próprio texto («14:32 · …»). |
| **Onde se leem** | **Em nenhum ecrã.** O campo é carregado para a aplicação, mas nenhum componente o mostra⁴. |

#### 4.9 Regresso ao SU

| | |
|---|---|
| **Como a app fica a saber** | O estado «alerta SU» só é criado pelo comando `simularRegressoSU`, que **só funciona em modo demonstração**. Em uso real, a app não deteta a entrada do doente no SU (não há tratamento de mensagens de admissão no SU para doentes já internados na UHD). A confirmar com a equipa de informática. |
| **Ecrã** | Internados UHD: alerta vermelho «Cancelar visita · Doente regressou ao Serviço de Urgência», botão **«Remover da Rota de Hoje»**. |
| **Comando** | `cancelarVisitaDoenteSU`. |
| **O que faz por baixo** | **Marca o episódio como «alta concluída»**. Não pede motivo, destino, hora nem autor⁵. |

### Passo 5 — Alta

| | |
|---|---|
| **Ecrã** | **Não existe.** |
| **Comando** | **Não existe um comando de alta.** O único caminho para `alta_concluida` é o `cancelarVisitaDoenteSU` descrito acima, pensado para «regresso ao SU». |
| **O que a app tem à volta da alta** | «Previsão de alta em N dias» e «Alta hoje» (calculado a partir de uma data prevista); filtro «Alta» em Internados; no Terreno, num dia de alta, obriga a confirmar a recolha do equipamento antes de concluir a visita. |
| **O que fica guardado** | Só `data_alta` (a data em que o estado passou a «alta concluída», atribuída pelo servidor) e `data_alta_prevista`. Não há destino, motivo, quem deu a alta, sumário clínico, ensino ao doente/cuidador, nem receção pelo médico de família. |
| **O que o utilizador vê depois** | O doente desaparece da lista de internados. A informação clínica fica na base de dados mas deixa de ser consultável (os episódios com alta são filtrados em todos os ecrãs). |
| **Impacto nas Métricas** | O separador Métricas conta como «altas», «dias de internamento» e «demora média» tudo o que tiver data de alta⁶. Como não há distinção entre alta clínica, regresso ao SU e remoção da rota, **estes números misturam situações diferentes**. |

---

## 3. Lacunas face às Fases 1 a 3 do plano

| # | Lacuna | O que acontece hoje | Fase do plano | Onde está no código |
|---|---|---|---|---|
| 1 | **Não há registo de alta** | Não há comando nem ecrã. O estado «alta concluída» só se atinge por «Remover da Rota de Hoje». Sem destino (domicílio, hospital, óbito, transferência), sem motivo, sem quem deu a alta. As Métricas contam altas sem as distinguir. | Fase 1 | `src/dominio/comandos/triagem.ts:353-368`; `server/db/esquema/episodios.ts:55-56`; `server/metricas/indicadores.ts:72-81`; `src/components/CamasCapacidadeView.tsx:200-212` |
| 2 | **Sinais vitais: só o último valor** | A base de dados **já guarda todos** os registos (tabela só de acrescentar). O modelo da aplicação e o ecrã só têm o último (`sinaisVitaisAtuais`). Não há gráfico nem tendência. No Terreno, o formulário abre com o último valor já preenchido. | Fase 1 | Histórico: `server/db/esquema/sinaisVitais.ts:13-37`. Só o último: `src/types/uhd.ts:310`; `src/components/CamasCapacidadeView.tsx:544-549`; `src/components/ModoTerrenoView.tsx:338-342` |
| 3 | **Notas sem autor nem tipo; nem sequer se leem** | Cada nota é uma linha de texto com a hora dentro do texto. Não se sabe quem a escreveu nem se é médica ou de enfermagem. Nenhum ecrã as mostra. A nota rápida do Terreno só é guardada se o utilizador **concluir a visita**. O tipo de evento `nota_evolucao` está previsto mas nunca é usado. | Fase 1 | `server/db/esquema/episodios.ts:129-141`; `src/types/uhd.ts:328` (`notasEvolucao: string[]`); `src/dominio/comandos/terreno.ts:398`; `src/types/uhd.ts:449` |
| 4 | **Sem plano de cuidados, objetivos ou critérios de alta** | Não existem campos para problemas ativos, objetivos do internamento nem critérios de alta. Só existe «previsão de alta em N dias», posta a 4 por defeito na admissão e que nenhum comando altera. A «prescrição» é texto livre + janela horária. | Fase 2 | `src/dominio/comandos/triagem.ts:243-247`; `src/dominio/comandos/gestao.ts:169-205`; `src/types/uhd.ts:285-292` |
| 5 | **Prescrição não editável de verdade** | «Ajustar prescrição» só acrescenta «(dose ajustada)». Não há autoria separada de médico/enfermeiro (qualquer clínico pode alterar a prescrição). | Fase 2 | `src/dominio/comandos/gestao.ts:170-179` |
| 6 | **Regresso ao SU não é detetado em uso real** | Só o comando de demonstração produz o estado «alerta SU». Depois, o único tratamento é «alta concluída». | Fase 1/2 | `src/dominio/comandos/triagem.ts:98-125` (`permitirDemo`); `src/dominio/comandos/permissoes.ts:14-16` |
| 7 | **Sem distinção médico/enfermeiro nas permissões** | Todos os comandos clínicos usam a mesma regra. A diferença é só de pré-preenchimento e do encaminhamento P2/P4. Se a alta ou a prescrição forem só do médico, é preciso criar essa regra. | Fase 1/2 | `src/dominio/comandos/permissoes.ts:4-11`; `src/engine/uhdAssessment.ts:235-236`; `src/engine/visitMonitoring.ts:221-225` |
| 8 | **Ficha do doente não existe** | A informação está dividida por ecrãs (ver secção 4). O único ecrã com «cabeçalho do doente» é a janela modal de Internados. | Fase 2 | `src/components/CamasCapacidadeView.tsx:626-645` |
| 9 | **Reunião da manhã não existe** | Não há ecrã nem registo de decisões (visita hoje sim/não, mudanças ao plano, alta hoje). A lista é ordenada por risco, mas não há «modo reunião». | Fase 3 | `src/components/CamasCapacidadeView.tsx:86-92` (ordenação por risco, sem passos); não há nenhum comando de plano do dia |
| 10 | **Valores por defeito escondidos** | Na admissão há valores postos «à pressa» (risco 3, previsão 4 dias, «Confirmar na 1ª visita»). Podem ser tomados por dados reais. | Fase 1/2 | `src/dominio/comandos/triagem.ts:243-263` |
| 11 | **Datas e horas em texto** | Muitas horas são guardadas como texto («Hoje 09:30», «Ontem 10:25») e não como data e hora reais. Isto complica a linha do tempo e a ordenação. | Fase 1/2 | `server/db/esquema/monitorizacoes.ts:19`, `server/db/esquema/sinaisVitais.ts:177-179` (comentário); `src/dominio/comandos/triagem.ts:206` |
| 12 | **Doente com mais de um internamento** | A tabela de doentes é única por processo, mas o episódio copia o processo trocando «HFF» por «UHD» no texto. Não é claro como se tratam readmissões. A confirmar. | Fase 2 | `server/db/esquema/doentes.ts:12-20`; `src/dominio/comandos/triagem.ts:238` |
| 13 | **Episódios com alta ficam invisíveis** | Todos os ecrãs filtram os episódios com alta. Não há forma de consultar um internamento já terminado (relatório, linha do tempo, resposta a um pedido). | Fase 2 | `src/components/CamasCapacidadeView.tsx:89`; `src/components/ModoTerrenoView.tsx:257` |
| 14 | **Eventos clínicos só visíveis na área de TI** | O registo de tudo o que aconteceu no Terreno só tem ecrã no Backoffice IT (últimos 10), que os clínicos não usam. | Fase 2 | `src/components/BackofficeITView.tsx:1155` |
| 15 | **Administrações e colheitas em texto livre** | A administração de terapêutica é uma frase («Terapêutica administrada: …»), sem ligação ao que foi prescrito. | Fase 2 | `src/dominio/comandos/terreno.ts:255-267`; `src/components/ModoTerrenoView.tsx:1069-1072` |

---

## 4. Com o que já dá para fazer uma linha do tempo do doente

Já se grava, **por doente/episódio**, com hora e (nalguns casos) autor:

| Acontecimento | Onde está guardado | Autor? | Hora? | Disponível no ecrã? |
|---|---|---|---|---|
| Avaliação de admissão / recusa | `avaliacoes_uhd`, `registos_recusa` | Sim (nome e n.º mecanográfico) | Texto | Sim (separador «Avaliação UHD») |
| Admissão (episódio criado) | `episodios_uhd` (`data_admissao`) | Parcial (colunas de auditoria no servidor) | Data | Só «Dia N» |
| Monitorizações (presencial/telefónica, P1–P4) | `monitorizacoes_visita` | Sim | Texto + datas internas | Sim (separador «Monitorizações») |
| Pedidos P2/P4 e o seu desfecho | `pedidos_visita_nao_programada` | Não | Texto | Só pendentes, como alerta |
| Sinais vitais (todos) | `sinais_vitais` | Não | Instante real | **Não** (só o último) |
| Chegada/saída e atrasos de cada visita | `visitas`, `eventos_clinicos` | Auditoria no servidor | Hora | Só «visita concluída hoje» |
| Administração de terapêutica, colheita de sangue, recolha de equipamento | `eventos_clinicos`, `amostras_biologicas`, `equipamentos` | Auditoria no servidor | Texto «HH:MM» | **Não** (só na área IT) |
| Mudanças de prescrição | `prescricoes` (todas as versões) | Sim (nome) | Texto | Não (só a atual) |
| Notas de evolução | `notas_evolucao` | **Não** | Texto dentro da nota | **Não** |
| Conflitos de prescrição e resolução | `conflitos_sync` | Não | Instante | Sim, como alerta |
| Alta | só `data_alta` | **Não** | Data | Não |

**O que falta para a linha do tempo ficar completa:** o registo de alta; o autor e o tipo das notas; a hora real (não em texto); a identificação de quem fez mudanças à prescrição (existe, mas só como nome); o regresso ao SU em uso real; qualquer registo de decisão da reunião.

---

## 5. Onde a informação de um doente está espalhada

Para ver «tudo» sobre um doente, hoje é preciso passar por vários separadores:

| O que se quer saber | Onde está | Ecrã |
|---|---|---|
| Quem é, diagnóstico, dia de internamento, previsão de alta | Lista de internados | Internados UHD |
| Sinais vitais atuais | Mesma lista (só o último) | Internados UHD |
| Como foi a avaliação de admissão e porque foi admitido | Janela do doente → separador «Avaliação UHD» | Internados UHD (janela) |
| O que se passou nas últimas visitas (monitorizações) | Janela do doente → separador «Monitorizações» | Internados UHD (janela) |
| Alertas P2/P4, regresso ao SU, conflitos de prescrição | Topo da lista | Internados UHD (topo) |
| Prescrição (texto) | Só no Terreno | Modo Terreno |
| Como chegar a casa, cuidador, animais, campainha | Só no Terreno | Modo Terreno |
| Sinais vitais anteriores | **Em lado nenhum** (só na base de dados) | — |
| Notas de evolução | **Em lado nenhum** (só na base de dados) | — |
| Que equipa o vê, em que ordem, a que horas, quanto tempo de viagem | Mapa e rotas | Mapa e rotas |
| Que material leva (mala), amostras e equipamentos em casa | Mala e material | Mala e material |
| Se o candidato original foi avaliado antes de ser admitido, e com que dados do SU | Radar SU (vista de avaliados) | Radar SU |
| Eventos de terreno (check-ins, administrações, atrasos) | Só na área IT | Backoffice IT |
| Quantos dias esteve internado, se teve alta | Só em agregados, não por doente | Métricas |

Em resumo: **sete ecrãs** (Radar SU, Internados, janela do doente, Mapa, Mala, Terreno, Backoffice IT) guardam uma parte da história de um mesmo doente. Dois tipos de informação (notas e histórico de sinais vitais) estão gravados mas **não são mostrados em nenhum sítio**.

---

## 6. O que fica por confirmar com a equipa (Fase 0)

- Se há alguma forma real de a app saber que um doente voltou ao SU (mensagem do hospital) ou se isso se faz à mão.
- O que a equipa faz, no dia a dia, quando um doente «sai» da lista: usa «Remover da Rota de Hoje» para dar alta? (Isto distorce as Métricas.)
- Se as notas de evolução que a equipa escreve no Terreno são lidas por alguém. Hoje não há onde as ler.
- Se um doente que volta a ser admitido (readmissão) é tratado como o mesmo doente ou como um novo.
- Onde se faz o registo clínico oficial e o que a app pode guardar (já previsto no plano).

---

## Notas e referências no código

¹ `src/dominio/comandos/permissoes.ts:4-11`. As exceções: política de elegibilidade (só direção com permissão), configuração IT e reposição de dados (só IT), comandos de demonstração (`permitirDemo`).
² `src/dominio/comandos/triagem.ts:243-263` (episódio novo) e `:266-273` (prescrição inicial).
³ `src/dominio/comandos/terreno.ts:199-250` (`registarSinaisVitais`), com a classificação em `classificarSinaisVitais`.
⁴ Pesquisa por `notasEvolucao` em `src/components/`: sem resultados. Escrita em `src/dominio/comandos/triagem.ts:230`, `terreno.ts:398`, `terreno.ts:570`.
⁵ `src/dominio/comandos/triagem.ts:353-368`, texto do botão em `src/components/CamasCapacidadeView.tsx:200-212`.
⁶ `server/metricas/indicadores.ts:72-81` e `server/estado/mapeadores/episodios.ts:49-52` (a `data_alta` é posta pelo servidor no dia em que o estado muda para «alta concluída»).

Ficheiros principais consultados: `src/types/uhd.ts`, `src/dominio/comandos/{triagem,rotas,terreno,gestao,permissoes}.ts`, `src/components/{RadarSUView,AvaliacaoUHDForm,CamasCapacidadeView,MapaRotasView,MalaLogisticaView,ModoTerrenoView,MonitorizacaoVisitaForm}.tsx`, `server/db/esquema/*.ts`, `server/metricas/indicadores.ts`, `src/App.tsx` (menu em `:1038-1062`).
