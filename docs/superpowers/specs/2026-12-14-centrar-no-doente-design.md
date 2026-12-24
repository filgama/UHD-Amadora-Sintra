# Plano — centrar a aplicação no doente e na equipa clínica

Data: 2026-12-14 · Estado: **substituída** pelo [plano geral](../plans/2026-12-24-plano-geral-aplicacao.md). Guarda-se como história. A página «O meu dia» (fase 4) fica de fora, por sugestão do [plano do percurso](../plans/2026-12-24-percurso-do-doente.md)

## Porquê

A aplicação nasceu organizada por módulos: Radar SU, Internados, Mapa, Mala, Terreno, Critérios, Gestão e Métricas. Quem a usa todos os dias são os médicos e enfermeiros da UHD, e estes pensam em doentes e no seu dia de trabalho, não em módulos.

O momento central do dia é a **reunião da manhã**, que hoje é feita em papel. Se essa reunião passar para a aplicação, a equipa abre-a logo no início do dia. A lista de internados fica então sempre atualizada e o resto do dia (visitas, rotas, mala) parte do que se decidiu na reunião.

As boas práticas internacionais vão no mesmo sentido (NHS England, *Virtual wards operational framework*; DiMe; estudos de usabilidade de registos clínicos):
- a aplicação de uma unidade de hospitalização domiciliária é sobretudo a **camada de coordenação da equipa**;
- o dia gira à volta de uma **reunião diária** sobre a lista de doentes;
- os doentes aparecem **ordenados por risco**;
- a **alta é planeada** e a demora do internamento é acompanhada;
- a evolução de cada doente lê-se melhor numa **linha do tempo**.

## Objetivos

- A reunião da manhã faz-se na aplicação, sem papel.
- Cada doente tem uma ficha onde se vê, numa página, quem é, como está, o que se passou e o que fazer a seguir.
- O percurso do doente fecha: candidato no SU → avaliação → internado → alta.
- Cada perfil entra na aplicação e vê primeiro o seu dia.

## Não-objetivos

- Substituir o processo clínico oficial. A ficha é um resumo de coordenação; o registo legal continua no sistema do hospital (a confirmar, ver «Por confirmar»).
- Gerir o Serviço de Urgência. O Radar SU continua a servir só para identificar e avaliar candidatos à UHD.
- Os mapas oficiais ACOMP_M_HDOM (ficam para outro trabalho).

## Como fazer — abordagens consideradas

| Abordagem | O que ganha | O que custa |
|---|---|---|
| **A. Começar pela reunião da manhã** (recomendada) | Ataca o papel diário: a equipa passa a abrir a app todos os dias, e a ficha e a alta aparecem dentro da reunião. | Depende de conhecer bem a folha usada hoje. |
| B. Começar pela ficha do doente | Melhora já o trabalho em Internados UHD e serve de base à reunião. | Sem a reunião, a equipa continua a usar o papel e a app fica em segundo plano. |
| C. Reorganizar primeiro a navegação toda | Arruma a aplicação de uma vez. | Muda muita coisa sem resolver nenhum problema concreto da equipa. |

Recomendo a **A**. Como a reunião precisa da ficha e da alta, a ordem das fases fica a mesma; o que muda é que tudo é desenhado a pensar na reunião.

## Fases

Cada fase termina em algo que a equipa pode experimentar.

### Fase 0 — Conhecer o trabalho real (1–2 dias, sem código)
- Recolher a folha da reunião da manhã: em branco, ou um exemplo sem dados de doentes.
- Assistir a uma reunião, ou percorrê-la com um enfermeiro e um médico.
- Percorrer com a equipa o caminho de um doente, do SU até à alta.
- Confirmar onde se faz o registo clínico oficial (SClínico ou outro) e o que a app pode ou não guardar.
- **Resultado:** uma lista dos campos da reunião e das decisões que lá se tomam.

### Fase 1 — Fechar o ciclo do doente (base para tudo)
- **Registo de alta:** data, destino (domicílio, regresso ao hospital, óbito, transferência, …), motivo e quem deu a alta. As Métricas passam a usar este registo.
- **Histórico dos sinais vitais:** guardar cada registo, não só o último.
- **Notas com autor, data e tipo** (médica ou de enfermagem), em vez de texto solto.
- **Resultado:** os números de Produção nas Métricas passam a ser fiáveis e há dados para a linha do tempo.

### Fase 2 — Ficha do doente em «Internados UHD»
- Ao abrir um doente na lista, a ficha aparece ao lado da lista (no telemóvel, ocupa o ecrã inteiro).
- **Cabeçalho:** nome, idade, diagnóstico, dia de internamento, risco, equipa e alertas ativos.
- **Plano:** problemas ativos, objetivos do internamento, previsão de alta e critérios de alta.
- **O que se passou:** linha do tempo com a avaliação de admissão, visitas, monitorizações, sinais vitais, alertas P2/P4, alterações à prescrição, idas ao SU e notas.
- **Ações sem sair da ficha:** escrever nota, nova monitorização, agendar visita, dar alta.

### Fase 3 — Reunião da manhã na aplicação
- **Modo reunião:** percorre os internados por ordem de risco, um de cada vez, com a ficha resumida e os campos da folha de papel (definidos na Fase 0).
- **Para cada doente, decidir e registar:** visita hoje (sim/não, competência), mudanças ao plano, previsão de alta / alta hoje.
- **Também na reunião:** candidatos do Radar SU para hoje e vagas disponíveis.
- **No fim:** resumo da reunião, que pode ser impresso, e plano do dia, que alimenta as Rotas e a Mala.

### Fase 4 — Navegação por perfil
- **Página de entrada «O meu dia»** em vez de abrir sempre no Radar SU:
  - para o enfermeiro: as suas visitas, os alertas e os pedidos;
  - para o médico: os doentes a rever, as altas previstas e os candidatos a avaliar;
  - para a direção: a ocupação e as métricas.
- **Separadores de coordenação** (Critérios & Regras, Impacto & Gestão, Métricas) agrupados num menu «Coordenação», separados do trabalho clínico.

### Fase 5 — Terreno
- Rever com quem faz visitas o registo no telemóvel: menos campos, menos escrita, e funcionar sem rede.

## Por confirmar com a equipa

1. Os campos da folha da reunião da manhã.
2. Onde fica o registo clínico oficial e se a app pode guardar notas clínicas.
3. Quem dá a alta e que destinos de alta existem.
4. Se a reunião semanal multidisciplinar também deve estar na app.

## Já feito neste sentido

- «Camas Virtuais» passou a chamar-se «Internados UHD» (ramo `feat/internados-uhd`).
- As Métricas (PR #2) dão à direção a estatística sem Excel manual.
