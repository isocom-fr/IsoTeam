# IsoTeams

Espace de travail d'équipe aux couleurs Isocom : équipes, canaux, publications avec objet et fils de réponses, conversations privées (1:1 et groupes), mentions, réactions, fichiers, flux d'activité, recherche et administration des comptes et des accès. Voir [PLAN.md](PLAN.md) pour le modèle de données, les écrans et le périmètre.

## Aperçu

| | |
|---|---|
| ![Canal](docs/apercu/1-canal-publications.png) | ![Fil](docs/apercu/2-fil.png) |
| ![Notifications](docs/apercu/38-notifications-filtres.png) | ![Recherche](docs/apercu/4-recherche.png) |
| ![Administration › Fichiers](docs/apercu/36-admin-fichiers.png) | ![Accueil](docs/apercu/6-accueil.png) |

| ![Conversation](docs/apercu/8-conversation.png) | ![Administration](docs/apercu/9-admin-utilisateur.png) |
| ![Raccourcis](docs/apercu/11-raccourcis.png) | ![Barre latérale](docs/apercu/12-admin-barre-laterale.png) |
| ![Connexion Google](docs/apercu/13-connexion-google.png) | ![Notifications par e-mail](docs/apercu/14-notifications-email.png) |
| ![E-mail de mention](docs/apercu/15-email-mention.png) | ![Fusion de canaux](docs/apercu/16-fusion-canal.png) |
| ![Canal fusionné](docs/apercu/17-canal-fusionne.png) | ![Récapitulatif](docs/apercu/18-email-recapitulatif.png) |
| ![Émojis](docs/apercu/19-emojis.png) | ![GIF](docs/apercu/20-gif.png) |

![Mobile](docs/apercu/7-mobile.png)
![Mobile conversations et administration](docs/apercu/10-mobile-conversation-admin.png)

## Lancer en local

Node 20+ et Postgres 14+.

```bash
cp .env.example .env            # renseigner DATABASE_URL et AUTH_SECRET
npm install
npm run setup                   # applique les migrations
ADMIN_EMAIL=vous@iso-com.fr ADMIN_NAME="Prénom Nom" ADMIN_PASSWORD='...' npm run admin:create
npm run dev
```

Ouvrir http://localhost:3000 et se connecter avec ce compte administrateur, puis créer les utilisateurs et les équipes dans **Administration**. Il n'y a aucun compte de démonstration.

Pour développer avec des données d'exemple fictives (efface toute la base, refusé en production) : `ISOTEAMS_DONNEES_EXEMPLE=oui npm run db:exemple`.
Essais sur cette même base, après `npm run build` (ils la modifient ; lancés à chaque envoi de code sur GitHub) : `ISOTEAMS_BASE_JETABLE=oui npm run test:base`.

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
| `GOOGLE_GMAIL` | non | `true` affiche le nombre de mails non lus (boîte de réception Gmail) sur le raccourci Mail de la barre latérale (droit `gmail.labels`, voir plus bas) |
| `GOOGLE_CALENDAR` | non | `true` affiche l'agenda Google de chacun dans l'onglet Agenda (lecture seule, nécessite le SSO Google, voir plus bas) |
| `STORAGE_DRIVER=gcs` + `GCS_BUCKET` | Firebase | Fichiers dans Cloud Storage for Firebase |
| `MAIL_DRIVER` | non | `gmail` (API Gmail, compte de service + délégation, variable `GMAIL_SENDER`) ou `smtp` pour envoyer les notifications ; `console` (défaut en dev) écrit les e-mails dans `.data/mails` ; `off` (défaut en production) n'envoie rien |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | avec `smtp` | Serveur d'envoi ; port 465 = TLS direct, 587 = STARTTLS |
| `APP_URL` | avec `smtp` | Adresse publique du site, utilisée dans les liens des e-mails |
| `CRON_SECRET` | non | Protège `POST /api/cron/mail`, qui relance les e-mails en échec |
| `KLIPY_API_KEY` | non | Active le bouton GIF dans les messages (clé créée sur partner.klipy.com/api-keys). Sans clé, le bouton n'apparaît pas |
| `KLIPY_CONTENT_FILTER` | non | Filtre de contenu KLIPY : `off`, `low`, `medium` ou `high` (défaut, le plus strict) |
| `ALLOW_SIGNUP` | non | `true` rouvre l'inscription publique. Par défaut fermée : les comptes sont créés dans Administration. Lu au build : rebuild après changement |

## Déployer

Le stockage disque local ne survit pas sur un hébergement serverless : en production il faut `STORAGE_DRIVER=supabase` (ou un autre adaptateur `StorageProvider`).

**Vercel + Supabase**
1. Créer un projet Supabase, copier la chaîne Postgres (pooler pour `DATABASE_URL`) et créer un bucket Storage **privé** `isoteams-files`.
2. Importer le dépôt dans Vercel et définir `DATABASE_URL`, `AUTH_SECRET`, `STORAGE_DRIVER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET`.
3. Lancer les migrations une fois : `DATABASE_URL=... npx prisma migrate deploy`.
4. Vercel limite le corps des requêtes à environ 4,5 Mo : les gros fichiers demanderaient un envoi direct vers le bucket (non fait).

**Firebase App Hosting** : voir [DEPLOIEMENT-FIREBASE.md](DEPLOIEMENT-FIREBASE.md).

**Serveur Node / VM / Docker** : `npm ci && npx prisma migrate deploy && npm run build && npm start`, avec `AUTH_TRUST_HOST=true`. Le stockage local fonctionne si `LOCAL_STORAGE_DIR` est sur un volume persistant.

## Connexion Google Workspace (SSO)

1. Google Cloud Console du projet (celui de Firebase convient) > API et services > Écran de consentement OAuth : type **Interne**, ce qui limite déjà la connexion aux comptes de votre Workspace.
2. Identifiants > Créer un ID client OAuth > Application Web. URI de redirection autorisée : `https://VOTRE-DOMAINE/api/auth/callback/google` (et `http://localhost:3000/api/auth/callback/google` pour tester en local).
3. Renseigner `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` et `GOOGLE_WORKSPACE_DOMAIN=iso-com.fr`, puis redémarrer.

Règles : pas de création automatique de compte. L'admin crée le compte avec la même adresse (mot de passe facultatif quand le SSO est actif) ; un compte inconnu, désactivé ou hors domaine est refusé avec un message clair. Les libellés de la console Google changent souvent : vérifie-les au moment de la configuration.

## Mails non lus (Gmail)

Sur ordinateur, le raccourci **Mail** de la barre latérale (lien vers `mail.google.com`) affiche le nombre de conversations non lues de la boîte de réception Gmail de la personne connectée. Le chiffre est relu toutes les 60 secondes et au retour sur l'onglet, avec un cache serveur de 2 minutes par personne. Sur téléphone, il apparaît sur l'icône Mail de la rubrique « Applications » du menu de l'avatar. Il ne s'ajoute pas aux pastilles de l'onglet ni de l'icône de l'application.

Activation (une fois, par un administrateur) :
1. SSO Google configuré, écran de consentement **Interne**.
2. Google Cloud Console > API et services > Bibliothèque : activer **Gmail API**.
3. Écran de consentement OAuth > Accès aux données : ajouter `https://www.googleapis.com/auth/gmail.labels` (droit non sensible : libellés et compteurs, aucun contenu de mail).
4. Définir `GOOGLE_GMAIL=true` et redéployer.

Chacun clique ensuite une fois sur « Afficher mes mails non lus » dans Mon compte. Le jeton Google est celui de l'agenda (même chiffrement) : le bouton de connexion de l'agenda demande aussi ce droit, et se déconnecter de l'un coupe l'autre. IsoTeams ne lit que le compteur du libellé « Boîte de réception » (`threadsUnread`).

## Agenda Google

L'onglet **Agenda** affiche l'agenda Google de la personne connectée, en lecture seule : vues jour, semaine de travail et semaine, mini-calendrier, prochains rendez-vous avec le bouton Meet, lien « Ouvrir dans Google Agenda » pour créer ou modifier. Les agendas affichés sont ceux cochés dans Google Agenda (10 au plus), en heure de Paris. Les événements annulés et ceux refusés par la personne sont masqués. La page se recharge toutes les 5 minutes.

Activation (une fois, par un administrateur) :
1. SSO Google configuré (section précédente), écran de consentement **Interne**.
2. Google Cloud Console > API et services > Bibliothèque : activer **Google Calendar API**.
3. Écran de consentement OAuth > Accès aux données (ou « Champs d'application ») : ajouter `https://www.googleapis.com/auth/calendar.events.readonly`, `https://www.googleapis.com/auth/calendar.calendarlist.readonly` et, pour les réunions et les réponses aux invitations, `https://www.googleapis.com/auth/calendar.events.owned`.
4. Définir `GOOGLE_CALENDAR=true` et redéployer.

Chacun clique ensuite une fois sur « Connecter mon agenda Google » dans l'onglet Agenda et accepte l'accès. Sécurité : seul l'accès en lecture est demandé ; le jeton de rafraîchissement est chiffré en base (AES-256-GCM, clé dérivée d'`AUTH_SECRET`) et n'est jamais envoyé au navigateur ; « Déconnecter mon agenda Google » le supprime et le révoque chez Google. Changer `AUTH_SECRET` oblige chacun à reconnecter son agenda. Un accès retiré côté Google (compte Google ou console d'administration Workspace) ramène simplement à l'écran de connexion.

À vérifier avant d'activer : avec un écran de consentement **Interne**, Google n'impose pas sa procédure de vérification pour ce champ d'application sensible ; avec un écran **Externe**, elle est obligatoire. Les libellés de la console changent souvent.

## Tâches

Module Kanban intégré (portage des fonctions de Planka Community 2.3.1, réécrites). **Tous les projets** : galerie avec favoris et recherche ; **Mes tâches** : projet personnel créé à la première visite, visible de vous seul ; **Cartes qui me sont attribuées** : toutes vos cartes, échéances proches en premier.

- **Droits** : les gestionnaires d'un projet voient tous ses tableaux, en créent et gèrent les membres (« Partager ») ; un membre de tableau est éditeur (modifie) ou lecteur (consulte). Un projet personnel n'est jamais visible des autres, administrateurs compris.
- **Tableau** : « + » dans l'en-tête de chaque liste pour ajouter une carte en haut (Entrée pour enchaîner, Échap pour fermer) ; glisser-déposer des cartes et des listes à la souris, au clavier (Espace, flèches, Espace) ou par appui long sur téléphone ; un clic sur le nom d'une liste la renomme, ⋯ pour sa couleur ou la supprimer.
- **Carte** : titre, description, échéance (heure de Paris) avec case « Terminée », étiquettes du tableau, membres, déplacer (y compris vers un autre tableau du projet : les étiquettes ne suivent pas), dupliquer, copier le lien, supprimer.
- **Téléphone** : une liste par écran, défilement horizontal aimanté.
- **Checklists** (lot T2) : plusieurs par carte, éléments à cocher, attribuables à une personne, réordonnables (Monter / Descendre), « Masquer les terminés » ; l'avancement (☑ 2/4) s'affiche sur la tuile.
- **Pièces jointes** : fichiers (10 par envoi, `MAX_UPLOAD_MB`, glisser-déposer sur la carte) ou liens ; la première image devient la couverture de la tuile. Téléchargement vérifié contre l'accès au tableau ; la suppression d'une carte, liste, tableau ou projet efface aussi les fichiers du stockage.
- **Commentaires** : « @ » propose les personnes du tableau ; les lecteurs peuvent commenter ; chacun modifie ses commentaires, l'auteur ou un gestionnaire les supprime. **Historique** (« Afficher l'historique ») : création, déplacements, affectations, échéances, pièces jointes, éléments terminés.
- **Suivre** une carte : on suit automatiquement les cartes qu'on crée ou commente. Notifications (dans Notifications, filtre Tâches, et par e-mail selon les préférences) : affectation à une carte, mention dans un commentaire, nouveau commentaire ou déplacement d'une carte suivie ou dont on est membre. Le volet de droite des Notifications affiche la carte et permet de répondre sur place.
- **Créer une tâche** depuis le menu ⋯ d'un message (canal ou conversation) : carte en haut de « Mes tâches › À faire », avec un lien vers le message d'origine.
- **Recherche** : la recherche globale couvre aussi les tâches (titre, description, commentaires, éléments de checklist), limitée aux tableaux auxquels on a accès ; le projet personnel d'un autre n'apparaît jamais.
- **Vues** (lot T3) : Tableau (Kanban), Grille (toutes les cartes en tuiles) ou Liste (tableau triable par carte, liste ou échéance, avec une colonne par champ personnalisé). La vue choisie et les filtres restent dans l'adresse : on peut les partager.
- **Filtres** : membres (« Mes cartes », une personne, « Sans membre »), étiquettes, échéance (en retard, aujourd'hui, 7 prochains jours, sans échéance, terminée) et texte. Tant qu'un filtre est actif, le glisser-déposer est désactivé (les positions affichées ne sont pas complètes).
- **Chronomètre** par carte : démarrer, arrêter, corriger (h:mm), remettre à zéro ; le temps tourne en direct sur la tuile.
- **Champs personnalisés** par tableau (« Gérer les champs » dans une carte) : texte libre (n° de commande, client…), affichables sur la tuile.
- **Archives et corbeille** : « Archiver » range une carte (ou toutes les cartes d'une liste) sans la supprimer ; « Supprimer » met la carte à la corbeille. Les deux panneaux de la barre du tableau permettent de restaurer ; la suppression définitive se fait depuis la corbeille (« Supprimer définitivement » ou « Vider la corbeille »), pièces jointes comprises. Les cartes à la corbeille n'apparaissent ni dans la recherche ni dans les notifications.
- Tant que le raccourci d'administration « Tâches » existe (ancien outil), la galerie affiche un lien vers lui ; supprimez ce raccourci une fois l'import fait.

Les couleurs d'étiquettes et les dégradés de fond reprennent ceux de Planka (même identifiants, pour l'import). Planka est distribué sous licence PLANKA Community ; ce module en est une réécriture pour un usage interne.

### Import depuis Planka 2.x

Script en ligne de commande, `prisma/import-planka.ts`. Il lit une copie de la base Planka (jamais modifiée) et écrit dans la base IsoTeams désignée par `DATABASE_URL`.

1. Restaurer le dump Planka dans une base **séparée** (par exemple `createdb planka_import` puis `pg_restore -d planka_import dump` ou `psql planka_import < dump.sql`).
2. Récupérer le dossier des pièces jointes de Planka (`private/attachments` du volume de données ; un sous-dossier par fichier).
3. Simulation (rien n'est écrit, le rapport liste ce qui serait importé et les problèmes) :
   ```bash
   PLANKA_DATABASE_URL="postgresql://…/planka_import" npm run import:planka -- --fichiers /chemin/vers/private/attachments --fonds /chemin/vers/public/background-images
   ```
4. Import réel : même commande avec `--appliquer`. Pour la production, faire d'abord une sauvegarde de la base IsoTeams. Les fichiers sont copiés vers le stockage configuré (`STORAGE_DRIVER`).

Règles appliquées :
- **Comptes** rapprochés par e-mail (sans tenir compte des majuscules). Une personne de Planka absente d'IsoTeams devient un compte **désactivé** (pour garder l'auteur des cartes et commentaires) ; l'administration peut l'activer ensuite.
- Projets partagés, gestionnaires, favoris, tableaux, membres (éditeur ou lecteur), étiquettes, listes, cartes (échéance, chronomètre, couverture), membres et abonnements des cartes, checklists, pièces jointes (fichiers et liens), commentaires (les mentions deviennent « @Prénom Nom »), historique.
- Cartes des listes « Archive » et « Corbeille » de Planka : archivées ou à la corbeille dans IsoTeams, rangées dans leur liste d'origine (ou la première liste du tableau).
- Champs personnalisés des tableaux : repris (préfixés du nom du groupe s'il y en a plusieurs) ; champs propres à une carte : ajoutés à la fin de sa description.
- **Notifications** : seules celles des 30 derniers jours, avec leur état lu / non lu ; les plus anciennes ne sont pas reprises (équivalent à « lues »). L'import n'envoie aucun e-mail.
- **Images de fond des projets** : avec `--fonds /chemin/vers/public/background-images` (dossier du volume de données de Planka), l'image de chaque projet est copiée dans le stockage d'IsoTeams ; sans l'option, ou si le fichier manque, le projet garde le dégradé par défaut (signalé dans le rapport). On peut aussi choisir une image dans Paramètres du projet › Fond.
- Non repris : réglages personnels de Planka, webhooks.
- **Relançable** : chaque élément importé est noté dans la table `ImportMap` ; un nouveau passage n'ajoute que ce qui manque et ne modifie pas ce qui a déjà été importé.

## Agents IA (MCP)
Serveur MCP intégré à l'adresse `/api/mcp`, pour Claude Code (jeton personnel) et Claude.ai (connecteur OAuth). Fermé par défaut.
- Administration › Agents IA (MCP) : ouvrir l'interrupteur, autoriser les personnes une par une, cocher « Peut proposer des messages » et « Peut créer et modifier des tâches », exclure des équipes ou des canaux, consulter le journal des appels.
- Mon compte › Agents IA (visible seulement pour une personne autorisée) : accepter l'avertissement, choisir les conversations visibles, créer ou révoquer un jeton (la commande Claude Code est affichée avec le jeton, une seule fois).
- L'agent lit avec les droits de la personne et ne publie jamais seul : ses messages, réactions, affectations et commentaires sont des propositions validées dans IsoTeams.
- Connecteur Claude.ai : voir `docs/connecteur-claude.md`.
- Recette locale (base de test uniquement) : `bash scripts/mcp-recette/setup.sh` puis `bash scripts/mcp-recette/run.sh`.

## Raccourcis de la barre latérale

Ordre de la barre latérale : Notifications, Messages, Équipes, Tâches, Agenda, Administration (admins seulement), puis, après un séparateur, les raccourcis externes.

Administration > Barre latérale : nom, adresse, icône (liste intégrée ou image par URL), ordre, affichage. Ouverture dans un nouvel onglet. Par défaut : Mail (`https://mail.google.com/a/iso-com.fr`), Tâches (`https://task.iso-com.fr`), Production (`https://isocom26.github.io/stockbadge/?v=2`), Téléphonie (`https://3cx-isocom.intuidis.com:5001/`, ajouté par migration). Les raccourcis nommés « Agenda » ou « Tâches » sont masqués de la barre : les modules intégrés les remplacent (le raccourci Tâches reste utilisé par la page Tâches provisoire jusqu'au lot T1).

## Fichiers (administration)

Les onglets Fichiers et À propos des canaux sont retirés ; les fichiers restent visibles dans les messages, et les paramètres du canal (renommer, fusionner, supprimer) passent derrière le bouton ⚙ de l'en-tête. **Administration › Fichiers** sert à purger les fichiers lourds : filtres par nom, type et taille, tri par Nom, Emplacement, Partagé par, Modifié et Taille (taille décroissante par défaut, 500 lignes au plus), sélection multiple et « Supprimer la sélection » après confirmation. La suppression est définitive : le fichier disparaît des messages et du stockage.

## Notifications par e-mail

**Administration › Notifications** fixe, pour chaque type d'e-mail (mentions, réponses, messages privés, ajout à une équipe, tâches), la valeur par défaut de tous les utilisateurs et peut la **verrouiller** : la valeur s'impose alors à tous et disparaît des choix personnels. « Effacer les choix personnels » remet tout le monde sur la valeur par défaut pour un type. À la migration, les préférences restées à « oui » suivent désormais la valeur par défaut ; les « non » choisis sont conservés.

Chacun règle ensuite dans **Mon compte > Notifications par e-mail**, sur le modèle de Teams :
- un choix rapide : « Toutes les activités » (défaut), « Messages privés et mentions », « Aucun e-mail » ou « Personnalisé » (mentions, réponses à ses publications ou à celles où il a répondu, messages privés limités à un e-mail toutes les 30 minutes par conversation, ajout à une équipe, tâches) ; les types verrouillés sont affichés à part (« Fixé par l'administrateur ») ;
- « Quand j'utilise IsoTeams » (activé par défaut) : pas d'e-mail si l'application est ouverte, visible et utilisée depuis moins de 3 minutes sur un de ses appareils ;
- « Période de tranquillité » (activée par défaut, 19 h à 7 h et tout le week-end, heure de Paris) : les e-mails sont mis en attente puis envoyés à la fin de la période, regroupés en un seul récapitulatif s'il y en a plusieurs.

Fonctionnement : l'e-mail est d'abord enregistré dans la table `EmailOutbox`, puis envoyé juste après la réponse HTTP (`after()` de Next.js). En cas d'échec, il est retenté avec un délai croissant, 5 fois au maximum. Les récapitulatifs de fin de période de tranquillité et les e-mails restés en attente après un arrêt du serveur ne partent que si la file est relancée : appeler toutes les 10 minutes `POST /api/cron/mail` avec l'en-tête `Authorization: Bearer $CRON_SECRET` (Cloud Scheduler sur Firebase).

## Notifications sur l'appareil

**Pastille dans l'onglet** : le titre devient « (3) IsoTeams » et l'icône de l'onglet porte une pastille chiffrée. Le nombre additionne les notifications non lues et les conversations privées non lues ; il est relu à l'affichage de l'onglet, à chaque changement de page et toutes les 30 s (`GET /api/badge`).

**Application installable** : manifeste (`src/app/manifest.ts`), icônes (`public/icons`, `src/app/apple-icon.png`) et service worker (`public/sw.js`, sans cache). Sur iPhone : Safari › Partager › « Sur l'écran d'accueil » ; sur Android et ordinateur : « Installer l'application » dans Chrome ou Edge.

**Notifications système (Web Push)** : mentions, réponses, messages privés, ajout à une équipe et tâches, même IsoTeams fermé (en bas à droite sous Windows, en haut à droite sur Mac, écran verrouillé du téléphone). Mêmes événements que les e-mails, mais indépendants des choix d'e-mails ; pas de notification si IsoTeams est ouvert et utilisé (3 min), ni pendant la période de tranquillité de la personne. Chaque appareil s'active depuis le bandeau proposé dans IsoTeams ou Mon compte (bouton « Envoyer une notification de test »). Sur iPhone/iPad (iOS 16.4+), uniquement depuis l'application ajoutée à l'écran d'accueil. Clés VAPID : `VAPID_PUBLIC_KEY` (variable), `VAPID_PRIVATE_KEY` (secret `isoteams-vapid-private`), générées par `npx web-push generate-vapid-keys`. Les abonnements expirés (404/410) sont supprimés automatiquement.

**Pastille sur l'icône de l'application installée** : nombre de non-lus via l'API Badging, mis à jour par l'application ouverte et par chaque notification push. iPhone/iPad : nécessite l'autorisation des notifications ; ordinateur : Chrome ou Edge, application installée ; Android : le système affiche un point, pas de nombre.

Administration › Notifications › « Sur l'appareil » : chaque canal (onglet, notifications système, icône) peut être coupé pour tous (« Activé »), avoir une valeur par défaut, être verrouillé, et les choix personnels peuvent être effacés. Chacun règle les canaux libres dans Mon compte.

## Émojis et GIF

Dans les publications, les réponses et les conversations :
- **Émojis** : sélecteur par catégories (Smileys, Gestes, Cœurs et symboles, Travail, Nourriture et fête, Nature et météo), recherche en français (« merci », « bravo », « colis »…), onglet « Récents » mémorisé sur l'appareil. Les émojis tapés directement au clavier fonctionnent aussi.
- **GIF** : recherche KLIPY (tendances à l'ouverture), aperçu avant envoi, texte et GIF dans le même message. La recherche passe par le serveur (`/api/gifs`), la clé n'est jamais envoyée au navigateur ; KLIPY reçoit un identifiant d'utilisateur haché, jamais le nom ni l'e-mail. Seules les images du CDN KLIPY (`static*.klipy.com`) sont affichées en ligne ; tout autre lien d'image reste un simple lien.
- Dans les aperçus, la recherche, l'activité et les e-mails, un GIF apparaît comme « [GIF] ».

À savoir : les images GIF sont chargées directement depuis les serveurs de KLIPY par le navigateur de chacun (KLIPY voit donc l'adresse IP des personnes qui affichent un GIF). La clé de test KLIPY est limitée à 100 appels par heure ; la clé de production se demande dans le Partner Panel. Désactiver les publicités pour la clé dans le Partner Panel (« Update App Details ») : le serveur écarte de toute façon les résultats qui ne sont pas des GIF. La mention « Propulsé par KLIPY » est affichée dans le sélecteur ; vérifier les règles d'attribution de KLIPY (docs.klipy.com/attribution) avant la mise en production.

## Messages : mise en forme, épinglés, enregistrés, lecture

- **Mise en forme** (bouton « Mise en forme » ou raccourcis) : gras (Ctrl+B), italique (Ctrl+I), souligné (Ctrl+U), barré, titre, listes à puces et numérotées, citation, code, liens. Entrée envoie, Maj+Entrée va à la ligne ; dans une liste, Entrée crée un nouvel élément et Ctrl+Entrée envoie.
- **Sécurité** : le HTML produit par l'éditeur est nettoyé côté serveur avec une liste blanche stricte (`src/lib/rich.ts`, bibliothèque sanitize-html) avant l'enregistrement, puis de nouveau à l'affichage. Pas de script, pas d'attribut d'événement, pas de style, liens `http`, `https` et `mailto` seulement, images limitées aux GIF du CDN KLIPY. Le texte brut est recalculé par le serveur (recherche, mentions, e-mails, aperçus). Un message sans mise en forme est stocké en texte brut, comme avant.
- **Important** (bouton « ! ») : publication ou message privé mis en évidence en rouge ; l'e-mail porte « [Important] » et, en conversation privée, passe outre la limite d'un e-mail toutes les 30 minutes.
- **Menu « … » d'un message** : Enregistrer (retrouvé dans **Menu du compte › Éléments enregistrés**), Épingler (bandeau « Épinglé » en haut du canal ou de la conversation, 10 au plus), Marquer comme non lu (conversation), Modifier, Supprimer.
- **Annuler une suppression** : le message disparaît aussitôt pour tout le monde ; la personne qui l'a supprimé voit « Annuler » pendant 10 minutes, puis le message est effacé définitivement (purge par `/api/cron/mail` et à chaque suppression).
- **Confirmations de lecture** (conversations privées, actives pour tous) : « Envoyé » puis « Vu » sous mon dernier message, « Lu par X sur Y » dans un groupe ; icône sur chacun de mes messages. Un message n'est compté comme lu que si l'onglet est visible. « Marquer comme non lu » ne retire pas le « Vu » déjà donné.
- **Canaux suivis** : la cloche « Suivre » dans l'en-tête d'un canal (désactivée par défaut) fait arriver chaque nouvelle publication de ce canal dans Notifications (« Camille a publié un nouveau message », filtre Équipes). Les réponses n'en créent pas. Après une fusion de canaux, les abonnés suivent le canal cible.
- **Notifications** : cliquer une notification l'ouvre dans le volet de droite, sans quitter la liste : le fil de la publication pour un canal, la conversation complète pour un message (le message mentionné ou réagi est mis en évidence, on peut répondre directement).
- **Non-lus** : filtre « Non lus » et « Tout marquer comme lu » dans Messages et Notifications, « Marquer comme non lu » sur une conversation, un message ou une notification. Pastille du nombre de notifications non lues sur l’icône Notifications.
- **Statut** (menu du compte) : message avec durée (1 h, 4 h, aujourd'hui, cette semaine, sans fin) et lieu du jour « Au bureau » ou « À distance », affichés dans l'en-tête des conversations à deux. Le lieu s'efface tout seul le lendemain (heure de Paris).

## Mentions de groupe

Dans un canal, après « @ » : **@canal** et **@équipe** préviennent tous les membres de l'équipe ; les groupes créés dans **Administration › Groupes de mention** (par exemple @prod, @commerciaux) préviennent leurs membres qui font partie de l'équipe. Ils reçoivent la mention dans Notifications (« Julie a mentionné @prod ») et par e-mail selon leurs préférences. Les identifiants canal, equipe, équipe, channel, team et tous sont réservés.

## Fusion de canaux

Dans les **Paramètres du canal** (bouton ⚙) : « Fusionner ce canal dans un autre ». Les publications, réponses, réactions et fichiers sont déplacés dans le canal choisi (date d'origine conservée, mention « Déplacé depuis « ancien canal » »), le canal source est supprimé et son ancienne adresse redirige vers le canal cible, y compris après plusieurs fusions successives.
- Propriétaire de l'équipe : vers un canal de la même équipe.
- Administrateur : vers n'importe quelle équipe (les contenus deviennent visibles des membres de l'équipe cible).
- Le canal Général ne peut pas être fusionné dans un autre (il peut recevoir une fusion). L'opération est irréversible.

## Premier administrateur

L'inscription étant fermée, créez le premier compte admin :

```bash
ADMIN_EMAIL=prenom.nom@isocom.fr ADMIN_NAME="Prénom Nom" ADMIN_PASSWORD='un-mot-de-passe-solide' npm run admin:create
```

La commande promeut aussi un compte existant. Ensuite, tout se gère dans **Administration** (menu du rail ou menu du compte) : création des utilisateurs avec mot de passe provisoire, rôle admin, accès Membre/Propriétaire par équipe, réinitialisation de mot de passe, désactivation. Chacun change son mot de passe dans **Mon compte**.

## Organisation du code
- `src/app` routes (`(auth)`, `(app)`, groupe `(app)/(equipes)` pour le panneau Équipes et canaux), `src/app/api` envoi, téléchargement, auth
- `src/lib/actions.ts` actions serveur (toutes les vérifications de droits), `src/lib/session.ts` aides d'authentification
- `src/lib/storage` interface de stockage + adaptateurs local et Supabase
- `src/components` messages, fils, réactions, compositeur avec mentions
- `prisma/` schéma, migrations, seed (génère de vrais PNG/SVG/PDF/CSV/Markdown)
