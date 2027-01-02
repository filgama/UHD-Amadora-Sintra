# Análise da aplicação e plano de melhorias

**Objetivo:** corrigir o que põe em risco o registo clínico, tirar da app o que é inventado e fazer dos «Internados UHD» o sítio onde a equipa trabalha.

**Ramo:** `feat/melhorias-ux`, a partir de `feat/internados-uhd` (974fbbb).

**Documento de base:** `docs/superpowers/specs/2026-12-14-centrar-no-doente-design.md` (a Tarefa 6 é a primeira parte da Fase 2).

**Como foi feita a análise:** todos os ecrãs clínicos e de gestão, a 1280 px e a 375 px, com dados fictícios, mais leitura do código. O Backoffice IT, o ecrã de entrada e o formulário de avaliação do Radar foram vistos sobretudo no código.

---

## 1. Análise

### Impressão geral

O aspeto é coerente e o circuito da alta está sólido. O maior problema não é visual: há botões que gravam informação clínica que ninguém escreveu e ecrãs que mostram números inventados. A maior oportunidade é a ficha do doente, que ainda não existe.

### Segurança clínica e verdade dos dados

| # | Problema | Gravidade | Correção |
|---|---|---|---|
| 1 | «Ajustar prescrição» acrescenta «(dose ajustada)» com um clique, sem formulário | 🔴 | Formulário com texto, janela e verificação da versão (T2) |
| 2 | Os sinais vitais no Modo Terreno abrem com a última leitura: gravar sem mexer repete valores antigos | 🔴 | Campos vazios; última leitura ao lado, só para consulta (T1) |
| 3 | Uma leitura antiga que chega tarde passa a ser a «atual» e muda o estado do doente | 🔴 | Vai para o histórico; a atual é a medida mais recentemente (T1) |
| 4 | Uma conclusão de visita feita ontem sem rede, enviada hoje, marca a visita de **hoje** como feita | 🔴 | Só altera a visita se for do próprio dia (T1) |
| 5 | Registar sinais vitais apaga o aviso «a caminho do hospital» | 🔴 | O estado `alerta_su` só sai pela alta (T1) |
| 6 | Concluir a visita sem nota grava «Visita concluída conforme plano de cuidados» em nome do profissional | 🔴 | Nota obrigatória (T3) |
| 7 | «Registar Colheita» grava sempre «Hemograma + PCR + Ionograma», refrigerado | 🔴 | Escolher as análises e a conservação (T3) |
| 8 | A chegada «por GPS» usa a distância do simulador | 🔴 | GPS do dispositivo; simulador só em modo de demonstração (T3) |
| 9 | O alerta de segurança da equipa nunca dispara: só existe nos dados de exemplo | 🔴 | Calcular a partir da chegada e do tempo previsto (T5) |
| 10 | «Guardar Rota» diz que guardou a rota no dispositivo e não guarda nada | 🔴 | Retirar o botão (T3) |
| 11 | Impacto & Gestão soma valores fixos (+148 dias, +312 km, 415 € − 168 €) | 🔴 | Só números que vêm dos registos (T4) |
| 12 | Nomes e moradas entram no mapa como HTML | 🔴 | Escapar o texto (T4) |
| 13 | O formulário aceita valores que a base de dados recusa (ex.: FC 10); sem rede, a recusa só aparece no envio | 🟡 | Os mesmos limites nos três sítios (T1) |
| 14 | O risco sobe para 1 num desvio e nunca desce | 🟡 | Volta a 3, o valor da admissão (T1) |
| 15 | A terapêutica confirma-se com um clique, sem mostrar o que se está a confirmar | 🟡 | Passo de confirmação com a prescrição à vista (T3) |
| 16 | A previsão de alta é sempre 4 dias e não se pode mudar; ultrapassada, mostra «Alta em -2d» | 🟡 | Editar na ficha; texto próprio quando passou (T5, T6) |
| 17 | «Hoje 09:30» fica gravado como texto e continua a dizer «Hoje» no dia seguinte | 🟡 | Gravar a data (T9) |
| 18 | Rotas e prescrição aceitam doentes já com alta | 🟡 | Recusar com «Este episódio já teve alta.» (T2, T9) |

### Usabilidade

| Problema | Gravidade | Correção |
|---|---|---|
| Não há ficha do doente: o nome não abre nada e a janela começa num formulário vazio | 🔴 | Ficha com resumo, notas e ações (T6) |
| Só se escreve uma nota ao concluir a visita | 🔴 | Escrever nota na ficha (T6) |
| Mudar de separador ou sair do Modo Terreno apaga o que se escreveu | 🔴 | Guardar rascunhos; avisar ao fechar (T3, T6) |
| António («Reavaliar 60m») aparece acima de Domingos («Alerta Clínico») | 🟡 | Ordenar por estado clínico (T5) |
| «Reavaliar 60m (09:20)» não diz que a hora já passou | 🟡 | «Reavaliação em atraso desde as 09:20» (T5) |
| A app abre no Radar SU e não nos doentes internados | 🟡 | Abrir em «Internados UHD» (T8) |
| Avisos sempre azuis, no topo da página, fora da vista | 🟡 | Avisos fixos, com cor por tipo; os de sucesso saem sozinhos (T8) |
| No telemóvel, Métricas e Gestão estão escondidas | 🟡 | «Mais» na barra de baixo (T8) |
| Uma equipa fica indisponível com um clique, mesmo com visitas | 🟡 | Pedir confirmação (T7) |

### Hierarquia visual

- **O que se vê primeiro** em «Internados UHD»: o botão verde «Reotimizar Rotas» e as três equipas. No telemóvel, a lista de doentes só começa a 686 px do topo. Não está certo: o ecrã é dos doentes.
- **Ações por doente:** cinco ligações de texto empilhadas, com 16 a 20 px, todas com o mesmo peso.
- **Correção:** a lista vem primeiro, as equipas depois; por doente, «Abrir ficha» e «Teve alta» (T7).

### Coerência

| Elemento | Problema | Correção |
|---|---|---|
| Vocabulário | «cama virtual», «EVV», «cascata», «geofence», «Command Center» | Linguagem da equipa (T9) |
| Bloquear ecrã | Botão repetido no topo e no menu | Só no topo (T8) |
| Tema | Ocupa o topo do menu, acima da navegação | Passa para o fundo (T8) |

### Acessibilidade

- **Contraste:** o texto de aviso (`#b89100` em `#fdf6dc`) tem 2,7:1; o mínimo é 4,5:1. É a cor de «Validar» e «Reavaliar 60m». 🔴 (T9)
- **Tamanho do texto:** a maior parte tem 12 px e há 11 px. 🟡 (T9)
- **Alvos de toque:** «Retirar diagnóstico» tem 14 px; as ações por doente, 16 a 20 px. 🟡 (T7, T9)
- **Teclado:** a janela do doente não fecha com Esc nem prende o foco. 🟡 (T6)
- **Telemóvel:** Critérios alarga a página para 402 px em 375 px. 🟡 (T9)

### O que funciona bem

- Os estados clínicos têm sempre texto e ícone, nunca só cor.
- A alta tem validação, confirmação e anulação.
- A fila sem rede repete o envio sem duplicar.
- Bloquear a sessão não perde os formulários abertos.
- Todos os campos vistos têm rótulo.

### Prioridades

1. **Nada é gravado sem alguém o ter escrito ou escolhido** (T1 a T4).
2. **O doente no centro:** ficha, notas e lista primeiro (T5 a T7).
3. **Ler e navegar melhor** (T8 e T9).

---

## 2. Regras para todas as tarefas

- Português europeu com acentos, no ecrã e nas mensagens.
- As regras ficam em funções puras em `src/dominio`, com testes; `src/dominio` não importa de `server/`.
- Um pedido já guardado na fila sem rede tem de continuar a ser aceite.
- Os testes escrevem-se antes do código. Um commit por tarefa.
- Só dados fictícios; a base `uhd` não é tocada.

## 3. Tarefas

### T1. Sinais vitais e visitas com a hora certa

**Ficheiros:** `src/dominio/vitaisUi.ts`, `src/dominio/visitaAtiva.ts`, `src/dominio/comandos/terreno.ts`, `src/types/uhd.ts`, `server/estado/mapeadores/{episodios,sinaisVitais}.ts`, `src/components/ModoTerrenoView.tsx`.

- [x] Limites iguais aos da base de dados: PAS 40–300, PAD 20–200, FC 20–250, SpO2 50–100, Temp 30–45. A mensagem indica o intervalo.
- [x] `rascunhoVisita` abre os cinco campos vazios; a última leitura aparece por cima, com a hora.
- [x] `EpisodioUHD.leiturasTardias?: SinaisVitais[]`: leituras a gravar só no histórico. Nunca vem do servidor.
- [x] Leitura com `medidoEm` anterior à atual: não muda valores, estado, risco nem reavaliação; fica em `leiturasTardias` e no registo de eventos.
- [x] A leitura atual lê-se por `medido_em desc nulls last, registado_em desc, ordem_insercao desc`.
- [x] `alerta_su` mantém-se com sinais vitais novos.
- [x] De um desvio para o normal, sem visita não programada pendente: risco 1 → 3.
- [x] Chegada, atraso e conclusão de um dia anterior (Lisboa): ficam o evento e a nota; a visita de hoje não muda.

### T2. Prescrição com formulário

**Ficheiros:** `src/dominio/comandos/gestao.ts`, `src/App.tsx`, ficha (T6).

- [x] Entrada: `{ episodioId, versaoBase, descricao, janelaInicio, janelaFim }`.
- [x] Recusar: texto vazio, nada alterado, início igual ou posterior ao fim, doente com alta, versão diferente da atual («A prescrição foi alterada por outra pessoa. Reveja-a antes de gravar.»).

### T3. Modo Terreno sem registos inventados

**Ficheiros:** `src/components/ModoTerrenoView.tsx`, `src/dominio/visitaAtiva.ts`, `src/dominio/comandos/terreno.ts`, `src/App.tsx`.

- [x] Concluir visita exige nota, no ecrã e no servidor.
- [x] Colheita: escolher análises (hemograma, PCR, ionograma, função renal, hemoculturas, outra) e se vai refrigerada.
- [x] Terapêutica: mostrar a prescrição e pedir confirmação.
- [x] Chegada fora da demonstração: ler o GPS; dentro do raio fica por GPS, fora ou sem GPS fica manual. `distanciaMetros` passa a opcional.
- [x] Simulador e distância ao hospital simulada só em modo de demonstração.
- [x] Retirar «Guardar Rota».
- [x] O rascunho de cada doente mantém-se ao mudar de doente ou de ecrã, até sair da sessão.

### T4. Números verdadeiros e mapa seguro

**Ficheiros:** `src/engine/clinicalOps.ts`, `src/components/GestaoImpactoView.tsx`, `src/dominio/html.ts` (novo), `src/components/MapaRotasView.tsx`.

- [x] Gestão mostra: internados e lotação, dias de internamento dos doentes atuais, percentagem de avaliados que foram admitidos, km poupados hoje. Sai a poupança em euros.
- [x] `escaparHtml(texto)` em todos os textos dos balões do mapa.

### T5. Ordem e alertas dos internados

**Ficheiros:** `src/dominio/internados.ts` (novo) e testes.

- [x] `ordenarInternados`: a caminho do hospital, alerta clínico, reavaliação em atraso, reavaliação marcada, visita não programada, restantes; depois risco, previsão de alta e nome.
- [x] `reavaliacaoEmAtraso(ep, agora)`: 60 min depois da medição; sem `medidoEm`, pela hora de hoje.
- [x] `equipaPorContactar(ep, agora)`: visita em curso há mais do dobro do previsto. Chegada limpa a marca; «Confirmar Equipa Segura» grava `false` e cala o aviso nessa visita.
- [x] `textoPrevisaoAlta`: «Alta hoje», «Alta amanhã», «Alta em N dias», «Previsão ultrapassada há N dias».

### T6. Ficha do doente

**Ficheiros:** `src/dominio/comandos/ficha.ts` (novo: `adicionarNota`, `alterarPrevisaoAlta`), `src/components/FichaDoente.tsx` (novo), `src/components/useJanelaModal.ts` (novo), `src/components/CamasCapacidadeView.tsx`.

- [x] `adicionarNota { episodioId, texto }`: 1 a 2000 caracteres, com autor e hora.
- [x] `alterarPrevisaoAlta { episodioId, data }`: de hoje a 90 dias.
- [x] A ficha abre no «Resumo»: estado, últimos sinais com hora, prescrição, previsão de alta, casa e cuidador, última nota.
- [x] Separadores: Resumo, Notas, Sinais vitais, Monitorizações, Avaliação UHD. O que está escrito mantém-se ao mudar de separador.
- [x] Fechar com texto por gravar pede confirmação. Esc fecha, Tab fica dentro, o foco volta ao botão que abriu.

### T7. Internados UHD: doentes primeiro

- [x] Ordem: alertas, lista, altas recentes, equipas.
- [x] Nome clicável; por doente, «Abrir ficha» e «Teve alta».
- [x] «Reotimizar rotas» deixa de ser o botão principal.
- [x] Tornar indisponível uma equipa com visitas pede confirmação.

### T8. Navegação e avisos

- [x] Perfis clínicos abrem em «Internados UHD», que passa a primeiro no menu. Sair do Modo Terreno volta ao ecrã anterior.
- [x] Avisos fixos, com tipo; sucesso e informação saem ao fim de 6 s, erros ficam.
- [x] No telemóvel: quatro ecrãs e «Mais».
- [x] Tema no fundo do menu; «Bloquear Ecrã» só no topo.

### T9. Leitura, linguagem e pormenores

- [x] Aviso em `#7a5f00` no tema claro (contraste mínimo 4,5:1).
- [x] Texto pequeno passa de 12 para 13 px; o de 11 px desaparece, exceto na barra do telemóvel.
- [x] Botões de ícone com 24 px no mínimo; Critérios sem deslocação horizontal a 375 px; filtros do Radar em duas colunas no telemóvel.
- [x] Data em vez de «Hoje» nos registos novos.
- [x] Rotas recusam doentes com alta; confirmar a localização de um candidato que não existe dá erro.
- [x] Trocar o jargão nos ecrãs clínicos.

## 4. Verificação

- `src`, `server`, `tsc` e `build` sem erros.
- Revisão independente do ramo inteiro.
- No browser, com dados fictícios, a 1280 e 375 px, nos dois temas: ficha e nota, prescrição, visita completa, leitura atrasada, reavaliação em atraso, fecho com texto por gravar.

## 5. Fica de fora

- Reunião da manhã, «O meu dia» e trabalho no terreno sem rede desde o arranque (Fases 3 a 5).
- Integração com o Mirth, adiada por decisão do utilizador.
- Por decidir com a equipa clínica: quem pode alterar a prescrição e registar a alta, unidade e limites da PCR, valores oficiais para calcular a poupança.

## Resultado (22/12/2026)

Feito, com estas diferenças face ao plano, vindas da revisão e do teste no browser:

- A confirmação da terapêutica fica presa à prescrição que se abriu; se mudar entretanto, avisa.
- Sinais vitais escritos há mais de uma hora e não gravados têm de ser confirmados.
- «Por enviar» conta só o que está no dispositivo; o que já chegou ao servidor deixa de aparecer como pendente.
- A temperatura aceita vírgula.
- Sair ou limpar o dispositivo avisa se houver texto ou valores por gravar.

Resolvido a 02/01/2027:

- O bloqueio de ecrã está no servidor (colunas próprias em `sessoes`): bloqueada, a sessão responde 423 e não dá dados,
  mesmo recarregando ou noutro separador. Cinco PIN errados passam a exigir a palavra-passe.
- Uma leitura que chega depois de outra mais recente é assinalada na ficha durante 24 h e no histórico.
- Com a ficha aberta, o Tab chega ao botão de fechar dos avisos; Esc no aviso fecha só o aviso.

Por resolver: o PIN do Modo Terreno é único para todos e está escrito no ecrã.
