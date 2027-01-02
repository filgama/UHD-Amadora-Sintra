# UHD Amadora-Sintra

App da equipa clínica da Unidade de Hospitalização Domiciliária. Dados fictícios por agora, a preparar para reais.
Instalação e operação: `README.md`. Planos e decisões: `docs/superpowers/`.

## O que a app é

- O centro é o doente internado: «Internados UHD» é onde a equipa passa mais tempo. Nunca «camas virtuais» nos ecrãs.
- O Radar SU mostra doentes da urgência que podem ser admitidos na UHD. Não gere a urgência.
- A alta e a nota de alta oficiais são feitas no SClínico; aqui regista-se só o fecho do episódio na UHD.
- Um internado não volta ao SU; pode ser transferido para outro serviço.
- A integração com o Mirth está adiada.

## Regras que não se quebram

- Nunca gravar um valor que ninguém mediu, escreveu ou confirmou: sem valores por omissão em dados clínicos.
- Um registo clínico nunca se perde em silêncio: se não foi gravado, o ecrã diz e o que foi escrito mantém-se.
- Os comandos (`src/dominio/comandos`) são funções puras e correm no servidor e no browser (fila sem rede).
  `src/dominio` não importa de `server/`.
- O estado da sessão que tem de resistir a pedidos em curso vai em colunas de `sessoes`, não em `req.session`.
- Não mexer na base `uhd` de quem desenvolve, nem correr `docker compose down -v`. Para testar, usar outra base.
- Textos da app em português europeu, com palavras simples.

## Como trabalhar

- As decisões dos ecrãs ficam em funções puras com testes; não há testes de componentes. Ver no browser o que mudou,
  também a 375 px.
- Correr os testes do que mudou e a bateria completa uma vez no fim: `npm test`, `npm run lint`, `npm run build`.
  Os testes do servidor precisam de PostgreSQL (`TEST_DATABASE_URL`).
- Em migrações, sessões e registos clínicos, verificar tudo o que for preciso.
- Fazer o que foi pedido. Outro trabalho que valha a pena fica numa lista no fim.
- Confirmar o que outro agente ou revisor diz antes de o seguir.
