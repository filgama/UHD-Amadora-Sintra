# Plano: o percurso do doente

**Estado: rascunho, para afinar. Nada disto está feito.**

## Para quem é

Médicos e enfermeiros do hospital. Não é para o doente nem para o cuidador.

Ao abrir um doente, têm de perceber em poucos segundos: quem é, de onde veio, o que já se passou, onde está agora e o que falta a seguir.

## As portas de entrada

1. **Urgência.** A principal.
2. **Internamento.** O doente já está internado no hospital e faz o resto do internamento em casa.
3. **Outras.** Raras. A norma da DGS 020/2018 (ponto 8a) aceita doentes de qualquer serviço do hospital.

Hoje a aplicação só tem a primeira. Não há forma de registar um doente que venha do internamento.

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
- Guardar a porta de entrada, o serviço, quem propôs, o dia e a hora.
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

## O que não entra

- Medicação.
- Ligação automática ao sistema do internamento: depende do hospital.
- Qualquer mudança nos critérios ou nos limites clínicos.
- Um ecrã para o doente ou para o cuidador.

## O que falta decidir

| # | Pergunta | Parte | Sugestão |
|---|---|---|---|
| 1 | Quem regista o doente do internamento: a equipa da UHD ou o médico do serviço? | C | A equipa da UHD, porque os serviços não têm acesso à aplicação |
| 2 | Que serviços aparecem na lista? | B, C | Medicina, Cirurgia, Ortopedia e «Outro», a confirmar |
| 3 | Que nome dar ao «Radar SU»? | C | «Candidatos» |
| 4 | O «Dia N» conta só os dias em casa, ou também os do hospital? | B, D | Mostrar os dois, separados |
| 5 | As 24 horas contam desde a admissão ou desde a chegada a casa? | E | A norma diz «após a admissão». Confirmar com a equipa |
| 6 | Quem marca «Chegou a casa»? | E | Qualquer médico ou enfermeiro da UHD |

As perguntas 2, 4 e 5 devem ser confirmadas com a equipa clínica.
