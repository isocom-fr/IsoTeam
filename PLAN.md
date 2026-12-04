# IsoTeams : plan

IsoTeams est un espace de travail d'équipe : des personnes appartiennent à des équipes, les équipes ont des canaux, les canaux contiennent des publications (avec objet) et leurs fils de réponses, ainsi qu'une bibliothèque de fichiers.
Charte graphique Isocom : bleu marine `#1e3151`, corail `#eb6a65`, orange `#e7711b`, polices Poppins (titres) et Open Sans (texte). Interface en français.
Note : « Teams » est aussi le nom d'un produit Microsoft ; faire vérifier le nom avant tout usage commercial. Aucun élément de marque Microsoft n'est utilisé.

## Stack
- Next.js 16 (App Router, TypeScript, Tailwind v4, Cache Components activé)
- Postgres via Prisma 6
- Auth.js v5 (identifiants : e-mail + mot de passe bcrypt, sessions JWT)
- Stockage des fichiers derrière `StorageProvider` (`src/lib/storage`) : disque local par défaut, Supabase Storage en option

## Modèle de données (`prisma/schema.prisma`)
| Modèle | Champs clés | Notes |
|---|---|---|
| User | name, email (unique), passwordHash, title, avatarColor | |
| Team | name, slug (unique), description, color, visibility PUBLIC/PRIVATE | createdBy → User |
| Membership | userId, teamId, role OWNER/MEMBER | unique (userId, teamId) |
| Channel | teamId, name, slug, description, isDefault | unique (teamId, slug) ; « Général » par défaut, non supprimable |
| Message | channelId, authorId, subject?, body, html?, parentId, editedAt | parentId = réponse ; un niveau de fil ; objet seulement sur la publication ; html = mise en forme nettoyée, body = texte brut recalculé par le serveur |
| Message / ChatMessage (lot 1) | important, pinnedAt, pinnedById, deletedAt, deletedById | suppression annulable 10 min puis purge ; épinglé = bandeau |
| SavedItem | userId, messageId? / chatMessageId? | éléments enregistrés, visibles par leur propriétaire seulement |
| ChannelFollow | userId, channelId, createdAt | canal suivi : nouvelles publications dans Notifications |
| TaskProject, TaskProjectManager, TaskProjectFavorite | projet (ownerId = projet personnel), gestionnaires, favoris | Tâches |
| TaskBoard, TaskBoardMember | tableau, membres EDITOR / VIEWER | Tâches |
| TaskList, TaskCard, TaskLabel, TaskCardLabel, TaskCardMember | positions flottantes (écart 65536, comme Planka) | Tâches ; TaskCard.coverAttachmentId (couverture), sourceUrl / sourceLabel (carte créée depuis un message) |
| TaskChecklist, TaskChecklistItem | nom, position, hideCompleted / nom, done, assigneeId | checklists (« task lists » de Planka) |
| TaskAttachment | name, url? ou storageKey, mimeType, size | lien ou fichier stocké sous `taches/<tableau>/<carte>/` |
| TaskComment, TaskAction | text, editedAt / type, data (JSON) | commentaires et historique de la carte |
| TaskCardSubscription, TaskNotification | abonné / type (comment, mention, addMember, moveCard), lu/non lu via ActivityState (clé « t-<id> ») | notifications de tâches |
| TaskCustomField, TaskCustomFieldValue | nom, position, showOnCard / valeur texte | champs personnalisés par tableau |
| TaskCard (T3) | stopwatchTotal, stopwatchStartedAt, archivedAt, trashedAt | chronomètre, archives et corbeille |
| EmailPolicy | kind, defaultOn, locked | défaut et verrouillage des e-mails par l'administrateur ; User.emailOn* nul = défaut |
| ImportMap | source, sourceId → targetId | import Planka (T4) relançable sans doublons |
| ActivityState | userId, key, read | lu / non lu d'une notification quand il diffère de User.activityReadAt |
| MentionGroup / MentionGroupMember | handle (unique), name / groupId, userId | groupes de mention gérés par l'admin |
| User (statut) | statusMessage, statusExpiresAt, workLocation, workLocationDay, activityReadAt | lieu valable pour un jour (heure de Paris) |
| Reaction | messageId, userId, emoji | unique (messageId, userId, emoji) ; 6 émojis autorisés |
| AppLink | label, url, icon, iconUrl?, position, enabled | raccourcis externes, ouverts dans un nouvel onglet |
| User.role / User.active | ADMIN/USER, actif | compte désactivé : connexion refusée, session coupée à la requête suivante |
| Conversation | title?, isGroup, directKey (unique), lastMessageAt | directKey = ids triés : un seul 1:1 par paire |
| ConversationMember | conversationId, userId, lastReadAt, seenAt, markedUnread | lastReadAt : non-lus ; seenAt : confirmations de lecture (ne recule jamais) ; markedUnread : « marquer comme non lu » sans message reçu |
| ChatMessage / ChatReaction | body, editedAt / emoji | séparés des messages de canal |
| ChannelAlias | teamId, slug, channelId | ancienne adresse d'un canal fusionné, redirigée vers la cible |
| Message.movedFrom | nom du canal d'origine | affiché « Déplacé depuis « … » » après une fusion |
| User.emailOn* | Mention, Reply, Chat, TeamAdded | préférences de notification par e-mail (choix rapides calculés à partir de ces 4 valeurs) |
| User.emailSkipWhenActive, lastSeenAt | booléen, date | pas d'e-mail si actif depuis moins de 3 min (signal envoyé par l'onglet visible et utilisé) |
| User.quiet* | Enabled, Start, End (minutes, heure de Paris), Weekend | période de tranquillité : e-mails différés (EmailOutbox.deferred) puis regroupés en récapitulatif |
| EmailOutbox | to, subject, html, text, kind, dedupeKey, attempts, nextAttemptAt, sentAt | file d'envoi durable, nouvelles tentatives |
| GoogleToken | userId, refreshEnc (chiffré), accessToken, expiresAt, scope | agenda Google en lecture seule ; supprimé à la déconnexion ou si Google refuse le jeton |
| File | teamId, channelId, uploaderId, messageId?, name, mimeType, size, storageKey | messageId nul = envoyé depuis l'ancien onglet Fichiers (retiré) |

## Écrans
| Route | Écran |
|---|---|
| `/` | Page d'accueil |
| `/login`, `/signup` | Authentification (mot de passe ou Google Workspace ; inscription fermée par défaut, aucun compte de démonstration) |
| `/activite` | Flux d'activité : réponses, mentions, réactions (30 jours), filtres, fil ouvert à droite |
| `/recherche?q=` | Recherche dans les messages, les conversations et les noms de fichiers |
| `/conversations`, `/conversations/[id]` | Conversations privées : liste avec non-lus, bulles, réactions, modifier/supprimer, participants, renommer, quitter |
| `/conversations/new?avec=` | Nouvelle conversation (sélecteur de personnes ; rouvre le 1:1 existant) |
| `/admin` | Utilisateurs : recherche, filtres, statut |
| `/admin/utilisateurs/nouveau`, `/admin/utilisateurs/[id]` | Création, profil, rôle, accès par équipe, mot de passe, désactivation |
| `/admin/equipes`, `/admin/equipes/[id]` | Toutes les équipes (privées comprises) : membres, rôles, visibilité |
| `/compte` | Notifications par e-mail, changer son mot de passe |
| `/admin/liens` | Raccourcis de la barre latérale (Mail, Tâches, Production…) : nom, URL, icône, ordre, affichage |
| `/teams` | Mes équipes + équipes publiques à rejoindre |
| `/teams/new` | Créer une équipe |
| `/t/[team]` | Vue d'équipe : canaux, membres |
| `/t/[team]/[channel]` | Publications : nouvelle publication avec objet, « Ouvrir N réponses », 2 dernières réponses, répondre, réactions, mentions |
| `/t/[team]/[channel]/fil/[id]` | Fil complet d'une publication, « Accéder au canal » |
| `/t/[team]/[channel]/files`, `/t/[team]/files` | Anciennes adresses, redirigées vers le canal ou l'équipe |
| `/t/[team]/[channel]/about` | Paramètres du canal (bouton ⚙ de l'en-tête, plus d'onglets) : statistiques, renommer, fusionner, supprimer |
| `/t/[team]/new-channel` | Créer un canal |
| `/t/[team]/settings` | Détails, membres (ajout par e-mail, rôles, retrait), quitter, supprimer |
| `/files/[id]` | Aperçu d'un fichier (image, PDF, texte, CSV) + téléchargement ; `/files` redirige vers Administration › Fichiers (admins) ou Équipes |
| `/admin/notifications` | Notifications par e-mail : valeur par défaut, verrouillage et remise à zéro des choix personnels, par type (mentions, réponses, messages privés, équipe, tâches) |
| `/admin/fichiers` | Administration › Fichiers : tous les fichiers, filtres (nom, type, taille ≥ 1/10/50 Mo), tri par Nom, Emplacement, Partagé par, Modifié, Taille ; sélection multiple et suppression définitive (base et stockage) |
| `/activite` | Notifications : filtres Tout, Non lus, @Mentions, Réponses, Réactions, Messages, Équipes, Tâches (affectations, mentions, commentaires, déplacements de cartes ; volet de droite avec la carte et ses commentaires). Volet de droite comme Teams : le fil du canal, ou la conversation complète avec le message concerné mis en évidence (réponse et réactions sur place, lien « Ouvrir dans Messages ») |

Sur ordinateur, les pages d'équipe affichent le panneau « Équipes » (vues rapides Mentions/Réponses, arborescence équipes et canaux avec date du dernier message).

## Droits
- Administrateurs : créent et désactivent les comptes, donnent les accès aux équipes, voient toutes les équipes dans l'administration. Garde-fous : on ne peut ni se désactiver ni se retirer le rôle admin, il reste toujours un admin actif et chaque équipe garde un propriétaire.
- Création d'équipe réservée aux administrateurs.
- SSO Google Workspace (Auth.js Google) : compte préalablement créé par un admin, actif, domaine `GOOGLE_WORKSPACE_DOMAIN`.
- Inscription publique fermée par défaut (`ALLOW_SIGNUP=true` pour la rouvrir).
- Conversations : visibles uniquement par leurs participants ; chacun modifie et supprime ses propres messages.
- Équipes publiques : tout utilisateur connecté peut lire et rejoindre. Équipes privées : invisibles (404) pour les non-membres.
- Les membres publient, répondent, réagissent, envoient des fichiers, créent et renomment des canaux.
- Les auteurs modifient/suppriment leurs messages ; les propriétaires peuvent supprimer tout message, fichier, canal, gérer les membres et supprimer l'équipe.
- Fusion de canaux : propriétaires dans leur équipe, administrateurs entre équipes ; Général jamais fusionné dans un autre.
- Chaque téléchargement est vérifié contre l'appartenance à l'équipe.

## Services tiers
| Service | Nécessaire ? | Par défaut en local |
|---|---|---|
| Postgres | oui | Postgres local (Supabase, Neon, RDS conviennent) |
| Supabase Storage | optionnel | `LocalDiskStorage` écrit dans `./.data/uploads` |
| KLIPY (GIF) | optionnel | bouton GIF masqué sans `KLIPY_API_KEY` |
| Serveur SMTP | optionnel | e-mails écrits dans `.data/mails` |
| Google Calendar API | optionnel | onglet Agenda inactif sans `GOOGLE_CALENDAR=true` |
Aucun service payant n'est nécessaire.

## Hors périmètre pour l'instant
- Temps réel (rafraîchissement toutes les 10 s au lieu de websockets)
- Réunions, appels, création d'événements (l'agenda Google est affiché en lecture seule) ; pièces jointes dans les conversations
- Présence (Disponible, Occupé…) affichée aux autres : le message de statut et le lieu du jour sont faits
- Réactions avec n'importe quel émoji (6 réactions fixes aujourd'hui ; le sélecteur d'émojis existe pour les messages)
- Publications de type « Annonce », favoris / canaux épinglés
- Invitations par e-mail, mot de passe oublié en libre-service, SSO Microsoft 365, journal d'audit de l'administration
- Versions de fichiers, dossiers, édition Office en ligne, antivirus
- Canaux privés dans une équipe, mode sombre

## Feuille de route issue de l'inventaire Teams (4 décembre 2026)
Inventaire fait sur un compte d'une autre organisation, puis complété sur le compte Isocom : confirmations de lecture activées chez Isocom (« Lu par X sur Y »), « Enregistrer » et « Rappelez-le moi » présents, canaux Standard / Partagé / Privé, priorités Standard et Important seulement.

**Lot 1 : fait le 4 décembre 2026** (avec la mise en forme riche et les mentions de groupe du lot 2). Choix retenus : confirmations de lecture actives pour tous, sans réglage personnel ; annulation de suppression pendant 10 minutes ; éditeur riche (HTML nettoyé côté serveur) plutôt que Markdown.
- Confirmations de lecture dans les conversations privées : « Vu » sous mon dernier message, « Lu par X sur Y » en groupe.
- Enregistrer un message (canal et conversation) et vue « Enregistrés ».
- Épingler un message (canal et conversation) : bandeau en haut, liste des épinglés.
- Marquer comme non lu, Tout marquer comme lu, filtre « Non lus » (conversations et Activité).
- Priorité « Important » sur un message (libellé rouge, mention dans l'e-mail).
- Message de statut avec expiration et lieu du jour (Bureau / À distance), affichés à côté du nom.
- Annuler une suppression.

**Lot 2 : effort moyen, utilité forte**
- Fait : mise en forme riche (éditeur tiptap, HTML nettoyé par liste blanche côté serveur) ; mentions @canal, @équipe et groupes gérés par l'admin.
- Notifications par canal : tout / mentions seulement / rien (e-mail et Activité).
- « Rappelle-le moi » : un message revient dans l'Activité (et par e-mail) au moment choisi (plus tard aujourd'hui, demain, semaine prochaine, date précise). Utilise la relance planifiée existante.

**Lot 3 : effort moyen, utilité moyenne**
- Mode sombre (environ 100 couleurs codées en dur à remplacer par des variables).
- Annonces en canal (titre en bandeau) et réponses réservées aux propriétaires.
- Publier dans plusieurs canaux ; planifier l'envoi d'une publication.
- Confirmations de lecture dans les canaux (demande de suivre la lecture de chaque publication).
- Filtres de recherche : personne, canal ou conversation, date.
- Répondre avec citation et transférer un message en conversation privée.

**Plus tard ou écarté** : notifications sur le téléphone (voir ci-dessous) ; réunion de canal via Google Meet ; adresse e-mail par canal (demande une réception d'e-mails entrants) ; Loop, autocollants, traduction, clips vidéo (peu utiles pour Isocom).

## Tâches (portage de Planka Community 2.3.1) et agenda : décidé le 4 décembre 2026
Choix : les fonctions de Planka sont réécrites dans IsoTeams (une seule application, une seule base, comptes unifiés), sous le nom « Tâches ». Licence PLANKA Community (Fair Use) : usage interne et intégration dans un outil interne autorisés, mentions de licence et avis de modification à conserver, pas de nom ni logo Planka dans l'interface. Maquettes : `docs/apercu/27` à `33`. Tout doit rester utilisable sur téléphone.
- **Agenda** : fait (lecture seule, vues jour / semaine de travail / semaine).
- **T1 (fait le 4 décembre 2026)** : projets (dont projet personnel « Mes tâches »), tableaux, listes, cartes, étiquettes, membres, échéance avec case « terminée », description, glisser-déposer, galerie de projets avec favoris et fonds. « + Ajouter une carte » dans l'en-tête de chaque liste (demande du 4 décembre : éviter de faire défiler la liste). Mobile : une liste par écran, défilement horizontal aimanté. Réalisé : galerie (favoris, recherche, fonds Planka), projet personnel créé à la première visite et invisible des autres (administrateurs compris), gestionnaires de projet, membres de tableau éditeur ou lecteur, onglets de tableaux, listes renommables et colorées, cartes (titre, description, échéance en heure de Paris, étiquettes, membres), déplacement par glisser-déposer (souris, clavier, appui long) ou vers un autre tableau du même projet, dupliquer, copier le lien, « Cartes qui me sont attribuées ». L'ancien outil reste accessible depuis la galerie jusqu'à l'import (T4).
- **T2 (fait le 4 décembre 2026)** : checklists, pièces jointes et couverture, commentaires avec mentions, historique (« Actions »), abonnements, notifications dans Activité et par e-mail, « Créer une tâche » depuis un message (carte dans « Mes tâches » par défaut, lien vers le message). Recherche globale étendue aux tâches (titre, description, commentaires) en plus des conversations et des équipes, filtrée par droits : on ne voit que les cartes des tableaux dont on est membre, et jamais le projet personnel d'un autre.
- **T3 (fait le 4 décembre 2026)** : vues grille et liste, chronomètre, champs personnalisés, archives et corbeille, filtres.
- **T4 (fait le 4 décembre 2026, import réel à lancer)** : script `npm run import:planka` (voir README, « Import depuis Planka 2.x ») : simulation par défaut, `--appliquer` pour écrire, `--fichiers` pour le dossier des pièces jointes ; relançable sans doublons (table ImportMap). Comptes rapprochés par e-mail, comptes inconnus créés désactivés ; cartes archivées et à la corbeille conservées ; notifications des 30 derniers jours avec leur état lu / non lu, les plus anciennes non reprises. Testé sur une base Planka fictive (schéma 2.x), pas encore sur le vrai dump.

## Prochaine étape envisagée : notifications sur le téléphone
- Notifications web (Web Push) pour IsoTeams installé sur l'écran d'accueil (application web, sans App Store).
- iPhone : Safari les accepte pour un site ajouté à l'écran d'accueil (iOS 16.4 et plus). Conditions à revérifier au moment de le faire.
- Mêmes préférences que l'e-mail (choix rapides, tranquillité, blocage quand l'application est utilisée ailleurs).

## Prochaine étape envisagée : import depuis Microsoft Teams
- Source retenue : **export du centre d'administration Teams** (archive ZIP de fichiers JSON), pas l'API Graph.
- À recevoir d'abord : un échantillon (une équipe, une courte période) pour valider le format.
- Principes : script lancé par un admin, relançable sans doublons (identifiant Teams conservé), personnes retrouvées par e-mail, anciens salariés importés en comptes désactivés, rapport d'import.
- À trancher : périmètre (canaux seuls recommandé ; conversations privées seulement avec avis du DPO), période, fichiers SharePoint.
