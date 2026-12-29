#!/usr/bin/env bash
# Sauvegarde la base de production depuis Cloud Shell, puis vérifie la sauvegarde en la restaurant dans une base jetable.
# Lecture seule sur la production. L'adresse de la base est lue dans Secret Manager et n'est jamais affichée.
# Le fichier reste dans ~/sauvegardes : il contient tous les messages, ne pas le partager.
set -euo pipefail
PROJECT=isoteams-c267c
INSTANCE="$PROJECT:europe-west4:isoteams-pg"
PORT=5434
IMAGE=postgres:18
DIR="$HOME/sauvegardes"
FILE="isoteams-$(date +%Y-%m-%d-%Hh%M).dump"
TEST=isoteams-restauration
umask 077
mkdir -p "$DIR"

echo "› Tunnel vers Cloud SQL ($INSTANCE)"
cloud-sql-proxy --port "$PORT" "$INSTANCE" >/tmp/cloud-sql-proxy-sauvegarde.log 2>&1 &
PROXY=$!
trap 'kill $PROXY 2>/dev/null || true; docker rm -f "$TEST" >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 30); do (echo >/dev/tcp/127.0.0.1/$PORT) 2>/dev/null && break; sleep 1; done

SRC="$(gcloud secrets versions access latest --secret=isoteams-database-url --project "$PROJECT" | python3 -c '
import sys, urllib.parse as u
p = u.urlsplit(sys.stdin.read().strip())
auth = p.netloc.rsplit("@", 1)[0]
print(u.urlunsplit((p.scheme, auth + "@127.0.0.1:'"$PORT"'", p.path, "", "")))
')"
export SRC

echo "› Sauvegarde"
docker run --rm --network host -e SRC "$IMAGE" sh -c 'pg_dump "$SRC" --format=custom --no-owner --no-privileges --schema=public' >"$DIR/$FILE"
ls -lh "$DIR/$FILE" | awk '{print "  " $5, $9}'

echo "› Essai de restauration dans une base jetable"
docker rm -f "$TEST" >/dev/null 2>&1 || true
docker run -d --name "$TEST" -e POSTGRES_PASSWORD=essai "$IMAGE" >/dev/null
for _ in $(seq 1 60); do docker exec "$TEST" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 1; done
docker exec "$TEST" createdb -h 127.0.0.1 -U postgres essai
# Les extensions ne font pas partie du schéma « public » sauvegardé.
docker run --rm --network host -e SRC "$IMAGE" sh -c 'psql "$SRC" -Atc "select extname from pg_extension where extname in ('"'pg_trgm','unaccent','citext','pgcrypto'"')"' |
  while read -r e; do [ -n "$e" ] && docker exec "$TEST" psql -q -U postgres -d essai -c "create extension if not exists \"$e\"" </dev/null; done
docker cp -q "$DIR/$FILE" "$TEST:/tmp/s.dump"
# Le schéma « public » existe déjà dans une base neuve : on saute sa création.
docker exec "$TEST" sh -c 'pg_restore -l /tmp/s.dump | grep -v " SCHEMA - public " >/tmp/liste && pg_restore -U postgres -d essai --no-owner --no-privileges --exit-on-error -L /tmp/liste /tmp/s.dump'

COUNT='select (select count(*) from "User") || chr(32) || (select count(*) from "Message") || chr(32) || (select count(*) from "ChatMessage") || chr(32) || (select count(*) from "TaskCard") || chr(32) || (select count(*) from "File") || chr(32) || (select count(*) from "_prisma_migrations")'
export COUNT
echo "› Comptes, publications, messages, cartes, fichiers, migrations"
A="$(docker run --rm --network host -e SRC -e COUNT "$IMAGE" sh -c 'psql "$SRC" -Atc "$COUNT"')"
B="$(docker exec -e COUNT "$TEST" sh -c 'psql -U postgres -d essai -Atc "$COUNT"')"
echo "  production  : $A"
echo "  restauration : $B"
if [ "$A" = "$B" ]; then echo "SAUVEGARDE VERIFIEE : $DIR/$FILE"; else echo "ECART (normal seulement si quelqu'un écrivait pendant la sauvegarde) : $DIR/$FILE"; exit 1; fi
