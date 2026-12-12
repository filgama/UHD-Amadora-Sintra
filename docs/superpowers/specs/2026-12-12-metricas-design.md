# Métricas da UHD — desenho

**Data:** 2026-12-12 · **Ramo:** `feat/metricas` (a partir de `feat/postgresql`)
**Referência:** ecrã Métricas da aplicação Formulários e Processos (Gitea `fgama/Formul-rios-e-Processos`,
`docs/superpowers/specs/2026-12-09-metricas-producao-design.md`).

## Porquê

As pessoas tiram hoje a estatística da UHD para Excel à mão. O Filipe quer que a vejam na aplicação, como já
acontece na aplicação de formulários, e que deixem o Excel manual. Quem mais usa estes números é a Gestão de Produção
e a Direção Clínica, que preenchem mapas mensais da hospitalização domiciliária (ACOMP_M_HDOM 1, 2 e 3:
referenciação, produção e visitas). Cada número aparece como valor do mês e acumulado do ano.

## Objetivo

Um ecrã **Métricas** na UHD com:
- escolha de ano e mês;
- os números da UHD no mês e no acumulado do ano;
- um botão **Exportar Excel** com o mês e o ano de janeiro a dezembro.

## Não-objetivos

- Não reproduzir o layout dos mapas oficiais. Os mapas não foram fornecidos: os indicadores abaixo partem dos dados
  que a UHD já guarda. Ajustar a lista aos mapas é um passo seguinte e barato, porque o cálculo está num só sítio.
- Não inventar dados que a aplicação não recolhe (por exemplo, destino da alta, óbitos, reinternamentos). Ficam
  listados como lacunas no fim.
- Não mudar as regras clínicas nem os formulários.

## Anti-objetivos (seria falhar)

- Mostrar ou exportar dados de doentes nas Métricas: nomes, n.º de processo, morada ou texto livre.
- Números calculados no browser sobre o estado todo, diferentes dos do Excel.

## Abordagens consideradas

1. **Indicadores fixos da UHD + tabelas por pergunta dos formulários (escolhida).** Os números da UHD
   (admissões, dias de internamento, visitas, não admissões) vivem em tabelas relacionais, não em respostas de
   formulário; calculam-se em SQL. Para a avaliação UHD e a monitorização de visitas junta-se o modelo genérico da
   aplicação de formulários (uma tabela por pergunta de escolha).
2. **Só o modelo genérico por formulário.** Mais barato, mas deixa de fora o essencial (internamento, visitas, altas).
3. **Enviar os dados para a aplicação de formulários e usar as Métricas de lá.** Duas aplicações a manter em
   sincronia e dados clínicos a circular entre elas. Rejeitada.

## Período e datas

- Mês escolhido = do dia 1 ao último dia, no fuso de Lisboa. Acumulado = de 1 de janeiro até ao fim do mês escolhido.
- Mês em curso: conta até hoje.
- Data que conta, por indicador, na tabela abaixo.

## Indicadores

Cada indicador tem valor do **mês**, valor **acumulado** e, no Excel, a série **janeiro a dezembro**.

### Referenciação
| Indicador | Como se conta |
|---|---|
| Doentes referenciados | `candidatos_su` criados no período (`criado_em`) |
| Admitidos | episódios com `data_admissao` no período |
| Não admitidos | `registos_recusa` criados no período |
| Não admitidos por motivo | uma linha por motivo do catálogo `motivos_incumprimento` (via `recusa_motivos`), linha «Sem motivo»; um registo pode ter vários motivos (nota, como na app de formulários) |
| Taxa de admissão | admitidos ÷ (admitidos + não admitidos), em % |

### Produção (internamento)
| Indicador | Como se conta |
|---|---|
| Altas | episódios com `data_alta` no período |
| Doentes tratados | doentes diferentes com episódio que se sobrepõe ao período |
| Dias de internamento | soma, por episódio, dos dias entre admissão e alta (ou fim do período) que caem no período; conta-se o dia da admissão e não o da alta |
| Demora média | média de (`data_alta` − `data_admissao`) das altas do período |
| Taxa de ocupação | dias de internamento ÷ (`CAPACIDADE_MAX_CAMAS` × dias do período), em % |
| Doentes internados no fim do período | episódios admitidos até ao fim do período e sem alta até lá |
| Por concelho | as mesmas contagens de admitidos e altas, por concelho da morada (Amadora, Sintra, Outro) |

### Visitas e monitorização
| Indicador | Como se conta |
|---|---|
| Visitas realizadas | `visitas` com `concluida = true` e `data` no período |
| Visitas por competência | as realizadas, pela competência necessária do episódio (médico, enfermeiro especialista, assistente social) |
| Visitas não programadas | `pedidos_visita_nao_programada` criados no período, por nível (P2, P4) |
| Monitorizações | `monitorizacoes_visita` criadas no período: presenciais, telefónicas |
| Níveis de prevenção | monitorizações do período por nível P1–P4 |
| Km poupados | soma de `indicadores_diarios.km_poupados` no período |

### Formulários
Para **Avaliação UHD** e **Monitorização de visita**: uma tabela por pergunta de escolha (rótulos tirados dos
esquemas em `shared/esquemaFormularios.ts`), com Registos e Doentes, no mês e no acumulado, e linha «Sem
resposta»; campos numéricos com soma e média. É o modelo da aplicação de formulários, aplicado a `dados jsonb`.

## Alteração ao modelo de dados

- **`episodios_uhd.data_alta` (date, nula).** Hoje a alta é só um estado (`alta_concluida`), sem data. Sem ela não
  há altas, demora média nem dias de internamento corretos. Preenche-se pelo comando que conclui a alta (data de
  Lisboa do momento). Migração: para os episódios já em `alta_concluida`, usar a data de `atualizado_em`.

## Ecrã

- Novo separador **Métricas**, ao lado de «Impacto & Gestão».
- Topo: **Ano** (últimos 6), **Mês**, botão **Exportar Excel**; a escolha fica guardada no browser.
- Uma linha de cartões (admitidos, altas, dias de internamento, taxa de ocupação), com o acumulado por baixo.
- Secções **Referenciação**, **Produção**, **Visitas e monitorização**: tabelas Indicador | Mês | Acumulado.
- Secção fechada **Formulários**, com as tabelas por pergunta.
- Visual da UHD (EDS), não o Carbon da aplicação de formulários.
- «Impacto & Gestão» fica como está (indicadores operacionais do dia).

## Excel

Nome: `UHD – Métricas – <mês> <ano>.xlsx`.
- **Folha «Mês»:** cabeçalho (mês, data e autor da extração), as secções do ecrã com Mês e Acumulado, notas.
- **Folha «Ano»:** cada indicador numa linha, colunas janeiro…dezembro e Total (percentagens e médias recalculadas
  sobre o ano, não somadas).
- **Folhas por formulário:** as tabelas por pergunta.
- Só números agregados. Cada extração fica na auditoria (`auditoria_acessos`, ação `exportar_metricas`, alvo
  `AAAA-MM`). Biblioteca: `write-excel-file`, a mesma da aplicação de formulários.

## API

- `GET /api/metricas?ano=&mes=` → JSON com todas as secções (mês, acumulado, série do ano).
- `GET /api/metricas.xlsx?ano=&mes=` → o ficheiro.
- Validação zod (ano 2000–2100, mês 1–12); cálculo no servidor, em SQL, numa só leitura consistente.

## Permissões

Métricas e Excel para `direcao_clinica`, `medico_uhd` e `enfermeiro_uhd` (só números agregados). `informatica_it`
não vê. Regra no servidor, como nos outros endpoints (default-deny).

## Testes

- Cálculo de cada indicador com dados conhecidos, incluindo: episódio que atravessa meses, alta no próprio dia,
  mês em curso, mudança de ano, recusa com vários motivos, fronteira de mês à meia-noite de Lisboa (hora de verão).
- A série janeiro–dezembro soma ao acumulado de dezembro nos indicadores de contagem.
- O Excel abre, tem as folhas e nenhum nome ou n.º de processo.
- Perfil IT recebe 403; a exportação fica na auditoria.

## Deixado ao implementador

Layout fino das tabelas, estilos do Excel, ordem das linhas dentro de cada secção.

## Lacunas (para quando houver os mapas)

- Destino da alta (domicílio, transferência para o hospital, óbito) e reinternamentos: a aplicação não os recolhe.
- Visitas médicas vs. de enfermagem por profissional: hoje só se sabe a competência do episódio.
- Códigos dos mapas oficiais em cada indicador.
