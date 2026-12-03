# IsoTeams

Team workspace with teams, channels, threaded posts and file libraries. See [PLAN.md](PLAN.md) for the data model, screens and scope.

## Screenshots

| | |
|---|---|
| ![Landing](docs/screenshots/1-accueil.png) | ![Teams](docs/screenshots/2-equipes.png) |
| ![Team overview](docs/screenshots/3-vue-equipe.png) | ![Channel posts](docs/screenshots/4-canal-posts.png) |
| ![Channel files](docs/screenshots/5-fichiers-canal.png) | ![File preview](docs/screenshots/6-apercu-fichier.png) |

<img src="docs/screenshots/7-mobile-canal.png" alt="Channel on mobile" width="280">

## Run it locally

Requires Node 20+ and Postgres 14+.

```bash
cp .env.example .env            # then set DATABASE_URL and AUTH_SECRET
npm install
npm run setup                   # applies migrations + seeds demo data
npm run dev
```

Open http://localhost:3000 and use **Try the demo workspace**, or sign in with `maya@isoteams.dev` / `isoteams-demo`.
Every seeded user (`amara@`, `lucas@`, `priya@`, `tom@`, `sofia@`, `kenji@`, `elena@`, `noah@`, `chloe@` …`@isoteams.dev`) shares that password.

`npm run db:seed` resets the database to the demo data (it deletes everything first).

## Environment variables

| Name | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `AUTH_SECRET` | yes | Signs session tokens (`openssl rand -base64 32`) |
| `AUTH_TRUST_HOST` | self-hosting | Set to `true` behind a reverse proxy |
| `STORAGE_DRIVER` | no | `local` (default) or `supabase` |
| `LOCAL_STORAGE_DIR` | no | Defaults to `./.data/uploads` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | with `supabase` | Private bucket for uploads |
| `MAX_UPLOAD_MB` | no | Per-file limit, default 25 |

## Deploy

Local disk storage does not survive on serverless hosts, so production needs `STORAGE_DRIVER=supabase` (or another adapter implementing `StorageProvider`).

**Vercel + Supabase**
1. Create a Supabase project. Copy the Postgres connection string (use the pooled one for `DATABASE_URL`) and create a **private** Storage bucket `isoteams-files`.
2. Import the repo in Vercel and set `DATABASE_URL`, `AUTH_SECRET`, `STORAGE_DRIVER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET`.
3. Run migrations once from your machine: `DATABASE_URL=... npx prisma migrate deploy` (optionally `npm run db:seed`).
4. Note: Vercel limits request bodies to about 4.5 MB on serverless functions, so large uploads need direct-to-bucket signed uploads (not built in v1).

**Any Node host / VM / Docker**: `npm ci && npx prisma migrate deploy && npm run build && npm start`, with `AUTH_TRUST_HOST=true`. Local storage works if `LOCAL_STORAGE_DIR` is on a persistent volume.

## Project layout
- `src/app` routes (`(auth)`, `(app)`), `src/app/api` upload/download/auth handlers
- `src/lib/actions.ts` server actions (all permission checks), `src/lib/session.ts` auth helpers
- `src/lib/storage` storage interface + local and Supabase adapters
- `prisma/` schema, migrations, seed (generates real PNG/SVG/PDF/CSV/Markdown files)
