# Passation : déployer IsoTeams sur Firebase avec Claude in Chrome

À coller dans une session **Claude Desktop** sur ton ordinateur, avec l'extension **Claude in Chrome** connectée et ton compte Google Isocom ouvert dans Chrome.

---

Tu m'aides à déployer l'application **IsoTeams** sur Firebase en pilotant mon Chrome. Je suis administrateur du projet. Réponds en français.

## Contexte
- Application : Next.js 16 (App Router) + Prisma 6 + PostgreSQL + Auth.js v5. Dépôt GitHub **`isocom-fr/IsoTeam`**, branche `main`. Le dépôt contient déjà `apphosting.yaml`, `DEPLOIEMENT-FIREBASE.md` et le README : lis-les avant de commencer.
- Projet Firebase : **`isoteams-c267c`**.
- Décisions prises :
  - tout chez Firebase, avec :
    - **App Hosting** pour l'application, déployée automatiquement à chaque push sur `main` ;
    - **SQL Connect** pour la base (instance Cloud SQL for PostgreSQL, à laquelle Prisma se connecte directement, sans l'API GraphQL) ;
    - **Cloud Storage for Firebase** pour les fichiers (`STORAGE_DRIVER=gcs`).
  - Aucun compte de démonstration, inscription publique fermée, création d'équipe réservée aux admins.
  - SSO Google Workspace (domaine `iso-com.fr`) à activer **à la fin**, une fois l'URL du site connue.

## Règles
- **Je valide moi-même** : le passage au forfait Blaze, le moyen de paiement et toute action payante ou irréversible. Tu ne saisis jamais de données bancaires.
- **Aucun secret dans le chat ni dans le dépôt** (mots de passe, chaîne de connexion, `AUTH_SECRET`, client secret Google). Je les saisis moi-même, dans la console ou dans mon terminal.
- Ne lance **jamais** `npm run db:exemple` sur la base de production : ce script efface toute la base.
- Avant chaque étape : dis-moi ce que tu vas faire et pourquoi. Après chaque étape : fais une capture et vérifie le résultat.
- Si un écran ne correspond pas à ce qui est décrit ici (la console Firebase change souvent), arrête-toi et demande-moi.

## Étapes
1. **Forfait Blaze** : je fais le passage moi-même. Ensuite, mets une alerte budgétaire de 20 €/mois dans Google Cloud, rubrique Facturation, puis Budgets et alertes.
2. **Région** : compare les régions proposées par App Hosting et par SQL Connect. Propose-moi une région européenne commune et attends ma validation.
3. **SQL Connect** : crée le service et l'instance dans cette région.
   - **Refuse** que SQL Connect gère le schéma ou les migrations : c'est Prisma qui s'en charge (`bash scripts/migrate-prod.sh`, lancé à la main : jamais au build).
   - Garde l'essai gratuit **sans rien modifier**. Toute modification (taille, IP privée, sauvegardes) fait sortir de l'essai.
   - Note le nom de l'instance, le nom de la base et le nom de connexion (`PROJET:REGION:INSTANCE`).
   - Si l'assistant exige un schéma GraphQL pour créer l'instance, arrête-toi et explique-moi les options.
4. **Utilisateur de la base** : dans Google Cloud, rubrique SQL, ouvre l'instance, puis Utilisateurs, et crée l'utilisateur `isoteams` (authentification intégrée). **Je saisis moi-même le mot de passe.**
5. **Connexion entre App Hosting et la base** : c'est le point non documenté par Firebase. Cherche dans la doc actuelle d'App Hosting et de Cloud SQL comment une app App Hosting (Cloud Run) se connecte à Cloud SQL avec Prisma : connecteur, socket `/cloudsql/...`, accès VPC, ou IP publique avec SSL obligatoire. Présente-moi les options avec leurs risques et leurs coûts, **cite tes sources**, puis attends ma décision.
6. **Storage** : clique sur Commencer, choisis le mode production (règles fermées) et la même région.
   - Confirme le nom du bucket. `apphosting.yaml` contient `isoteams-c267c.firebasestorage.app` : s'il est différent, je mettrai à jour le dépôt.
   - Vérifie que le compte de service d'App Hosting a le droit de lire et d'écrire dans ce bucket.
7. **Secrets** : je lance moi-même dans mon terminal :
   ```bash
   npm install -g firebase-tools && firebase login
   firebase apphosting:secrets:set isoteams-database-url --project isoteams-c267c
   firebase apphosting:secrets:set isoteams-auth-secret --project isoteams-c267c
   ```
   - `isoteams-database-url` : la chaîne Postgres choisie à l'étape 5.
   - `isoteams-auth-secret` : le résultat de `openssl rand -base64 32`.
8. **Backend App Hosting** : crée le backend dans la région choisie et relie GitHub `isocom-fr/IsoTeam`, branche `main`, dossier `/`, déploiement automatique activé. J'approuve moi-même l'installation de l'application GitHub de Firebase. Ensuite, donne au backend l'accès aux secrets : `firebase apphosting:secrets:grantaccess`, ou proposé automatiquement.
9. **Premier déploiement** : applique d'abord les migrations (`bash scripts/migrate-prod.sh`, depuis la branche à mettre en ligne), puis suis les journaux de build. Ils ne montrent que `next build` : le build ne touche pas à la base. En cas d'échec, lis l'erreur et propose une correction. Les corrections de code passent par un commit sur `main`.
10. **Premier administrateur** : je lance depuis mon poste, avec un accès à la base (voir l'étape 5) :
    ```bash
    DATABASE_URL='...' ADMIN_EMAIL=prenom.nom@iso-com.fr ADMIN_NAME="Prénom Nom" ADMIN_PASSWORD='...' npm run admin:create
    ```
    Puis on teste la connexion sur l'URL App Hosting.
11. **SSO Google Workspace** :
    - Dans Google Cloud, écran de consentement OAuth : type **Interne**.
    - Crée un ID client « Application Web » avec l'URI de redirection `https://URL-APP-HOSTING/api/auth/callback/google`.
    - Je crée moi-même les secrets `isoteams-google-client-id` et `isoteams-google-client-secret`.
    - Décommente les 6 lignes SSO de `apphosting.yaml`, puis commit et push.
    - Teste la connexion avec un compte `@iso-com.fr` qui existe dans IsoTeams.
12. (Facultatif) **Domaine personnalisé** dans App Hosting. Ajoute alors la nouvelle URI de redirection au client OAuth.

## À la fin
Résume ce qui fonctionne, ce qui reste à faire, les coûts attendus avec leurs sources, et tout ce que je dois vérifier.
