# Modelo para captar os campos da folha da reunião da manhã

Fase 0 · «Conhecer o trabalho real»

**Como usar.** Com a folha em papel à frente, preencher uma linha por cada coluna, quadrado ou campo da folha, **pela ordem em que aparecem**. As linhas já preenchidas são **hipóteses** sobre campos prováveis, todas marcadas «a confirmar». Confirmar, corrigir ou riscar cada uma com a equipa. Acrescentar o que a folha tiver e não estiver aqui.

**Regras:**
- Os exemplos são **inventados**. Nunca copiar dados de doentes reais para este documento.
- A coluna «Já existe na aplicação?» foi preenchida depois de ler `src/types/uhd.ts` e `src/components/CamasCapacidadeView.tsx` (ver notas no fim). Não depende da folha.
- Estado: **a confirmar** (hipótese minha) · **confirmado** (a equipa disse ou a folha mostra) · **não existe na folha** (riscar).

**Dados da folha**

| Pergunta | Resposta |
|---|---|
| Nome ou título da folha | |
| Quem a desenha / quem a mantém | |
| Uma folha por dia ou por doente? | |
| Quantas linhas (doentes) cabem? | |
| Onde fica depois da reunião (arquivada, deitada fora, outro)? | |
| Foi observada em (data) por | |

## 1. Campos prováveis (a confirmar)

| # | Campo | Quem preenche | Quando | Exemplo (inventado) | Já existe na aplicação? | Estado |
|---|---|---|---|---|---|---|
| 1 | Data da reunião | | | 14/12/2026 | Não (não há conceito de reunião) | a confirmar |
| 2 | Cama / n.º de ordem | | | Cama 7 | Parcial: há `ordemNaRota`; não há n.º de cama | a confirmar |
| 3 | Identificação do doente (nome ou iniciais, n.º de processo) | | | «J. M.», processo fictício | Sim: `nome`, `processo` | a confirmar |
| 4 | Idade / sexo | | | 78 / F | Sim: `idade`, `sexo` | a confirmar |
| 5 | Diagnóstico principal | | | Pneumonia | Sim: `diagnostico` | a confirmar |
| 6 | Dia de internamento | | | Dia 4 | Sim: `diaInternamento` | a confirmar |
| 7 | Data de admissão | | | 10/12/2026 | Não como campo (deriva-se do dia de internamento) | a confirmar |
| 8 | Origem (SU, enfermaria, consulta, CSP) | | | SU | Parcial: `candidatoOrigemId` liga ao candidato do SU; não há tipo de origem | a confirmar |
| 9 | Estado / evolução nas últimas 24 h (melhor, igual, pior) | | | Estável | Parcial: `estado` (ativo, alerta clínico, reavaliar 60 min, alerta SU, alta prevista) e `riscoPrioridade` 1–4 | a confirmar |
| 10 | Sinais vitais / parâmetros relevantes | | | PA 120/70, FC 80, SpO2 94% | Parcial: a base de dados guarda o histórico, mas o ecrã só mostra o último registo | a confirmar |
| 11 | Ocorrências da noite / chamadas fora de horas | | | Chamada às 3h, dor | Parcial: alertas P2/P4 e visita não programada; não há registo de chamadas | a confirmar |
| 12 | Terapêutica em curso / alterações | | | Antibiótico EV 8/8h, mantém | Parcial: `prescricao` (descrição, janela, autor) e `procedimentos` | a confirmar |
| 13 | Análises / exames pedidos ou a pedir (MCDT) | | | Hemograma amanhã | Parcial: há colheitas e amostras no sistema; não há pedido de MCDT | a confirmar |
| 14 | Plano / objetivo do internamento | | | Completar 7 dias de antibiótico | Não | a confirmar |
| 15 | Visita hoje (sim/não) | | | Sim | Parcial: `visitaConcluidaHoje`, rota e paragens; não há «decisão da reunião» | a confirmar |
| 16 | Quem vai (médico, enfermeiro, ambos, assist. social) | | | Enfermeiro e médico | Parcial: `competenciaNecessaria`; equipa por `equipaId` | a confirmar |
| 17 | Equipa / viatura / hora de saída | | | Equipa 1, 08:30 | Sim: `EquipaTurno` (viatura, horas, profissionais) e janela em `prescricao` | a confirmar |
| 18 | Procedimentos previstos hoje | | | Colheita, penso | Sim: `procedimentos` | a confirmar |
| 19 | Material / mala | | | Kit de colheita | Sim: há módulo de Mala | a confirmar |
| 20 | Previsão de alta (data ou dias) | | | Em 2 dias | Sim: `previsaoAltaDias`, `altaHoje` | a confirmar |
| 21 | Critérios de alta | | | Apirético 48 h | Não | a confirmar |
| 22 | Destino previsto da alta | | | Domicílio com seguimento no centro de saúde | Não | a confirmar |
| 23 | Alta hoje (sim/não) e quem a dá | | | Sim, Dr. X | Parcial: `altaHoje`, estado `alta_concluida`; sem destino, motivo nem autor | a confirmar |
| 24 | Questões sociais / cuidador / domicílio | | | Cuidador só à noite | Sim: `fichaSobrevivencia` e validação social do candidato | a confirmar |
| 25 | Contacto do doente ou cuidador | | | Telefone fictício | Parcial: `ValidacaoHumana.telefoneContacto` do candidato; no episódio só na ficha | a confirmar |
| 26 | Morada / freguesia | | | Freguesia fictícia | Sim: `moradaInternamento`, `freguesia` | a confirmar |
| 27 | Transporte / data de transferência prevista | | | Ambulância sentado, 10/12 | Sim: `tipoTransporteAdmissao`, `dataTransferenciaPrevista` | a confirmar |
| 28 | Consentimento informado | | | Assinado | Parcial: data de consentimento na avaliação; flag na validação do candidato | a confirmar |
| 29 | Pendentes / tarefas («ligar à família», «pedir TAC») e responsável | | | Ligar ao médico de família — Enf. A | Não (só notas de texto) | a confirmar |
| 30 | Notas / observações livres | | | Doente ansioso | Parcial: `notasEvolucao`, texto solto, sem autor, data nem tipo | a confirmar |
| 31 | Ida ao SU / regresso ao hospital | | | Regressou ao SU às 22h | Sim: estado `alerta_su` e `alertaSuDetalhe` | a confirmar |
| 32 | Rastreio nutricional (indicador da NOC 020/2018) | | | Realizado nas primeiras 24 h | Não | a confirmar |

## 2. Cabeçalho ou rodapé da folha (provável)

| # | Campo | Quem preenche | Quando | Exemplo (inventado) | Já existe na aplicação? | Estado |
|---|---|---|---|---|---|---|
| 33 | Presentes na reunião | | | 2 médicos, 4 enfermeiros | Não | a confirmar |
| 34 | Camas ocupadas / disponíveis | | | 12/15 | Sim: ocupação X/N e `capacidadeMaximaCamas` | a confirmar |
| 35 | Candidatos do SU para hoje | | | 2 | Sim: Radar SU (`CandidatoSU`, estado de triagem) | a confirmar |
| 36 | Equipas ativas do dia | | | Equipas 1 e 2 | Sim: ativar equipas no gestor de capacidade | a confirmar |
| 37 | Assuntos gerais (material, escalas, avisos) | | | Falta de viatura 2 | Não | a confirmar |
| 38 | Assinatura ou rubrica | | | — | Não | a confirmar |

## 3. Campos que a folha tem e este modelo não prevê

| # | Campo | Quem preenche | Quando | Exemplo (inventado) | Já existe na aplicação? | Estado |
|---|---|---|---|---|---|---|
| 39 | | | | | | confirmado |
| 40 | | | | | | confirmado |
| 41 | | | | | | confirmado |
| 42 | | | | | | confirmado |
| 43 | | | | | | confirmado |
| 44 | | | | | | confirmado |

## 4. Depois de preenchido

Para cada campo **confirmado**, responder:
1. É lido por toda a equipa ou só por um perfil?
2. Há uma lista fechada de valores (por exemplo, destinos de alta, tipos de decisão)?
3. É informação **clínica oficial** (deve estar no sistema do hospital) ou **de coordenação** (pode viver na aplicação)? Ver `perguntas-por-confirmar.md`.
4. É identificação do doente? Se sim, aplica-se a regra de impressão e acesso (RGPD) definida na pergunta correspondente.
5. Se for suprimido da folha, alguém dá pela falta?

## 5. Notas sobre a coluna «Já existe na aplicação?»

Fontes lidas: `src/types/uhd.ts` (tipos `EpisodioUHD`, `CandidatoSU`, `SinaisVitais`, `FichaSobrevivencia`, `PrescricaoAtiva`, `EquipaTurno`, `RegistoMonitorizacaoVisita`, `RegistoAvaliacaoUHD`) e `src/components/CamasCapacidadeView.tsx` (vista «Internados UHD»: capacidade X/N, equipas, quadro de doentes por prioridade de risco, filtros «Alertas / Desvios» e «Alta próxima», monitorização, avaliação UHD, alertas de visita não programada, regresso ao SU e conflitos de prescrição).

Lacunas confirmadas no código atual (relevantes para a Fase 1 e 3):
- **Não há registo de alta** com destino, motivo ou autor; só `altaHoje`, `previsaoAltaDias` e o estado `alta_concluida`.
- **Sinais vitais:** a base de dados guarda todos os registos, mas a app só mostra o último.
- **Notas:** `notasEvolucao` é uma lista de texto sem autor, data nem tipo.
- **Reunião:** não há conceito de reunião, presenças, decisões por doente nem pendentes com responsável.
- **Critérios de alta e plano do internamento** não existem como campos.
- A vista «Internados UHD» já ordena por `riscoPrioridade` e mostra equipa, janela, dia de internamento e alta prevista; é a base mais próxima de uma folha de reunião.
