# Melhoria do desenho da aplicação

Análise feita a 24 de dezembro de 2026, com a aplicação a correr com dados fictícios, em computador (1280 px), telemóvel (390 px), tema claro e escuro, e com os quatro perfis.

## O que se viu

**Impressão geral.** A aplicação é clara, sóbria e diz a verdade quando algo falha. O maior problema é a ordem: no telemóvel, o que a pessoa precisa primeiro (o doente, a visita seguinte) aparece depois de ferramentas e de resumos.

| Problema | Gravidade | O que fazer |
|---|---|---|
| Internados: um doente em «Alerta clínico» aparece abaixo de um «Reavaliar» | 🔴 | Dentro do mesmo nível de prioridade, alerta primeiro |
| Internados no telemóvel: o primeiro doente só aparece aos 1100 px | 🔴 | Lista primeiro; equipas depois |
| Terreno no telemóvel: 5400 px, com ferramentas antes das visitas | 🔴 | Visitas primeiro; ferramentas em «Opções do turno»; atalhos para cada etapa |
| Radar no telemóvel: ao escolher um doente, o detalhe fica fora do ecrã | 🔴 | Abrir o doente no lugar da lista, com «Voltar à lista» |
| Barra de baixo com 7 botões e um botão verde que os repete | 🟡 | 4 botões e «Mais»; retirar o botão verde |
| Cada doente tem 5 a 6 ações com o mesmo peso | 🟡 | «Ver ficha» e «Monitorizar»; o resto em «Mais ações» |
| O aviso «Bem-vindo» não desaparece | 🟡 | Avisos de informação saem sozinhos; erros ficam |
| Mapa: «Dentro da janela» quando se chega antes da hora | 🟡 | Dizer que chega antes e quanto espera |
| Critérios em consulta: dezenas de campos apagados | 🟡 | Texto simples, só de leitura |
| Textos de 10 e 11 px, texto esbatido com pouco contraste | 🟡 | Mínimo de 12 px e cor própria |
| Botões com menos de 44 px no telemóvel | 🟡 | 44 px em todos |
| No telemóvel nenhum ecrã tem título principal | 🟡 | Título do ecrã no cabeçalho |
| «visita(s)», «vaga(s) disponível(eis)», datas 2026-12-08, «Cloro-hexidina», «What-If», «Isócronas» | 🟢 | Plural certo, dia/mês/ano, palavras simples |

**Está bem e fica como está:** estados com ícone e texto (nunca só cor), linguagem da ficha e da reunião, tema escuro, campos por medir em branco, erros à vista.

## Etapas

Um commit por etapa. Cada uma é vista no browser em computador e telemóvel antes de fechar.

1. **Base e navegação** — tamanhos mínimos, contraste, avisos, barra de baixo, cabeçalho, plurais.
2. **Internados** — ordem, lista primeiro, ações principais, datas.
3. **Modo Terreno** — visitas primeiro, atalhos de etapa, opções do turno.
4. **Radar da urgência** — lista e doente em separado no telemóvel, o que falta preencher junto ao botão.
5. **Mapa, Mala, Critérios, Gestão, Métricas, Informática** — textos, contraste, só leitura, tabelas.

## Como se sabe que ficou bem

- Internados, telemóvel: primeiro doente visível sem deslizar (sem avisos ativos).
- Terreno, telemóvel: primeira visita visível sem deslizar.
- Nenhum botão com menos de 44 px de altura no telemóvel (exceto os do próprio mapa).
- Nenhum texto com menos de 12 px.
- Nenhuma falha automática de contraste e um título principal em cada ecrã.
- Nenhum ecrã desliza para o lado.
- Um erro continua à vista até ser fechado; nada do que se escreveu se perde.

## O que esta melhoria não muda

Limiares, critérios, permissões, textos com significado clínico por confirmar e a pontuação NEWS2 na ordenação. O desempate «alerta primeiro» usa o estado que a aplicação já calcula; os níveis continuam por confirmar (pergunta 10).

Não substitui o teste com profissionais nem em telemóveis reais.

## Resultado

As cinco etapas estão feitas. Medido a 390 px, com os mesmos dados fictícios:

| Ecrã | Altura antes | Altura depois | Botões abaixo de 44 px, antes → depois |
|---|---|---|---|
| Radar (lista) | 4854 | 1376 | 47 → 0 |
| Internados | 3961 | 3279 | 16 → 0 |
| Modo Terreno | 5389 | 5296 | 27 → 0 |
| Mapa | 1975 | 1755 | 43 → 17 (os do próprio mapa) |
| Critérios (consulta) | 4234 | 2999 | 72 → 0 |

- Textos com menos de 12 px: nenhum. Falhas automáticas de contraste e de títulos: nenhuma.
- A primeira visita do turno e o primeiro internado aparecem sem deslizar.
- Com o servidor a falhar, o erro continuava à vista ao fim de 12 segundos e os valores escritos mantinham-se.

**Fica por fazer.** O Modo Terreno continua comprido: os atalhos resolvem a navegação, mas encurtar o registo da visita mexe no que é obrigatório e precisa da equipa. Falta experimentar em telemóveis reais e com profissionais. Numa base já em uso, os critérios publicados mantêm os nomes antigos até se publicar uma nova versão.

### Acertos depois das cinco etapas

- **Mapa:** os marcadores que se tapavam afastam-se, com um traço até à morada certa. Só muda o desenho, não a localização guardada.
- **Métricas:** as tabelas abrem e fecham; no telemóvel só a primeira vem aberta (altura 6187 → cerca de 2570 px).
- **Ficha:** o que está por definir aparece numa só linha, com os nomes dos campos. Os limites ao tratamento e as alergias mantêm o aviso próprio.
- **Reunião:** saiu o «Cancelar» antes de começar.
