#!/usr/bin/env bash
# Restaura uma cópia numa base à parte, confere-a, mede o tempo e apaga-a. Não toca na base em uso.
#   CHAVE_COPIAS=/caminho/chave.txt scripts/copias/ensaiar-restauro.sh /caminho/uhd_AAAAMMDD_HHMMSS.dump.gpg
set -euo pipefail
: "${CHAVE_COPIAS:?Defina CHAVE_COPIAS (ficheiro com a palavra-passe das cópias)}"
copia="$(realpath "${1:?Indique o ficheiro da cópia}")"
chave="$(realpath "$CHAVE_COPIAS")"
cd "$(dirname "$0")/../.."

base=uhd_ensaio_restauro
db() { docker compose exec -T db "$@"; }
apagar() { db dropdb -U uhd --if-exists "$base" </dev/null; }
trap apagar EXIT
inicio=$(date +%s)
apagar
db createdb -U uhd "$base" </dev/null
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$chave" --decrypt "$copia" |
  db pg_restore -U uhd -d "$base" --exit-on-error --no-owner
fim=$(date +%s)

# Só contagens: nenhum dado de doentes sai para o ecrã.
db psql -U uhd -d "$base" -v ON_ERROR_STOP=1 -At </dev/null -c "
  select 'Doentes: ' || (select count(*) from doentes)
  union all select 'Internamentos: ' || (select count(*) from episodios_uhd)
  union all select 'Registos de sinais vitais: ' || (select count(*) from sinais_vitais)
  union all select 'Último acesso registado: ' || coalesce((select max(em)::text from auditoria_acessos), 'nenhum')"
echo "Restauro ensaiado em $((fim - inicio)) segundos."
