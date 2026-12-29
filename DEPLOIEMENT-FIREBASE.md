# Déployer IsoTeams sur Firebase

Firebase App Hosting fait tourner l'application Next.js. La base PostgreSQL peut être celle de **Firebase SQL Connect** (instance Cloud SQL for PostgreSQL gérée par Firebase) ou un **Postgres managé externe** (Neon, Supabase…). Les fichiers vont dans **Cloud Storage for Firebase**.

> Vérifie ces points avant d'agir : App Hosting et Cloud SQL demandent le forfait **Blaze** (paiement à l'usage) ; les tarifs et les libellés de la console évoluent. Les commandes ci-dessous sont celles de la CLI Firebase au moment de l'écriture.

## 1. Projet Firebase
1. Créer un projet sur console.firebase.google.com, passer au forfait Blaze.
2. Activer **Storage** (bucket par défaut `ID-PROJET.firebasestorage.app`). Laisser les règles fermées : l'application y accède côté serveur avec le compte de service d'App Hosting, et chaque téléchargement est vérifié par IsoTeams.
3. Reporter le nom du bucket dans `apphosting.yaml` (`GCS_BUCKET`).

## 2. Base PostgreSQL
**Option A, Postgres managé externe (le plus simple)** : créer une base (ex. Neon, région Europe), copier la chaîne de connexion avec `sslmode=require`.

**Option B, Firebase SQL Connect (PostgreSQL chez Firebase)** : SQL Connect crée une instance Cloud SQL for PostgreSQL (région au choix, ex. `europe-west1`). IsoTeams n'utilise pas l'API GraphQL de SQL Connect : il se connecte directement à cette base avec Prisma, ce que la doc Firebase prévoit (« connect to the SQL Connect-managed Cloud SQL database directly via a SQL client », rôle IAM `roles/cloudsql.client` puis `firebase dataconnect:sql:grant`). À la création, ignorer l'étape du schéma (générateur Gemini) : c'est Prisma qui gère le schéma et les migrations ; ne jamais lancer `firebase dataconnect:sql:migrate`. Essai gratuit de 90 jours, puis tarifs Cloud SQL : vérifie les montants au moment de décider.
Source : https://firebase.google.com/docs/sql-connect

**Configuration en place pour Isocom** : instance `isoteams-pg` (PostgreSQL 18, `europe-west4`), base `isoteams`, utilisateur `isoteams` (authentification intégrée), nom de connexion `isoteams-c267c:europe-west4:isoteams-pg`.

### Connexion depuis App Hosting
App Hosting ne monte pas de socket `/cloudsql`. Au démarrage du serveur, `src/instrumentation.ts` lance le **connecteur Cloud SQL** (`@google-cloud/cloud-sql-connector`, `startLocalProxy`) qui ouvre une socket Unix dans `/tmp/cloudsql` et relaie la connexion, chiffrée et authentifiée par IAM, vers l'instance. Pas de réseau autorisé à ouvrir, pas d'IP fixe.
- Variable `CLOUD_SQL_INSTANCE` (dans `apphosting.yaml`, disponible au runtime seulement).
- Secret `isoteams-database-url` : `postgresql://isoteams:MOT_DE_PASSE@localhost/isoteams?host=/tmp/cloudsql` (encoder en URL les caractères spéciaux du mot de passe : `@` → `%40`, `/` → `%2F`, `:` → `%3A`, `#` → `%23`…).
- Le compte de service d'exécution du backend App Hosting doit avoir le rôle **Client Cloud SQL** (`roles/cloudsql.client`) sur le projet.
Source : https://www.npmjs.com/package/@google-cloud/cloud-sql-connector

### Migrations
`prisma migrate deploy` n'est **pas** lancé au build (Cloud Build n'a pas accès à Cloud SQL). Avant de pousser sur `main` un commit qui contient une nouvelle migration, l'appliquer depuis un poste :
```bash
gcloud auth application-default login          # compte ayant le rôle Client Cloud SQL
./cloud-sql-proxy --port 5432 isoteams-c267c:europe-west4:isoteams-pg
# dans un autre terminal, à la racine du dépôt :
DATABASE_URL='postgresql://isoteams:MOT_DE_PASSE@127.0.0.1:5432/isoteams' npx prisma migrate deploy
```
Depuis Cloud Shell, `bash scripts/migrate-prod.sh` fait la même chose sans afficher le mot de passe.

**Ordre à respecter à chaque mise en ligne qui contient une migration** :
1. Se placer sur la branche à mettre en ligne (`git switch <branche>`, `git pull`) : lancé depuis `main`, le script ne voit pas les nouvelles migrations. Il affiche la branche utilisée.
2. Faire une sauvegarde de la base (ci-dessous).
3. Appliquer les migrations.
4. Fusionner dans `main` : le site se met à jour seul. L'inverse (le code avant la migration) met toutes les pages en erreur.

### Sauvegardes et retour en arrière
- Le plus simple, depuis Cloud Shell : `bash scripts/sauvegarder-prod.sh` (sauvegarde dans `~/sauvegardes`, puis essai de restauration dans une base jetable).
- À la main, avec `pg_dump` de la **même version majeure** que la base (18), à travers le tunnel : `pg_dump "$DATABASE_URL" --format=custom --file=isoteams-AAAA-MM-JJ.dump`. Restauration : `pg_restore --clean --if-exists --no-owner --dbname "$DATABASE_URL" fichier.dump`.
- Sauvegardes automatiques et restauration à un instant donné : Console Google Cloud > SQL > instance > Sauvegardes. Pendant l'essai gratuit de Firebase SQL Connect, les activer met fin à l'essai : vérifier avant d'agir (https://firebase.google.com/docs/sql-connect/pricing).
- Les fichiers déposés sont dans Cloud Storage, pas dans la base : activer la suppression réversible (« soft delete ») ou la gestion des versions sur le bucket.
- Revenir à la version précédente du site : Console Firebase > App Hosting > Déploiements > Restaurer. Les migrations ne sont pas défaites ; elles sont écrites pour que l'ancien code continue de fonctionner.
- Alerte de panne : `bash scripts/alerte-prod.sh adresse@exemple.fr` depuis Cloud Shell. Google interroge `/api/sante` toutes les 5 minutes et envoie un e-mail si le site ou la base ne répond plus. Gratuit à ce rythme ; l'alerte devrait coûter environ 0,35 $ par mois à partir de septembre 2027 (https://cloud.google.com/stackdriver/pricing).
- Couper la mise en ligne automatique : Console Firebase > App Hosting > Paramètres > Déploiement > déploiements automatiques.

Le même tunnel sert pour `npm run admin:create` (§5). Ne jamais lancer `npm run db:exemple` sur la base de production.
Source : https://cloud.google.com/sql/docs/postgres/connect-auth-proxy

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
Console Firebase > App Hosting > Créer un backend > relier le dépôt GitHub `isocom-fr/IsoTeam`, branche `main`, dossier racine `/`. Chaque push sur `main` redéploie. Le build exécute seulement `next build` : les migrations se lancent à part (§2, « Migrations »). Région du backend : `europe-west4`, la même que la base.

## 5. Premier administrateur
Depuis un poste ayant accès à la base :
```bash
DATABASE_URL="..." ADMIN_EMAIL=prenom.nom@iso-com.fr ADMIN_NAME="Prénom Nom" ADMIN_PASSWORD='...' npm run admin:create
```
Il n'existe aucun compte de démonstration. Le script de données d'exemple (`db:exemple`) est réservé au développement local et refuse de s'exécuter en production.

## 6. Domaine et SSO
Ajouter le domaine personnalisé dans App Hosting, puis l'URI `https://DOMAINE/api/auth/callback/google` dans le client OAuth Google (voir README).
