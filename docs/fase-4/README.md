# Fase 4: pronta para dados reais

**Hoje a aplicação não pode receber doentes reais.** Só passa a poder quando todas as linhas abaixo estiverem assinadas.

| Peça | O que já está feito | O que falta | Quem assina | Data e nome |
|---|---|---|---|---|
| Entrar na app | Limite de tentativas: 10 falhas por conta e endereço em 15 minutos. O acesso rápido só aparece no treino | Contas do hospital. **O programa que as liga ainda não existe**: depende de a Informática dizer que sistema usa | Informática | |
| Quem vê o quê | Quatro perfis. A Informática não recebe dados clínicos | Aprovar os perfis e ligá-los aos grupos do hospital | Direção | |
| Ligação segura | A app avisa no arranque se falta HTTPS, se a palavra-passe da base é a de origem ou se confia em qualquer intermediário | Endereço, certificado e base fechada ao exterior | Informática | |
| Mapa | Nada mudou: as imagens vêm do OpenStreetMap, que fica a saber que zonas se consultam | Decidir se é aceitável | Proteção de dados | |
| Cópias de segurança | Programas de cópia cifrada e de ensaio de restauro ([como usar](copias-e-vigilancia.md)) | Agendar, guardar noutro local, ensaiar no servidor verdadeiro | Informática | |
| Vigilância | Endereço que diz se o servidor e a base respondem | Ligar ao sistema de avisos do hospital. A fila de um telemóvel não se vê do servidor | Informática | |
| Dois ambientes | O treino tem marca roxa. Uma base de treino não arranca como real, nem o contrário | Dois servidores ou dois endereços | Informática | |
| Plano B | [Folha em papel](folha-de-recurso.md) | A equipa rever e imprimir | Equipa | |
| Teste de segurança | Nada | Feito por alguém de fora | Hospital | |

O limite de tentativas vive na memória do servidor: recomeça se ele reiniciar.
