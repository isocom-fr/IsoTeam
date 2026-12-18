#!/usr/bin/env bash
# Banc d'essai du lot E : exécute la vraie route /api/mcp sur une base de TEST locale (jamais la production).
# Usage : bash scripts/mcp-recette/setup.sh   puis   bash scripts/mcp-recette/run.sh
# Ne modifie pas les dépendances du projet : tout est installé dans $HARNESS (par défaut /tmp/isoteams-mcp-harness).
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
HARNESS="${HARNESS:-/tmp/isoteams-mcp-harness}"
mkdir -p "$HARNESS"
cp -r "$REPO/scripts/mcp-recette/." "$HARNESS/"
cd "$HARNESS"
[ -f package.json ] || npm init -y >/dev/null
npm install --silent prisma@6.19.3 @prisma/client@6.19.3 @prisma/adapter-pg@6.19.3 pg
python3 - "$REPO" <<'PY'
import re, sys
repo = sys.argv[1]
s = open(f"{repo}/prisma/schema.prisma").read()
s = re.sub(r'generator client \{[^}]*\}', 'generator client {\n  provider = "prisma-client-js"\n  output = "./client"\n  previewFeatures = ["queryCompiler", "driverAdapters"]\n  engineType = "client"\n}', s, count=1)
open("schema.prisma", "w").write(s)
open("tsconfig.json", "w").write('''{
  "compilerOptions": {
    "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler", "jsx": "react-jsx", "strict": true, "esModuleInterop": true, "skipLibCheck": true,
    "baseUrl": ".",
    "paths": {
      "@/lib/db": ["./db.ts"],
      "@/lib/session": ["./stubs/session.ts"],
      "@/*": ["%s/src/*"],
      "server-only": ["./stubs/server-only.ts"],
      "next/cache": ["./stubs/next-cache.ts"],
      "next/navigation": ["./stubs/next-navigation.ts"],
      "next/server": ["./stubs/next-server.ts"],
      "@prisma/client": ["./client/index.js"]
    }
  }
}
''' % repo)
PY
PRISMA_SCHEMA_ENGINE_BINARY=/bin/true PRISMA_QUERY_ENGINE_LIBRARY=/bin/true PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING=1 npx prisma generate --schema schema.prisma >/dev/null
echo "Banc d'essai prêt dans $HARNESS"
