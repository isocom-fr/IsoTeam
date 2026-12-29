#!/usr/bin/env bash
# Applique les migrations Prisma en attente sur la base de production, depuis Cloud Shell.
# L'adresse de la base est lue dans Secret Manager et n'est jamais affichée.
# Ne lance que « prisma migrate deploy » (jamais de remise à zéro), puis le script de reprise passé en argument.
# À lancer depuis la branche qui contient les migrations à appliquer (elle est affichée), AVANT de mettre le code en ligne.
# Script en simulation (script qui connaît « --appliquer », lancé sans) : aucune migration n'est appliquée non plus.
set -euo pipefail
PROJECT=isoteams-c267c
INSTANCE="$PROJECT:europe-west4:isoteams-pg"
PORT=5433
cd "$(dirname "$0")/.."

SIMULATION=0
if [ "${1:-}" != "" ] && grep -q -- "--appliquer" "$1" && ! printf '%s\n' "$@" | grep -qx -- "--appliquer"; then SIMULATION=1; fi
echo "› Branche : $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo inconnue), version $(git log -1 --format='%h %s' 2>/dev/null || true)"

echo "› Dépendances"
npm ci --no-audit --no-fund --loglevel=error >/dev/null

echo "› Tunnel vers Cloud SQL ($INSTANCE)"
cloud-sql-proxy --port "$PORT" "$INSTANCE" >/tmp/cloud-sql-proxy.log 2>&1 &
PROXY=$!
trap 'kill $PROXY 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do (echo >/dev/tcp/127.0.0.1/$PORT) 2>/dev/null && break; sleep 1; done

# Adresse de production réécrite vers le tunnel local (127.0.0.1:$PORT), sans l'afficher.
DATABASE_URL="$(gcloud secrets versions access latest --secret=isoteams-database-url --project "$PROJECT" | python3 -c '
import sys, urllib.parse as u
p = u.urlsplit(sys.stdin.read().strip())
q = [(k, v) for k, v in u.parse_qsl(p.query) if k != "host"]
auth = p.netloc.rsplit("@", 1)[0]
print(u.urlunsplit((p.scheme, auth + "@127.0.0.1:'"$PORT"'", p.path, u.urlencode(q), "")))
')"
export DATABASE_URL

echo "› Migrations en attente"
npx prisma migrate status || true
if [ "$SIMULATION" = 1 ]; then
  echo "› Simulation : migrations NON appliquées (ajoutez --appliquer pour écrire)"
else
  echo "› Application"
  npx prisma migrate deploy
fi
# Script de reprise facultatif, lancé après les migrations (ex. : scripts/index-links.ts).
# Les arguments suivants sont transmis au script (ex. : scripts/import-teams-export.ts --appliquer).
if [ "${1:-}" != "" ]; then
  echo "› Script $*"
  npx tsx "$@"
fi
echo "✓ Terminé"
