#!/usr/bin/env bash
# Lance la recette du lot E sur la base de test (HARNESS_DB, par défaut postgresql://iso:iso@localhost:5432/isotest).
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
HARNESS="${HARNESS:-/tmp/isoteams-mcp-harness}"
cp "$REPO/scripts/mcp-recette/recette.mts" "$HARNESS/"
cd "$HARNESS"
"$REPO/node_modules/.bin/tsx" --tsconfig tsconfig.json recette.mts
