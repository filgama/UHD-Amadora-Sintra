#!/usr/bin/env bash
# Cópia de segurança cifrada da base de dados. Ver docs/fase-4/copias-e-vigilancia.md.
#   PASTA_COPIAS=/caminho/noutro/local CHAVE_COPIAS=/caminho/chave.txt scripts/copias/copiar.sh
set -euo pipefail
umask 077
: "${PASTA_COPIAS:?Defina PASTA_COPIAS (de preferência um disco de outro servidor)}"
: "${CHAVE_COPIAS:?Defina CHAVE_COPIAS (ficheiro com a palavra-passe das cópias)}"
[ -d "$PASTA_COPIAS" ] || { echo "ERRO: a pasta $PASTA_COPIAS não existe (o disco está ligado?)" >&2; exit 1; }
[ -s "$CHAVE_COPIAS" ] || { echo "ERRO: o ficheiro da chave está vazio ou não existe" >&2; exit 1; }
cd "$(dirname "$0")/../.."

destino="$PASTA_COPIAS/uhd_$(date +%Y%m%d_%H%M%S).dump.gpg"
trap 'rm -f "$destino.parcial"' EXIT
docker compose exec -T db pg_dump -U uhd -Fc uhd |
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$CHAVE_COPIAS" \
    --symmetric --cipher-algo AES256 --output "$destino.parcial"
# Só ganha o nome definitivo depois de completa: uma cópia a meio nunca parece boa.
mv "$destino.parcial" "$destino"

# Apaga as antigas só depois de haver uma nova, e nunca as últimas 7.
dias="${DIAS_COPIAS:-30}"
find "$PASTA_COPIAS" -maxdepth 1 -name 'uhd_*.dump.gpg' | sort -r | tail -n +8 | while read -r f; do
  find "$f" -mtime "+$dias" -delete
done
echo "Cópia feita: $destino ($(du -h "$destino" | cut -f1))"
