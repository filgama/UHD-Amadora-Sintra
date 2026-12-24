# Plano: o percurso do doente

**Estado: rascunho, para afinar. Nada disto está feito.**

## Para quem é

Médicos e enfermeiros do hospital. Não é para o doente nem para o cuidador.

Ao abrir um doente, têm de perceber em poucos segundos: quem é, de onde veio, o que já se passou, onde está agora e o que falta a seguir.

## O que a pesquisa mostrou

### As regras do SNS

Do modelo da ACSS para a hospitalização domiciliária (maio de 2020), ainda citado na circular 9/2025:

- **De onde vem o doente** é um indicador nacional, com cinco opções: urgência, internamento, consulta externa, hospital de dia e admissão direta.
- **Vindo do internamento**, o episódio do hospital fecha com destino «Hospitalização Domiciliária» e abre-se um novo. São dois episódios seguidos do mesmo doente.
- **Ida à urgência durante a hospitalização em casa:** fica dentro do mesmo episódio.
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
| **Cambridge** (HSJ Digital 2024) | Qualquer especialidade propõe um doente, com um pedido no processo clínico. Um enfermeiro fala com o doente antes de o aceitar. Se for à urgência, o internamento em casa fica em pausa e não fecha | Proposta formal, com autor e data. A «pausa» coincide com a regra da ACSS |
| **Royal Devon** (premiado em 2026, segundo o resumo da pesquisa) | Alguns doentes vão da urgência para casa sem passar por uma enfermaria. A equipa vê todos os doentes num só sistema | A entrada direta pela urgência |
| **Noroeste de Londres** (HSJ Digital 2026) | Um só modelo para vários hospitais, com registos partilhados | Só li resumos: a página do prémio não abriu |
| **Garcia de Orta** (Boas Práticas em Saúde, 2016) | Começou com 5 lugares e só doentes de Medicina, depois alargou à Cirurgia. Em cinco anos chegou aos 25 | Começar com poucos serviços e alargar |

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

Os números não são iguais em todo o lado. Em Coimbra, o internamento é a primeira porta. No despacho nacional sobre 2024, só 12% vieram da urgência, 48% dos cuidados primários, 20% da consulta e 20% do hospital de dia; esse texto não menciona o internamento. Falta saber como é na nossa unidade.

## O percurso que queremos ver

| Passo | Urgência | Internamento | Hoje na aplicação |
|---|---|---|---|
| 1. Entrada | Hora de chegada à urgência | Serviço e dia em que foi internado | Só a hora da urgência, sem o dia |
| 2. Proposta para a UHD | Quem propôs e quando | Igual | Não existe |
| 3. Avaliação | Admitido ou não, e porquê | Igual | Existe, mas o histórico não mostra o resultado |
| 4. Admissão | Dia da admissão | Igual | Existe |
| 5. Chegada a casa | Dia e hora | Igual | Só a data prevista |
| 6. Primeira visita | Dia e hora | Igual | Existe, mas sem destaque |
| 7. Em casa | Visitas, sinais, notas, idas ao hospital | Igual | Existe e está bem |
| 8. Alta | Dia, tipo e destino | Igual | Existe |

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

### C. A segunda porta: propor um doente internado
- Um formulário curto: identificação, serviço, quem propõe, diagnóstico, sinais vitais medidos e morada.
- Depois segue o mesmo caminho: mesma lista, mesmos critérios, mesmo consentimento, mesma avaliação.
- Um valor por medir fica por medir. Nunca se preenche com um valor suposto.
- O ecrã deixa de se poder chamar só «Radar SU», porque passa a ter as duas portas.
- **Pronto quando:** um doente do internamento chega a casa sem passar por uma urgência inventada.

### D. O percurso à vista
- Uma faixa no topo da ficha, com o que já aconteceu, onde está agora e o que falta:
  - `Urgência 22/12 → Avaliado → Admitido 23/12 → Em casa (por confirmar) → 1.ª visita → Alta`
  - `Medicina 18/12 → Avaliado → Admitido 23/12 → Em casa 23/12 → 1.ª visita → Alta`
- Um passo sem registo diz «por confirmar». Nunca aparece como feito.
- **Pronto quando:** se percebe onde está o doente sem abrir mais nada.

### E. Chegada a casa e primeira visita
- Um botão «Chegou a casa», com a hora.
- Mostrar o tempo desde a admissão até à primeira visita. A norma (ponto 8e) pede-a nas primeiras 24 horas.
- Começa só por informar, sem alarme.

### F. A história completa
- O resultado de cada avaliação, com o motivo quando não foi admitido e a justificação quando houve exceção médica.
- Os internamentos anteriores em casa, a um toque na ficha.

### G. Fechar o ciclo
- Marcar que o centro de saúde foi avisado, na admissão e na alta. A norma pede as duas coisas (pontos 8d e 8f).
- A aplicação só regista que foi feito. Não envia nada.

### H. Ida ao hospital e saída
- Quando o doente vai à urgência, perguntar o que aconteceu a seguir: voltou a casa (o internamento continua) ou ficou internado (fecha com transferência).
- Acrescentar a alta contra parecer médico.

### I. Preparar a continuidade desde o início
- Na ficha, uma linha «Depois da alta»: médico de família, ECCI, outra resposta da RNCCI, ou nada.
- Se for RNCCI: pedido feito ou por fazer, em que dia, e se já há vaga. A aplicação só regista. O pedido continua a ser feito pela EGA no GestCare.
- **Pronto quando:** na reunião da manhã se vê quem vai precisar da rede e ainda não tem pedido.

## O que não entra

- Medicação.
- Ligação automática ao SONHO, ao SClínico ou ao GestCare: depende do hospital e da SPMS.
- Qualquer mudança nos critérios ou nos limites clínicos.
- Um ecrã para o doente ou para o cuidador.

## O que falta decidir

| # | Pergunta | Parte | Sugestão |
|---|---|---|---|
| 1 | Quem regista o doente do internamento: a equipa da UHD ou o médico do serviço? | C | A equipa da UHD, porque os serviços não têm acesso à aplicação |
| 2 | Que serviços aparecem na lista? | B, C | Começar pelos que já mandam doentes, mais «Outro» |
| 3 | Que nome dar ao «Radar SU»? | C | «Candidatos» |
| 4 | Mostrar também os dias que já esteve no hospital? | B, D | Sim, à parte. O «Dia N» continua a contar desde a admissão na UHD, como na ACSS |
| 5 | As 24 horas contam desde a admissão ou desde a chegada a casa? | E | A norma diz «após a admissão». Confirmar com a equipa |
| 6 | Quem marca «Chegou a casa»? | E | Qualquer médico ou enfermeiro da UHD |

| 7 | O que já se regista hoje no SClínico sobre estes doentes? | Todas | Ver com a equipa, para não duplicar |
| 8 | Quem fala com a EGA, e quando? | I | Decidir na reunião da manhã, nos primeiros dias |

As perguntas 2, 4, 5, 7 e 8 devem ser confirmadas com a equipa clínica.

## Fontes

- [Modelo da ACSS, 2020](https://www.acss.min-saude.pt/wp-content/uploads/2020/07/Modelo-Acompanhamento-Hospitalizacao-Domiciliaria-SNS.pdf) e [circular 9/2025](https://www.acss.min-saude.pt/wp-content/uploads/2016/11/Circular_Normativa_2025.pdf)
- [Norma DGS 020/2018](https://normas.dgs.min-saude.pt/2018/12/20/hospitalizacao-domiciliaria-em-idade-adulta/)
- [Despacho 10401/2025](http://www.aenfermagemeasleis.pt/2025/09/03/designacao-da-coordenacao-da-hospitalizacao-domiciliaria-ao-incremento-da-respetiva-atividade-ao-desenvolvimento-das-unidades-de-hospitalizacao-domiciliaria-em-centros-de-responsabilidade-integrado/)
- [Números nacionais de 2024](https://foreveryoung.sapo.pt/alargada-hospitalizacao-domiciliaria-a-todos-os-hospitais-do-sns/)
- [SONHO e SClínico na ULS Amadora/Sintra](https://observador.pt/2026/06/26/uls-amadora-sintra-avisa-para-atrasos-no-atendimento-com-entrada-em-vigor-de-novos-sistemas-informaticos-a-partir-de-sabado/)
- [Esperas na RNCCI, ERS](https://www.ers.pt/media/pxwb3wym/rncci_2025_pub.pdf), [papel da EGA, ACSS](https://www.acss.min-saude.pt/2016/07/22/referenciacao/) (só o resumo) e [estudo de Lisboa Ocidental](https://revistas.rcaap.pt/referencia/article/download/37468/27513/178711)
- [Cambridge e Royal Devon](https://www.epicshare.org/share-and-learn/efficiency-and-satisfaction-with-hospital-at-home) (página do fabricante do sistema) e [Cambridge, 2023](https://blog.hettshow.co.uk/cambridge-university-hospitals-virtual-ward-lessons-from-the-first-500)
- [Noroeste de Londres](https://www.hsj.co.uk/news/hsj-digital-awards-2026-driving-virtual-wards-and-hospital-at-home-through-digital/7041632.article) (só o resumo)
- [Garcia de Orta](https://justnews.pt/noticias/hospitalizacao-domiciliaria-do-hgo-5-anos-a-inspirar-a-criacao-de-novas-unidades-em-portugal)
- [Congresso nacional de 2025](https://www.admedic.pt/uploads/programa_5-congresso-de-hospitalizacao-domicili-ria.pdf)
