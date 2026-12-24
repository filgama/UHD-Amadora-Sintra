# Revisão de código

Aqui, falhar é uma pessoa tomar uma decisão clínica com base num ecrã errado: um doente que parece elegível e não é, um registo que parece gravado e não foi. Desfazer o código não desfaz essa decisão.

## Procurar primeiro

- Quebra de uma das regras de `CLAUDE.md`.
- Valor em falta (`undefined`, `null`, `NaN`, texto vazio) tratado como zero, normal ou cumprido.
- Verificação feita só no browser, ou que confia num perfil, autor ou autorização enviados pelo cliente.
- Dados de um doente que passam para outro ao mudar de seleção.
- Registo perdido ou repetido: reenvio com `idComando` novo, erro engolido, conflito de versão ignorado.
- Nome ou número de processo em logs, exportações ou `localStorage`.
- Migração que apaga ou altera dados existentes.

## Risco

| Risco | O que muda | Quem aprova |
| --- | --- | --- |
| Baixo | Textos, aspeto, documentação, testes | Dono do projeto, com as verificações a passar |
| Alto | Critérios de admissão, sinais vitais, prescrição, permissões, sessão, fila offline, migrações, `.github/` | Dono do projeto e, se a regra clínica mudar, também um clínico |

Tudo o resto é tratado como alto enquanto não houver razão para o contrário. A aprovação de uma IA não substitui a de uma pessoa. O clínico confirma a regra e o ecrã, não o código: pôr no PR a regra em linguagem simples e uma imagem.

## Como escrever

- Começar pelo número de problemas. Se não houver, dizê-lo.
- Cada problema: ficheiro e linha, como acontece e o que a pessoa vê. Sem prova, não é problema.
- Distinguir o que o PR causou do que já lá estava.
- No máximo três reparos menores. Nada sobre estilo.
- A partir da segunda ronda, rever só o que mudou.

Ignorar: `package-lock.json`, `server/db/migrations/meta/`, `docs/`.
