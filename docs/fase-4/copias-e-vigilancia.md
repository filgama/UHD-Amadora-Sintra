# Cópias de segurança e vigilância

Para a Informática. Os programas são para a instalação com `docker compose` num servidor Linux. Com um PostgreSQL do hospital, as cópias são de quem o gere.

## Fazer a cópia

1. Criar um ficheiro com uma palavra-passe longa, legível só por quem faz as cópias: `openssl rand -base64 32 > chave.txt && chmod 600 chave.txt`.
2. **Guardar a chave também fora do servidor.** Sem ela as cópias não se abrem.
3. Escolher uma pasta noutro servidor ou disco.

```bash
PASTA_COPIAS=/mnt/copias CHAVE_COPIAS=/etc/uhd/chave.txt scripts/copias/copiar.sh
```

Agendar (exemplo, todos os dias às 3h17, em `crontab -e`):

```
17 3 * * * PASTA_COPIAS=/mnt/copias CHAVE_COPIAS=/etc/uhd/chave.txt /opt/uhd/scripts/copias/copiar.sh >> /var/log/uhd-copias.log 2>&1
```

Apaga as cópias com mais de 30 dias (`DIAS_COPIAS`), mas nunca as últimas 7. Se falhar, sai com erro e não deixa uma cópia a meio. **O programa não avisa ninguém:** o sistema de vigilância deve confirmar que há um ficheiro com menos de 26 horas. O prazo de conservação é decisão da proteção de dados.

## Ensaiar o restauro

Uma cópia nunca ensaiada não conta. Fazer antes de começar e depois de três em três meses:

```bash
CHAVE_COPIAS=/etc/uhd/chave.txt scripts/copias/ensaiar-restauro.sh /mnt/copias/uhd_AAAAMMDD_HHMMSS.dump.gpg
```

Usa uma base à parte, mostra só contagens e o tempo que demorou, e apaga-a no fim. A base em uso não é tocada, mas o servidor precisa de espaço livre para uma segunda base.

| Data | Quem | Tempo | Contagens certas? |
|---|---|---|---|
| | | | |

## Restaurar a sério

Primeiro parar a aplicação e guardar o que existe, mesmo estragado. **Tudo o que foi registado depois da cópia perde-se:** juntar as folhas em papel e avisar a equipa.

```bash
docker compose stop app
gpg --batch --pinentry-mode loopback --passphrase-file /etc/uhd/chave.txt --decrypt uhd_AAAAMMDD_HHMMSS.dump.gpg |
  docker compose exec -T db pg_restore -U uhd -d uhd --clean --if-exists --exit-on-error
docker compose start app
```

## Vigilância

- `GET /api/saude`, de minuto a minuto: responde 200 se o servidor e a base estão bem, 503 se a base não responde. Não tem dados de doentes.
- Avisar ao fim de 3 falhas seguidas. A mensagem diz só «UHD não responde», mais nada.
- Espaço em disco abaixo de 20% e cópia com mais de 26 horas também devem avisar.
- **O que o servidor não vê:** registos parados num telemóvel sem rede. Quem os vê é a própria pessoa, no aviso «por enviar». No fim do turno, cada equipa confirma que o número é zero.

Os valores 3 falhas, 20% e 26 horas são propostas; a Informática decide.
