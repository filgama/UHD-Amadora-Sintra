# UHD Amadora-Sintra

Aplicação do piloto de hospitalização domiciliária da ULS Amadora/Sintra. React no browser, API Express, PostgreSQL. Instalação, variáveis e utilizadores de demonstração: ver `README.md`.

O código, os comentários e os textos do ecrã são em português de Portugal. Explicar alterações e riscos em linguagem simples, sem jargão.

## Regras que não se quebram

1. **Um valor em falta nunca conta como normal.** Sinal vital ou análise por medir deixa o critério por validar (`semDados` em `src/engine/dgsRules.ts`); não se preenche com um valor suposto.
2. **Só um médico ou a direção clínica admite contra os critérios**, com justificação escrita, que fica registada (`excecaoAdmissao`). A enfermagem e a informática não.
3. **Não há admissão sem data de consentimento informado**, nem por exceção médica.
4. **As regras impõem-se no servidor.** O browser valida para ajudar; quem decide é o comando, com o perfil da sessão e nunca com dados enviados pelo cliente.
5. **Uma falha ao gravar tem de se ver.** Nunca mostrar sucesso antes de o servidor confirmar (ou de ficar na fila offline), e nunca perder o que a pessoa escreveu.
6. **Um registo clínico não se perde nem se duplica.** Uma ação tem um `idComando`, reutilizado em todos os reenvios.
7. **Dados de doentes não ficam no `localStorage`**, exceto a fila offline e os seus recusados, nem aparecem em logs ou na exportação Excel das métricas.
8. **Dados reais nunca entram no repositório.** Os exemplos são fictícios.

Mudar um limiar ou uma regra clínica precisa de confirmação de um clínico. O que ainda não está decidido está em `docs/fase-0/perguntas-por-confirmar.md`: não o tratar como decidido. Se um pedido chocar com estas regras, perguntar antes de alterar.

## Onde está cada coisa

- `src/engine/`: regras clínicas puras (critérios DGS, avaliação UHD, permissões).
- `src/dominio/comandos/`: cada ação que altera dados. O mesmo código corre no servidor e, sem rede, no browser.
- `server/http/`: API, sessão e auditoria. `server/estado/mapeadores/`: leitura e gravação na base.
- `shared/`: tipos e esquemas zod usados dos dois lados.
- `src/App.tsx`: sessão, atualização automática, fila offline e avisos. `src/components/`: ecrãs.

## Trabalhar

```bash
npm ci
docker compose up -d db   # PostgreSQL em localhost:5433, preciso para os testes
npm run lint              # tipos
npm test
npm run build
```

- Correr os três últimos antes de dizer que está pronto. Uma regra clínica nova leva teste no motor e no comando.
- Não há testes automáticos de ecrã: experimentar no browser o que mudar em `src/App.tsx` e `src/components/`, também em largura de telemóvel e com o servidor a falhar.
- Base de dados: alterar `server/db/esquema/` e correr `npm run db:gerar`. Não editar migrações que já estão em `main`.
- Datas e horas em `Europe/Lisbon` (`shared/datas.ts`).
