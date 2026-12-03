# Déployer IsoTeams sur Firebase

Firebase App Hosting fait tourner l'application Next.js. Firebase ne fournit pas de base PostgreSQL « classique » : la base est soit **Cloud SQL for PostgreSQL** (Google, même console), soit un **Postgres managé externe** (Neon, Supabase…). Les fichiers vont dans **Cloud Storage for Firebase**.

> Vérifie ces points avant d'agir : App Hosting et Cloud SQL demandent le forfait **Blaze** (paiement à l'usage) ; les tarifs et les libellés de la console évoluent. Les commandes ci-dessous sont celles de la CLI Firebase au moment de l'écriture.

## 1. Projet Firebase
1. Créer un projet sur console.firebase.google.com, passer au forfait Blaze.
2. Activer **Storage** (bucket par défaut `ID-PROJET.firebasestorage.app`). Laisser les règles fermées : l'application y accède côté serveur avec le compte de service d'App Hosting, et chaque téléchargement est vérifié par IsoTeams.
3. Reporter le nom du bucket dans `apphosting.yaml` (`GCS_BUCKET`).

## 2. Base PostgreSQL
**Option A, Postgres managé externe (le plus simple)** : créer une base (ex. Neon, région Europe), copier la chaîne de connexion avec `sslmode=require`.

**Option B, Cloud SQL for PostgreSQL** : créer une instance PostgreSQL dans la même région qu'App Hosting. La connexion depuis App Hosting passe par une IP publique avec SSL ou par un accès VPC : configuration à valider sur ton projet (je n'ai pas pu la tester).

## 3. Secrets
```bash
npm install -g firebase-tools
firebase login
firebase apphosting:secrets:set isoteams-database-url      # chaîne Postgres
firebase apphosting:secrets:set isoteams-auth-secret       # openssl rand -base64 32
firebase apphosting:secrets:set isoteams-google-client-id  # facultatif, SSO
firebase apphosting:secrets:set isoteams-google-client-secret
```

## 4. Backend App Hosting
Console Firebase > App Hosting > Créer un backend > relier le dépôt GitHub `isocom-fr/IsoTeam`, branche `main`, dossier racine `/`. Chaque push sur `main` redéploie. Le build exécute `prisma migrate deploy` puis `next build` (voir `apphosting.yaml`).

## 5. Premier administrateur
Depuis un poste ayant accès à la base :
```bash
DATABASE_URL="..." ADMIN_EMAIL=prenom.nom@iso-com.fr ADMIN_NAME="Prénom Nom" ADMIN_PASSWORD='...' npm run admin:create
```
Ne pas lancer `npm run db:seed` en production : il efface tout.

## 6. Domaine et SSO
Ajouter le domaine personnalisé dans App Hosting, puis l'URI `https://DOMAINE/api/auth/callback/google` dans le client OAuth Google (voir README).
