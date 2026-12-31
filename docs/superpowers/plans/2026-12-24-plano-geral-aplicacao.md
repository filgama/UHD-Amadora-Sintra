# Plano geral: a aplicação da UHD Amadora-Sintra

Data: 2026-12-24 · Estado: em curso, ver a coluna «Como está» · **A medicação fica para um plano próprio**

Este é o plano do projeto inteiro. O pormenor da ficha, da reunião, do NEWS2 e dos indicadores está em [`2026-12-24-reuniao-ficha-e-seguimento.md`](2026-12-24-reuniao-ficha-e-seguimento.md) e continua a valer; só muda a ordem. O pormenor do percurso do doente, da proposta à alta, está em [`2026-12-24-percurso-do-doente.md`](2026-12-24-percurso-do-doente.md).

**Este documento manda na ordem.** Os outros dois dizem como se faz cada parte. As perguntas por responder estão todas em [`perguntas-por-confirmar.md`](../../fase-0/perguntas-por-confirmar.md).

## 1. Uma aplicação ou várias?

**Uma só aplicação para a equipa, com dois modos.** Mais tarde, talvez uma segunda para o doente.

| | Para quem | Onde | Quando |
|---|---|---|---|
| **UHD Hospital** | Médicos, enfermeiros, assistente social, coordenação | Computador, no browser | Já existe; melhora-se |
| **UHD Terreno** | Equipa em visita | Telemóvel, com ícone próprio e a funcionar sem rede | Fases 2 e 5 |
| **UHD Doente** | Doente e cuidador | Telemóvel | Só depois de tudo o resto, se a app do SNS não chegar |

Hospital e Terreno partilham o mesmo servidor, os mesmos dados e as mesmas regras clínicas. Duas aplicações separadas obrigavam a escrever cada regra duas vezes, e mais tarde ou mais cedo ficavam diferentes.

### App de loja ou página instalada?

| | Página instalada no telemóvel | App instalada (a mesma página dentro de uma app) |
|---|---|---|
| Aproveita o que está feito | Tudo | Quase tudo |
| Abre sem rede | Sim | Sim |
| Atualizar | Imediato | Nova versão a distribuir pelo hospital |
| Guardar dados de doentes | Proteção mais fraca: a chave fica ao alcance do browser | Chave guardada no cofre do próprio telemóvel |
| Envio com a app fechada | Não se pode contar com isso, sobretudo no iPhone | Possível, com limites do sistema |

**Proposta:** começar pela página instalada, **sem dados de doentes**. Só quando a proteção de dados autorizar guardar os doentes do dia é que se passa à app instalada, em telemóveis do hospital. Não se reescreve a aplicação de raiz.

## 2. Três coisas a resolver fora do código

Podem parar o projeto. Convém começá-las já, em paralelo com o trabalho na app.

### 2.1 Dispositivo médico

As orientações europeias dizem que um módulo que **gera alarmes a partir de parâmetros fisiológicos do doente é um dispositivo médico**. Guardar e mostrar valores, só por si, não é.

- **A app já gera esses alertas.** Não é um problema futuro do NEWS2.
- Um hospital pode fazer um dispositivo para uso próprio sem marcação CE, mas com condições: sistema de qualidade, documentação, declaração pública, não o ceder a outra entidade, e **justificar que não há no mercado um equivalente** que sirva.
- Essa exceção não cobre uma app que o doente use em casa.
- Se existir um produto com marcação CE que sirva, a justificação fica difícil. Por isso esta pergunta liga-se à seguinte.

**Primeiro passo:** a direção pedir parecer ao jurídico ou à qualidade do hospital, e ao Infarmed se for preciso. Isto é a minha leitura das orientações, não um parecer jurídico.

**Se a resposta demorar:** a app continua em testes com doentes inventados. Nenhum alerta é usado com doentes reais.

### 2.2 Comprar ou construir

Já existe pelo menos um produto português parecido, em Cascais. Antes de investir nas fases 5 e 6:

1. Falar com a equipa de Cascais e pedir uma demonstração.
2. Pôr a mesma lista de necessidades a quem vende e à nossa app.
3. Perguntar se tem marcação CE, quanto custa, e se os dados ficam no hospital.

As fases 0 a 3 valem a pena em qualquer caso: definem o que a equipa precisa e servem de caderno de encargos.

### 2.3 Proteção de dados e segurança

- Avaliação de impacto com o encarregado de proteção de dados do hospital, **antes** de qualquer doente real.
- Decisão sobre o que a app pode guardar, durante quanto tempo e em que telemóveis.
- Onde fica alojada, quem faz cópias de segurança, quem responde a uma avaria às 3 da manhã.

## 3. As fases

| Fase | Resultado | Pode começar | Precisa de outros | Como está |
|---|---|---|---|---|
| 0. Base segura | A app não perde, não inventa e não esconde nada | Já | Clínico, em alguns pontos | Programada. Limites e prioridades por confirmar |
| 1. Esboço | A equipa experimenta a ficha, a reunião e o terreno | Já | Uma sessão com a equipa | O modo de treino substitui o esboço. **Falta a sessão** |
| 2. Terreno sem rede, primeiro passo | Abre e regista sem rede, sem guardar a lista de doentes | Já | Um telemóvel para testar | Programada. Falta testar em telemóveis reais |
| 3. Ficha, plano se piorar e reunião | O dia da equipa na app | Depois da 1 | Médico, para as regras | Programada. Falta a semana de reuniões e a aprovação das regras |
| Percurso do doente (P1 a P5) | Três avaliações, uma decisão, e o caminho do doente à vista | Depois da 3 | Equipa clínica e assistentes sociais | Plano a ser afinado. Nada programado |
| 4. Pronta para dados reais | Entradas do hospital, segurança, cópias | Pedidos já | Informática, proteção de dados | Preparada do nosso lado. Falta quase tudo o que depende do hospital |
| 5. Terreno sem rede, completo | Os doentes do dia no telemóvel, protegidos | Depois da 4 | Autorização para guardar dados | Por começar |
| 6. Piloto com doentes reais | Uma equipa, poucos doentes, papel em paralelo | Depois da 3, da 4 e, como sugestão, de P1 a P3 | Direção, 2.1 e 2.3 resolvidos | Por começar |
| 7. NEWS2 e indicadores | Gravidade e resultados da unidade | Só mostrar: depois da 3 | Médico, direção | Mostra a pontuação e os indicadores, sem criar alertas. Falta definir «elegível» |
| 8. Ligações para fora | Processo do hospital, aparelhos, transportes | Depois da 6 | Informática, SPMS | Por começar |
| 9. Doente e cuidador | Contacto e medições a partir de casa | Depois da 8 | Tudo o anterior | Por começar |

**Não ponho datas porque o ritmo depende das respostas de terceiros,** não da programação. As fases 0, 1 e 2 não dependem de quase ninguém.

A fase 5 não trava o piloto: este pode começar com a versão da fase 2 e a folha em papel como reserva.

---

### Fase 0: base segura

1. **Juntar o PR #7:** registos perdidos ou repetidos, PIN, consentimento futuro.
2. **Corrigir o que ficou da revisão do código,** pela ordem abaixo. Cada ponto confirma-se primeiro no código atual, porque alguns podem ter ficado resolvidos pelo caminho.

| Grupo | O que se corrige | Confirmação clínica |
|---|---|---|
| A. Doente em risco mal mostrado | Admitido com sinais críticos aparece «Estável»; prioridade que fica em 1 para sempre; ninguém avisado quando passa a hora de reavaliar; alerta de segurança da equipa que não dispara | Níveis de prioridade |
| B. Dados que ninguém escreveu | Consentimento com a data de hoje; respostas «Sim» já postas; alta em 4 dias; chegada «por GPS» sem ler o GPS; domicílio com dados supostos; números inventados em «Impacto & Gestão» | Não |
| C. Quem pode o quê | Informática recebe dados clínicos; avaliação em nome de outro; enfermagem admite com análise em falta; ajuste de prescrição com um clique | Análise em falta |
| D. Trabalho que se perde | Formulário que salta de doente ou é apagado pela avaliação de um colega | Não |
| E. Rotas, mala e servidor | Equipa indisponível tira doentes da rota; visitas feitas redistribuídas; mala «pronta» com quantidade a menos; servidor que cai com a base de dados | Não |

O «Ajustar prescrição» é medicação: nesta fase **desliga-se**, não se melhora.

**Pronto quando:** cada ponto tiver um teste que falhava antes e passa depois.

---

### Fase 1: esboço

Uma página clicável, com doentes inventados, com três percursos:

- o médico abre a ficha de um doente que não conhece;
- a equipa faz a reunião da manhã;
- o enfermeiro faz uma visita no telemóvel, com a rede a falhar a meio.

Mostra-se a um médico e a dois enfermeiros. Mede-se quanto demora cada percurso e anota-se onde hesitam.

**Pronto quando:** a equipa disser o que falta e o que está a mais.

---

### Fase 2: terreno sem rede, primeiro passo

**Hoje:** a app só funciona sem rede com a página já aberta. Se for fechada ou recarregada, não abre.

**O que a equipa passa a ver**
- Ícone «UHD Terreno» no telemóvel, que abre mesmo sem rede.
- Um indicador discreto e sempre visível: «Sem rede · 3 por enviar», com a lista ao carregar.
- **Um alerta clínico por enviar não é discreto:** aviso vermelho com o número da Coordenação para ligar.
- Se abrir sem rede, vê o que tem por enviar e um registo de emergência com o número do processo, sinais vitais e nota. A lista de doentes não aparece, e a app explica porquê.

**Regras**
- Um registo de emergência nunca é associado sozinho a um doente. Com rede, a pessoa confirma nome e processo antes de o gravar na ficha.
- Uma atualização da app nunca apaga nem impede o envio do que está na fila.
- Só depois de o servidor confirmar é que um registo sai da fila.
- Fechar a app não perde o que está a meio de ser escrito.

**Como se faz**
- Ficheiros da app guardados no telemóvel; **as respostas do servidor nunca são guardadas**. Tipos de letra passam para dentro da app.
- A fila passa de `localStorage` para uma base de dados do browser, mais segura contra falhas, com passagem dos registos já em espera.
- A fila atual já guarda dados de doentes sem cifra, como a regra 7 permite. Nesta fase passa a cifrada; o PIN não chega como única proteção, porque é curto. Isto reduz o risco, não o elimina.
- Pede-se ao sistema para não apagar os dados. No iPhone, isso só é provável com a app no ecrã principal, por isso a instalação é obrigatória para quem vai ao terreno.

**Divide-se em três PR:** (1) abrir sem rede e indicador; (2) nova fila; (3) registo de emergência.

**Pronto quando:** num Android e num iPhone reais, em modo avião, se fechar e reabrir a app, registar, reiniciar o telemóvel, voltar a rede, e tudo chegar **uma só vez**.

---

### Fase 3: ficha, plano se piorar e reunião

É o que está nas etapas 1, 2 e 3 do plano detalhado, por esta ordem. Regras principais:

- alergias começam em «por confirmar», nunca em «não tem»;
- só um médico altera os limites ao tratamento;
- sem decisão na reunião, o doente **fica** na rota;
- nada se apaga: cada alteração guarda quem, quando e o que estava antes.

**Acrescenta-se um item, inspirado em Cascais: pedido de transporte.** Num doente, pede-se o transporte (motivo, destino, urgência, tipo) e segue-se o estado: pedido, confirmado, a caminho, concluído. Nesta fase é um registo da equipa; **não chama ninguém**, e o ecrã diz isso e mostra o número. Numa emergência a indicação é ligar 112.

**Pronto quando:** a equipa fizer uma semana de reuniões na app, com dados fictícios, sem recorrer à folha.

---

### Percurso do doente (P1 a P5)

É o que está no [plano do percurso](2026-12-24-percurso-do-doente.md): de onde vem o doente, as avaliações médica, de enfermagem e social, a decisão da equipa, a chegada a casa, a alta e a ida ao hospital.

- Assenta na ficha, na reunião, nas tarefas e no transporte da fase 3. Não cria uma segunda versão de nenhum deles.
- Traz um perfil novo, o da assistente social. Entra na aprovação de «Quem vê o quê», na fase 4.
- **Sugestão:** P1 a P3 antes do piloto; P4 e P5 podem vir durante.

---

### Fase 4: pronta para dados reais

| Peça | O que se faz | Quem ajuda |
|---|---|---|
| **Entrar na app** | Contas do hospital, com segundo fator se o hospital o usar. Saem os utilizadores de demonstração e o «Acesso Rápido» | Informática |
| **Quem vê o quê** | Perfis ligados aos grupos do hospital; Informática sem dados clínicos | Direção |
| **Ligação segura** | Endereço próprio com HTTPS; base de dados fechada ao exterior; limite de tentativas de entrada | Informática |
| **Mapa** | Hoje pede imagens a um serviço externo, que fica a saber que zonas se consultam. Decidir se é aceitável | Proteção de dados |
| **Cópias de segurança** | Automáticas, cifradas, noutro local. **Restauro ensaiado**, com o tempo medido | Informática |
| **Vigilância** | Aviso quando o servidor cai ou uma fila não esvazia, sem dados de doentes nas mensagens | Informática |
| **Dois ambientes** | Um de treino, com cor diferente e doentes inventados, e um real. Nunca se misturam | |
| **Plano B** | Folha em papel para quando a app não funciona, e como passar depois os registos | Equipa |
| **Teste de segurança** | Feito por alguém de fora | Hospital |

**Pronto quando:** todas as linhas estiverem assinadas por quem responde por elas.

---

### Fase 5: terreno sem rede, completo

Só com autorização escrita da proteção de dados, porque **muda a regra 7** do projeto. Se for recusada, fica-se pela fase 2 e pela folha.

**O que a equipa passa a ver**
- Antes de sair, «Preparar turno» leva os doentes da rota do dia. Diz «Pronto para sair sem rede» ou o que falta.
- Em casa do doente, sem rede, vê ficha resumida, alergias, plano se piorar e últimos sinais, com a hora de quando foram carregados.
- No fim, «Terminar turno» apaga tudo, depois de confirmar que nada está por enviar.

**Regras**
- Só os doentes da rota, e só o necessário para a visita.
- Cifrado, com a chave no cofre do telemóvel. Só em telemóveis geridos pelo hospital, que se podem apagar à distância.
- Os dados caducam sozinhos no fim do turno, mesmo sem rede. **Os registos por enviar não caducam:** ficam cifrados até o servidor os confirmar.
- Informação antiga nunca parece atual: mostra sempre a idade.
- Ao apagar um telemóvel à distância, perde-se o que lá estiver por enviar. A coordenação tem de saber quais os registos em falta.

**Quando dois registos chocam**

| Tipo | O que acontece |
|---|---|
| Sinais vitais | Guardam-se todos; mostra-se o de **medição** mais recente, não o último a chegar |
| Notas | Guardam-se todas |
| Plano, alergias, decisões | Quem chega em segundo é avisado e escolhe; não se substitui sozinho |
| Nome, processo, morada | Vale o que está no servidor |
| Alta dada entretanto | A visita guarda-se no histórico e avisa a equipa |

**Pronto quando:** uma equipa fizer uma rota fictícia inteira em modo avião, com dois telemóveis a alterar o mesmo doente, sem perder nem duplicar nada.

---

### Fase 6: piloto com doentes reais

1. **Ensaio:** duas semanas com doentes inventados e a equipa toda.
2. **Início pequeno:** uma equipa, 3 a 5 doentes, com a folha em papel em paralelo.
3. **Conferir todos os dias:** comparar app e papel. Qualquer diferença é investigada no próprio dia.
4. **Alargar** só quando os critérios abaixo se cumprirem.
5. **Largar o papel** é decisão da direção clínica, não da app.

| Mede-se | Para alargar |
|---|---|
| Registos perdidos ou no doente errado | Zero |
| Alertas que chegaram tarde ou não chegaram | Zero |
| Tempo para registar uma visita | Não pior do que no papel |
| Reunião da manhã | Não mais longa do que hoje |
| O que se escreve duas vezes | Lista feita e decisão tomada sobre cada item |

**Para-se de imediato** se um registo ficar no doente errado, um alerta não chegar ou houver acesso indevido. Volta-se ao papel e só se retoma com autorização da direção clínica.

Os números 3 a 5 doentes e duas semanas são a minha proposta; a direção clínica decide.

---

### Fase 7: NEWS2 e indicadores

É o que está nas etapas 4 e 5 do plano detalhado. O NEWS2 começa só por ser mostrado; ordenar doentes ou criar alertas depende da resposta a 2.1 e da aprovação de um médico. Mostrar uma pontuação calculada também entra nessa pergunta.

---

### Fase 8: ligações para fora

**Um serviço intermédio** fica entre a app e o hospital: traduz os dados e isola a app das mudanças nos sistemas antigos. Faz-se por passos, do menos arriscado para o mais arriscado:

1. **Ler a identidade** do doente pelo número do processo, e uma pessoa confirma.
2. **Receber admissões e altas** do hospital.
3. **Receber análises,** com unidade e hora. Uma unidade desconhecida é recusada, nunca adivinhada.
4. **Enviar** o resumo da visita ao processo clínico, se o hospital aceitar.
5. **Transportes:** ligar o pedido à central.
6. **Aparelhos em casa,** só com resposta garantida fora de horas.

**Primeiro passo:** perguntar à informática que sistema é, o que permite ler e escrever, e se há ambiente de testes.

---

### Fase 9: doente e cuidador

Só se a app do SNS não chegar. Precisa de forma segura de o doente entrar, de quem responda às mensagens e de resolver 2.1: a exceção para uso interno do hospital não cobre este caso.

---

## 4. O que não entra

- **Medicação:** plano próprio, com médico e farmácia.
- Substituir o SClínico: a app complementa-o.
- Seguir a localização das equipas durante o dia.
- Decisões clínicas automáticas: a app avisa, uma pessoa decide.

## 5. Quem precisa de fazer o quê

| Quem | O que preciso | Urgência |
|---|---|---|
| **Tu** | Juntar o PR #7; escolher quem vê o esboço; ceder a folha da reunião em branco | Já |
| **Direção clínica** | O que a app pode guardar; dispositivo médico; comprar ou construir | Já, porque demora |
| **Encarregado de proteção de dados** | Iniciar a avaliação de impacto | Já, porque demora |
| **Informática** | Contas do hospital, alojamento, que sistema clínico é usado, telemóveis | Já, porque demora |
| **Médico da UHD** | Prioridades, plano se piorar, NEWS2 | Fases 0 e 3 |
| **Enfermeiros da UHD** | Testar esboço e telemóvel; rever a avaliação de enfermagem | Fases 1 e 2, e P2 |
| **Assistentes sociais** | O que perguntar na avaliação social; como funciona a chamada à noite e ao fim de semana | P2 |

## 6. Como trabalhamos

- Cada alteração vai num PR pequeno, com testes, e só se junta com a tua autorização.
- Em cada PR digo em linguagem simples o que muda, o que pode correr mal e o que ficou por testar.
- As regras clínicas são aprovadas por um clínico antes de entrarem.
- As oito regras do `CLAUDE.md` mantêm-se. Só a 7 pode mudar, na fase 5, com autorização.

## 7. Maiores riscos

| Risco | O que se faz |
|---|---|
| A app ser considerada dispositivo médico a meio do caminho | Pedir parecer já (2.1); doentes reais só depois |
| Escrever tudo duas vezes | Campos curtos; ligação ao processo do hospital logo a seguir ao piloto |
| Telemóvel perdido | Fase 2 cifra a fila; fase 5 só em telemóveis geridos |
| Informação antiga parecer atual | Hora sempre visível |
| O projeto depender de uma pessoa | Documentação simples; a informática do hospital conhece a app desde a fase 4 |
| Um produto comprado servir melhor | Demonstração antes das fases 5 e 6 |

## 8. Fontes

- [Comissão Europeia, MDCG 2019-11 rev. 1, 2025](https://health.ec.europa.eu/document/download/b45335c5-1679-4c71-a91c-fc7a4d37f12b_en?filename=mdcg_2019_11_en.pdf): software como dispositivo médico, alarmes e telemedicina. Lidas as secções citadas.
- [Comissão Europeia, MDCG 2023-1](https://health.ec.europa.eu/system/files/2023-01/mdcg_2023-1_en.pdf): dispositivos feitos por hospitais. Lidas as secções citadas.
- [WebKit, armazenamento no iPhone](https://webkit.org/blog/14403/updates-to-storage-policy/): lido em parte.
- CODEBOYS, app da UHD de Cascais: [caso](https://www.codeboys.pt/casos-estudo/uhd-cascais) e [artigo técnico](https://www.codeboys.pt/blog/uhd-cascais-offline-first). Página da própria empresa, sem confirmação independente.
- A obrigação da avaliação de impacto vem de resumos de pesquisa; não abri o texto da CNPD. O encarregado de proteção de dados confirma.
- Há propostas europeias para alterar as regras dos dispositivos médicos. Confirmar a versão em vigor quando se pedir o parecer.
- As fontes clínicas estão no plano detalhado.
