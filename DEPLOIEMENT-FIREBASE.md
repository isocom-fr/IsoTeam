# Déployer IsoTeams sur Firebase

Firebase App Hosting fait tourner l'application Next.js. La base PostgreSQL peut être celle de **Firebase SQL Connect** (instance Cloud SQL for PostgreSQL gérée par Firebase) ou un **Postgres managé externe** (Neon, Supabase…). Les fichiers vont dans **Cloud Storage for Firebase**.

> Vérifie ces points avant d'agir : App Hosting et Cloud SQL demandent le forfait **Blaze** (paiement à l'usage) ; les tarifs et les libellés de la console évoluent. Les commandes ci-dessous sont celles de la CLI Firebase au moment de l'écriture.

## 1. Projet Firebase
1. Créer un projet sur console.firebase.google.com, passer au forfait Blaze.
2. Activer **Storage** (bucket par défaut `ID-PROJET.firebasestorage.app`). Laisser les règles fermées : l'application y accède côté serveur avec le compte de service d'App Hosting, et chaque téléchargement est vérifié par IsoTeams.
3. Reporter le nom du bucket dans `apphosting.yaml` (`GCS_BUCKET`).

## 2. Base PostgreSQL
**Option A, Postgres managé externe (le plus simple)** : créer une base (ex. Neon, région Europe), copier la chaîne de connexion avec `sslmode=require`.

**Option B, Firebase SQL Connect (PostgreSQL chez Firebase)** : SQL Connect crée une instance Cloud SQL for PostgreSQL (région au choix, ex. `europe-west1`). IsoTeams n'utilise pas l'API GraphQL de SQL Connect : il se connecte directement à cette base avec Prisma, ce que la doc Firebase prévoit (« connect to the SQL Connect-managed Cloud SQL database directly via a SQL client », rôle IAM `roles/cloudsql.client` puis `firebase dataconnect:sql:grant`). À la création, refuser que SQL Connect gère les migrations : c'est Prisma qui s'en charge. Points à valider sur ton projet : la chaîne de connexion depuis App Hosting (IP publique + SSL, ou socket Cloud SQL) n'est pas documentée côté Firebase et je n'ai pas pu la tester. Essai gratuit 90 jours (Spark) ou 3 mois (Blaze), puis Cloud SQL à partir d'environ 9,37 $/mois selon la page tarifaire Firebase : vérifie les montants au moment de décider.
Source : https://firebase.google.com/docs/sql-connect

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
Il n'existe aucun compte de démonstration. Le script de données d'exemple (`db:exemple`) est réservé au développement local et refuse de s'exécuter en production.

## 6. Domaine et SSO
Ajouter le domaine personnalisé dans App Hosting, puis l'URI `https://DOMAINE/api/auth/callback/google` dans le client OAuth Google (voir README).
