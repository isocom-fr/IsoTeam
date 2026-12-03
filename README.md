# IsoTeams

Espace de travail d'équipe aux couleurs Isocom : équipes, canaux, publications avec objet et fils de réponses, conversations privées (1:1 et groupes), mentions, réactions, fichiers, flux d'activité, recherche et administration des comptes et des accès. Voir [PLAN.md](PLAN.md) pour le modèle de données, les écrans et le périmètre.

## Aperçu

| | |
|---|---|
| ![Canal](docs/apercu/1-canal-publications.png) | ![Fil](docs/apercu/2-fil.png) |
| ![Activité](docs/apercu/3-activite.png) | ![Recherche](docs/apercu/4-recherche.png) |
| ![Fichiers du canal](docs/apercu/5-fichiers-canal.png) | ![Accueil](docs/apercu/6-accueil.png) |

| ![Conversation](docs/apercu/8-conversation.png) | ![Administration](docs/apercu/9-admin-utilisateur.png) |
| ![Raccourcis](docs/apercu/11-raccourcis.png) | ![Barre latérale](docs/apercu/12-admin-barre-laterale.png) |
| ![Connexion Google](docs/apercu/13-connexion-google.png) | |

![Mobile](docs/apercu/7-mobile.png)
![Mobile conversations et administration](docs/apercu/10-mobile-conversation-admin.png)

## Lancer en local

Node 20+ et Postgres 14+.

```bash
cp .env.example .env            # renseigner DATABASE_URL et AUTH_SECRET
npm install
npm run setup                   # migrations + données de démonstration
npm run dev
```

Ouvrir http://localhost:3000 puis **Essayer la démo**, ou se connecter avec `camille@isoteams.dev` / `isoteams-demo` (administratrice, comme `marc@`).
Tous les comptes de démo (`julie@`, `hugo@`, `sarah@`, `thomas@`, `lea@`, `nicolas@`, `ines@`, `marc@`, `emma@` …`@isoteams.dev`) partagent ce mot de passe.

`paul@isoteams.dev` est un compte désactivé (connexion refusée), pour la démo de l'administration.

`npm run db:seed` remet la base à zéro avec les données de démo (tout est supprimé avant).

## Variables d'environnement

| Nom | Obligatoire | Rôle |
|---|---|---|
| `DATABASE_URL` | oui | Chaîne de connexion Postgres |
| `AUTH_SECRET` | oui | Signature des sessions (`openssl rand -base64 32`) |
| `AUTH_TRUST_HOST` | auto-hébergement | `true` derrière un reverse proxy |
| `STORAGE_DRIVER` | non | `local` (défaut) ou `supabase` |
| `LOCAL_STORAGE_DIR` | non | Défaut `./.data/uploads` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | avec `supabase` | Bucket privé pour les fichiers |
| `MAX_UPLOAD_MB` | non | Limite par fichier, 25 par défaut |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | non | Active le bouton « Se connecter avec Google Workspace » (voir plus bas) |
| `GOOGLE_WORKSPACE_DOMAIN` | non | Domaine autorisé pour le SSO, ex. `iso-com.fr` |
| `STORAGE_DRIVER=gcs` + `GCS_BUCKET` | Firebase | Fichiers dans Cloud Storage for Firebase |
| `ALLOW_SIGNUP` | non | `true` rouvre l'inscription publique. Par défaut fermée : les comptes sont créés dans Administration. Lu au build : rebuild après changement |

## Déployer

Le stockage disque local ne survit pas sur un hébergement serverless : en production il faut `STORAGE_DRIVER=supabase` (ou un autre adaptateur `StorageProvider`).

**Vercel + Supabase**
1. Créer un projet Supabase, copier la chaîne Postgres (pooler pour `DATABASE_URL`) et créer un bucket Storage **privé** `isoteams-files`.
2. Importer le dépôt dans Vercel et définir `DATABASE_URL`, `AUTH_SECRET`, `STORAGE_DRIVER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET`.
3. Lancer les migrations une fois : `DATABASE_URL=... npx prisma migrate deploy` (puis `npm run db:seed` si besoin).
4. Vercel limite le corps des requêtes à environ 4,5 Mo : les gros fichiers demanderaient un envoi direct vers le bucket (non fait).

**Firebase App Hosting** : voir [DEPLOIEMENT-FIREBASE.md](DEPLOIEMENT-FIREBASE.md).

**Serveur Node / VM / Docker** : `npm ci && npx prisma migrate deploy && npm run build && npm start`, avec `AUTH_TRUST_HOST=true`. Le stockage local fonctionne si `LOCAL_STORAGE_DIR` est sur un volume persistant.

## Connexion Google Workspace (SSO)

1. Google Cloud Console du projet (celui de Firebase convient) > API et services > Écran de consentement OAuth : type **Interne**, ce qui limite déjà la connexion aux comptes de votre Workspace.
2. Identifiants > Créer un ID client OAuth > Application Web. URI de redirection autorisée : `https://VOTRE-DOMAINE/api/auth/callback/google` (et `http://localhost:3000/api/auth/callback/google` pour tester en local).
3. Renseigner `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` et `GOOGLE_WORKSPACE_DOMAIN=iso-com.fr`, puis redémarrer.

Règles : pas de création automatique de compte. L'admin crée le compte avec la même adresse (mot de passe facultatif quand le SSO est actif) ; un compte inconnu, désactivé ou hors domaine est refusé avec un message clair. Les libellés de la console Google changent souvent : vérifie-les au moment de la configuration.

## Raccourcis de la barre latérale

Administration > Barre latérale : nom, adresse, icône (liste intégrée ou image par URL), ordre, affichage. Ouverture dans un nouvel onglet. Par défaut : Mail (`https://mail.google.com/a/iso-com.fr`), Tâches (`https://task.iso-com.fr`), Production (`https://isocom26.github.io/stockbadge/?v=2`).

## Premier administrateur

L'inscription étant fermée, créez le premier compte admin en production (sans données de démo) :

```bash
ADMIN_EMAIL=prenom.nom@isocom.fr ADMIN_NAME="Prénom Nom" ADMIN_PASSWORD='un-mot-de-passe-solide' npm run admin:create
```

La commande promeut aussi un compte existant. Ensuite, tout se gère dans **Administration** (menu du rail ou menu du compte) : création des utilisateurs avec mot de passe provisoire, rôle admin, accès Membre/Propriétaire par équipe, réinitialisation de mot de passe, désactivation. Chacun change son mot de passe dans **Mon compte**.

Note : le dépôt GitHub utilise des objets SHA-256 ; certains outils (anciennes versions de Git, quelques intégrations CI) ne le gèrent pas. Vérifie la compatibilité de l'hébergeur avant de connecter le dépôt.

## Organisation du code
- `src/app` routes (`(auth)`, `(app)`, groupe `(app)/(equipes)` pour le panneau Équipes et canaux), `src/app/api` envoi, téléchargement, auth
- `src/lib/actions.ts` actions serveur (toutes les vérifications de droits), `src/lib/session.ts` aides d'authentification
- `src/lib/storage` interface de stockage + adaptateurs local et Supabase
- `src/components` messages, fils, réactions, compositeur avec mentions
- `prisma/` schéma, migrations, seed (génère de vrais PNG/SVG/PDF/CSV/Markdown)
