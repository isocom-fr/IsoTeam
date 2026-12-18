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
| Reaction | messageId, userId, emoji | unique (messageId, userId, emoji) ; tout émoji Fluent connu, une réaction par personne et par message |
| Message.lastActivityAt | date | publication racine : dernière réponse visible (ou création), tenue par un déclencheur Postgres sur les réponses ; index (channelId, parentId, lastActivityAt, id) |
| searchText (Message, ChatMessage, File, ChatFile, TaskCard, TaskComment, TaskChecklistItem) | texte | colonne générée par Postgres (`isoteams_norm` : minuscules, sans accents) ; jamais écrite par l'application ; même table de correspondance que `lib/search-norm.ts` |
| ConversationMember (lot B) | mutedAt, typingAt, pinnedAt, hiddenAt | sourdine, « en train d'écrire », épinglée, masquée jusqu'au prochain message |
| User (lot B) | presence, presenceExpiresAt, onboardedAt, weeklyDigest | présence choisie et sa durée, prise en main, résumé du lundi |
| ConversationSection (lot C1) | userId, name, position | sections personnelles de la liste ; ConversationMember.sectionId (null = liste générale, section supprimée : retour à la liste générale) |
| Message / Channel (lot C3) | kind, headline, subheadline, bannerColor, bannerFileId, crossPostId ; Channel.postPolicy, replyPolicy | annonces, publication dans plusieurs canaux (copies reliées), canal modéré (contrôle serveur : `lib/channel-policy.ts`) |
| ChannelState.notifLevel, User.channelOldestFirst (lot C3) | all, posts, mentions, off | notifications du canal à 3 niveaux et désactivé (ChannelFollow n'est plus utilisé) ; ordre des publications |
| MessageLink, TeamEvent (lot C3) | liens des messages d'un canal ; journal des membres | index rempli à l'écriture (`lib/post-extras.ts`) et par `scripts/index-links.ts` ; onglet Historique de l'équipe |
| ChatMessage.kind, ConversationMember.historyFrom (lot C3) | message / system ; date | lignes système des groupes (ni non-lu ni notification) ; historique partagé à l'ajout |
| User (lot C4) | notifPreview, notifPausedUntil, notifSound, tabFlash, statusShowOnWrite, managerId, department, density | aperçu dans les notifications (règle d'entreprise « preview »), pause des notifications, son, clignotement de l'onglet, statut montré à qui m'écrit, responsable et service (saisis par un administrateur), densité |
| Channel.visibility, ChannelMember (lot C6) | channelId, userId, role (owner, member) | canal privé : visible des seuls membres ; règles dans `lib/channel-access-rules.ts`, contrôles serveur dans `lib/channel-access.ts`, garde-fou `tests/canal-prive.test.ts` (chaque point d'accès doit appliquer le contrôle) |
| User.showAppNames (lot D5) | | noms d'application sous les icônes de la barre de gauche (désactivé par défaut) |
| User.openAt, followStarted, followReplied, followMentioned (lot D4) | | ouverture d'une conversation (dernier lu ou plus récent) ; suivi automatique des fils appliqué par `lib/notify.ts` et la vue Discussions suivies |
| ActivityState.dismissed, ChannelState.markedUnread (lot D2) | | « Supprimer » une notification de ma liste ; « Marquer comme non lu » sur ma propre publication |
| CalendarSubscription (lot C5) | userId (vide = pour tous), name, color, url, events (JSON), fetchedAt, error | calendriers ICS en lecture seule (`lib/ics.ts` lit le fichier et développe les récurrences, `lib/ics-subscriptions.ts` le télécharge : https, hôte public, 5 Mo, relu au plus toutes les 6 h) |
| AuditLog (lot C4) | actorId, action, targetType/Id/Name, before, after | journal d'administration (`lib/audit.ts`), page Administration › Journal, purge à 2 ans par le réveil programmé (3 h UTC) |
| User (lot C2) | enterSends, quickReactions, skinTone, rightClickActions | touche Entrée, 4 réactions rapides et teinte de peau, actions au clic droit (lus par `components/client/prefs.tsx`) |
| User / Membership (lot C1) | listMutedSection, listPreview ; Membership.hidden | section « En sourdine » et aperçu dans la liste ; équipe rangée dans « Équipes masquées » (les mentions notifient toujours) |
| Reminder, ThreadMute, ScheduledMessage, ChatFile | | « Rappelez-le moi », « Ne plus suivre », messages planifiés, pièces jointes des conversations |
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
| `/activite` | Flux d'activité : réponses, mentions, réactions, tâches, rappels (30 jours, « Plus anciens » jusqu'à 12 mois), filtres, fil ouvert à droite |
| `/recherche?q=` | Recherche sans accents ni majuscules, tous les mots : messages de canal, conversations, fichiers, tâches ; « Plus de résultats » par section |
| `/conversations`, `/conversations/[id]` | Conversations privées : liste par pages de 50 (épinglées et non lues toujours chargées) ; historique complet (50 messages puis les précédents au défilement, `?depuis=` / `?jusqua=`, fenêtre autour de `?m=`), trait « Nouveaux messages », recherche dans la conversation |
| `/brouillons` | Brouillons de cet appareil (gardés dans le navigateur) : destination, début du texte, ouverture, suppression |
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
- Agents IA (MCP, lot E) : fermés par défaut ; seul un administrateur ouvre l'interrupteur et autorise chaque personne, avec deux droits d'écriture séparés (proposer des messages, créer et modifier des tâches). L'agent lit avec exactement les droits de la personne, jamais l'administration ; il ne publie jamais seul.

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
- Temps réel (rafraîchissement périodique au lieu de websockets)
- Réunions, appels, création d'événements (l'agenda Google est affiché en lecture seule)
- Publications de type « Annonce », publier dans plusieurs canaux, canaux privés ou partagés dans une équipe
- Invitations par e-mail, mot de passe oublié en libre-service, SSO Microsoft 365, journal d'audit de l'administration
- Versions de fichiers, dossiers et envoi direct dans la bibliothèque d'un canal, édition Office en ligne, antivirus
- Émojis animés de Teams (non publiés en licence libre ; IsoTeams utilise les Fluent Emoji 3D de Microsoft, licence MIT)

## Feuille de route issue de l'inventaire Teams (4 décembre 2026), état au 15 décembre 2026
Inventaire fait sur un compte d'une autre organisation, puis complété sur le compte Isocom.

**Fait**
- Lot 1 (4 décembre) : confirmations de lecture (« Vu », « Lu par X sur Y »), enregistrer, épingler pour tout le monde, marquer comme non lu, filtre « Non lus », priorité « Important », message de statut et lieu du jour, annulation de suppression.
- Mise en forme riche (tiptap, HTML nettoyé côté serveur) : gras, listes, surlignage, couleur et taille (valeurs limitées), citation, lien, code ; mentions @canal, @équipe et groupes.
- Thème sombre ; police système (Segoe UI sous Windows) ; pictogrammes vectoriels ; logo officiel.
- Favoris et canaux masqués, compteur de non-lus en gras ; agenda Google et compteur de mails Gmail non lus.
- Réactions avec n'importe quel émoji (catalogue Fluent 3D de 1 852 émojis, recherche en français), une réaction par personne et par message.
- Menu d'un message comme dans Teams : répondre avec une citation, transférer, copier le lien, enregistrer, « Rappelez-le moi », supprimer, épingler, « Lu par », marquer comme non lu, partager par e-mail, traduire, créer une tâche, ne plus suivre la conversation ; raccourcis clavier du menu.
- Présence (Disponible, Occupé, Ne pas déranger, De retour bientôt, Absent, Hors ligne) avec durée, carte de profil au survol avec message rapide, « … est en train d'écrire ».
- Sourdine d'une conversation ou d'un canal ; épingler et masquer une conversation.
- Pièces jointes dans les conversations ; coller une image ou glisser des fichiers dans la zone de saisie ; brouillons gardés dans le navigateur.
- Planifier un message (conversations et nouvelles publications) ; rappels d'échéance des cartes ; résumé hebdomadaire par e-mail. Réveil programmé : Cloud Scheduler appelle `/api/cron/tick` chaque minute.
- Recherche rapide Ctrl+K ; recherche dans une conversation ; onglet Fichiers de chaque canal.
- Lot A (15 décembre) : historique complet. Canal trié par dernière activité avec chargement des plus anciennes ; conversations et liste des conversations sans plafond ; trait « Nouveaux messages » et repère « Nouveau » ; recherche insensible aux accents avec pages de résultats ; Activité au-delà de 30 jours.
- Lot C1 (16 décembre) : liste des conversations avec filtres rapides Non lus / @Mentions / En sourdine, filtre par nom (Ctrl+Maj+F, aussi sur les canaux), sections personnelles (glisser-déposer, menu « Déplacer vers »), section « En sourdine », aperçu désactivable, vue Brouillons, équipes masquées.
- Lot C3 (17 décembre) : annonces, canal modéré, notifications du canal à 3 niveaux, ordre des publications, liens partagés (Fichiers › Liens), panneau Détails, publication dans plusieurs canaux, historique des membres d'une équipe, lignes système et historique partagé dans les groupes.
- Lot C6 agenda en écriture (19 décembre) : `GOOGLE_CALENDAR_WRITE=true` (apphosting.yaml) ; droit `calendar.events` demandé seulement par « Autoriser » dans l'agenda (jamais à la connexion) ; clic sur un événement : détails, Meet, réponse à l'invitation ; « Nouvelle réunion » avec lien Meet ; « Planifier une réunion » depuis l'en-tête d'une conversation.
- Lot C6 canal privé (19 décembre) : création par un propriétaire de l'équipe, membres choisis, gestion dans À propos, cadenas ; contrôle d'accès sur 23 points (lecture, listes, recherche, Ctrl+K, notifications et mentions collectives, activité, fichiers, fusion interdite, transfert, publication multiple, enregistrés, tâches, rappels).
- Lot C6 A (19 décembre) : rechargement intelligent : `LiveRefresh` (barre d'application) demande `/api/changements` (empreinte de `lib/changes.ts`) toutes les 2 s, 20 s après 2 min d'inactivité, rien onglet caché ; la page n'est recalculée que si l'empreinte change. Les pages déclarent leur portée par `<AutoRefresh scope>`.
- Audit (19 décembre) : migration `20261219120000_versions_changements` : colonne `changeSeq` (Conversation, Channel, `@ignore` côté Prisma) tenue par déclencheurs PL/pgSQL (messages, réactions, membres, lecture, frappe, titre) ; `lib/changes.ts` lit ces versions au lieu de compter les messages (112 ms → 1 à 2 ms sur 600 000 messages) et ignore les canaux privés dont on n'est pas membre. Import en masse (historique Teams) : chaque insertion met aussi à jour la conversation ; pour un très gros import, désactiver les déclencheurs le temps de l'import (`ALTER TABLE ... DISABLE TRIGGER`) puis les réactiver. ICS : téléchargement par `node:https` avec résolution DNS contrôlée à la connexion (plus de second tirage DNS après la vérification).
- Audit React/Next (19 décembre) : barre des canaux : dernier message par canal via l'index (channelId, createdAt) au lieu d'un parcours de tous les messages (47 ms → 0,2 ms sur 600 000 messages), en parallèle de l'état de la barre ; page canal : 4 requêtes indépendantes lancées ensemble ; `server-only` ajouté à `lib/audit.ts` et `lib/ics-subscriptions.ts`.
- Accueil (19 décembre) : page `/accueil` (logo, rail « Accueil », arrivée après connexion, `start_url` de l'application installée, page introuvable) avec six blocs chargés séparément : événements du jour (Google + calendriers ajoutés), messages non lus (conversations et canaux visibles), cartes attribuées non terminées, @mentions non lues, compteur Gmail, favoris (éléments enregistrés). Barre du haut : prochain événement avec horaire sur 7 jours (`NextEvent`, `/api/agenda/prochain`, écrans larges), bouton « Rejoindre » 15 min avant une réunion Meet. `lib/agenda-feed.ts` : cache de 3 min par personne, vidé après une réponse ou une création de réunion. `lib/saved.ts` et `myCardsWhere` partagés avec leurs pages. La vue Mois de l'agenda existait déjà (lot C5).
- Accueil, ajustements (20 décembre) : bloc Mails non lus avec expéditeur et objet (droit `gmail.metadata`, en-têtes seulement, demandé par le bouton « Autoriser l’aperçu » de l’accueil, jamais à la connexion ; `mailPreview` dans `lib/gmail.ts`, cache 2 min) ; bloc Favoris remplacé par « Mon équipe aujourd’hui » (présence, bureau ou distance, message de statut) ; agenda : vue « Semaine de travail » supprimée, vue Mois par défaut.
- Agenda, doublons (20 décembre) : `dedupeEvents` (lib/agenda.ts) affiche une seule fois un événement présent dans plusieurs agendas (même titre, début, fin) ; garde la copie où l’on peut répondre et reprend le lien Meet ; appliqué à l’agenda, à l’accueil et à la barre du haut.
- Accueil, ajustements 2 (20 décembre) : bouton « Connecter mon agenda » dans le bloc du jour quand l’agenda Google n’est pas connecté (retour sur l’accueil) ; bloc renommé « Mon équipe », sans ligne de résumé, prénoms cliquables vers une conversation ; menus : couleur de texte explicite (texte blanc hérité de la barre du haut en thème clair).
- Comptes et logo (20 décembre) : migration `20261220090000_comptes_supprimes_logo` (User.deletedAt, table AppSetting). Compte désactivé ou supprimé : plus aucun envoi dans une conversation à deux (`assertConversationWritable` sur message, pièce jointe, transfert, message planifié), zone de saisie remplacée par un avis ; nouvelle conversation et ajout de personnes limités aux comptes actifs ; « Mon équipe » déjà limitée aux actifs. Suppression de compte (administrateur, saisie du nom + confirmation, revérifiée côté serveur) : compte conservé pour l’historique, désactivé, adresse libérée, accès retirés (équipes, canaux privés, groupes, tableaux, cartes, Google, notifications), filtre « Supprimés » dans l’administration, réactivation impossible. Administration › Apparence : logo de la barre du haut (PNG, JPEG, WebP, SVG, 512 Ko), servi par `/api/logo` avec cache long et CSP stricte, retour au logo d’origine.
- Thème clair façon Teams (20 décembre) : jetons `--color-canvas` (contenu blanc), `--color-bubble` (#f5f5f5), `--color-bubble-me` (#e8ebfa) ; colonnes de liste `--color-panel` #f5f5f5 ; conversations, en-têtes de canal, fichiers et partagés sur fond blanc, bulles sans ombre, plus de trait au-dessus de la saisie ; publications de canal gardées en cartes blanches sur fond gris. Valeurs équivalentes pour les thèmes sombre et contrasté.
- Nouveau message (20 décembre) : même zone de saisie qu’une conversation (mise en forme, émojis et GIF, pièces jointes, Important, envoi planifié) ; `openConversation` trouve ou crée la conversation au premier envoi, puis le message part par `sendChatMessage`, `/api/chat-upload` ou `scheduleMessage` ; `startConversation` retiré.
- Consignes à confirmer (20 décembre) : migration `20261220140000_consignes_a_confirmer` (Message.ackRequired, ackReminders, ackRemindedAt, table MessageAck, index partiel sur ackRequired créé en SQL). Menu « + » d’une publication : « Demander une confirmation de lecture » ; bloc « À lire et confirmer » sous la publication (J’ai lu, Lu par X sur Y, détail pour l’auteur et les propriétaires) ; encadré sur l’accueil ; notification à la publication puis rappels (24 h, 3 au plus) par le réveil horaire (`runAckReminders`). Destinataires : membres actifs de l’équipe ou du canal privé, sauf l’auteur. Non planifiable ; les copies d’une publication dans plusieurs canaux ne demandent pas de confirmation.
- Absences et télétravail (20 décembre) : migration `20261220170000_absences` (table Absence : type, jours de début et de fin inclus en heure de Paris, message). Page `/absences` : ajout pour soi (administrateur : pour n’importe qui), périodes à venir, planning de l’équipe sur 4 semaines. Effets du jour (`withAbsence`) : « Mon équipe », carte de profil, en-tête et bandeau des conversations à deux (avec le message) ; le télétravail affiche « À distance ». Liens depuis « Mon équipe » et l’agenda. Pas de validation par un responsable.
- Sondages (20 décembre) : migration `20261220200000_sondages` (tables Poll, rattaché à un ChatMessage ou à un Message, et PollVote). Menu « + » : « Créer un sondage » (conversation, ou publication de canal) : question, 2 à 10 choix, plusieurs choix possibles, anonyme. Carte de vote avec barres, totaux, votants (sauf anonyme), clôture et réouverture par le créateur ; le texte d’un sondage ne se modifie pas. Règles pures dans `lib/poll-rules.ts`.
- Téléphonie 3CX et absences simplifiées (21 décembre) : migration `20261221090000_poste_interne` (User.phoneExt, saisi dans la fiche utilisateur par un administrateur). Administration › Téléphonie : activer ou couper les appels, modèle de lien (`tel:{numero}` par défaut, ou client web 3CX) ; désactivée par défaut, postes conservés quand on coupe. « Mon équipe » : icônes message et téléphone par personne, nom cliquable avec les mêmes choix ; carte de profil : bouton et ligne « Poste ». Absences : planning de l’équipe retiré (doublon avec le SIRH), saisie pour soi et pour tous (administrateurs) conservée, effets inchangés.
- Appel 3CX (21 décembre) : réglage d’Isocom = client web `https://3cx-isocom.intuidis.com:5001/webclient/#/call?phone={numero}` ; lien ouvert dans un onglet nommé « isoteams-3cx » réutilisé (`callTarget`). D’après la communauté 3CX, le client web affiche le numéro et attend « Appeler » (pas d’appel automatique par lien) ; appel direct possible avec l’extension Click2Call (tel:) ou plus tard l’API Call Control 3CX (identifiants à créer dans 3CX).
- Ligne directe (21 décembre) : intégration 3CX abandonnée (abonnement sans intégration) : page Administration › Téléphonie, réglage, icônes d’appel et lien retirés ; User.phoneExt gardé comme « Ligne directe », saisi par un administrateur, affiché en texte sur la carte de profil. « Mon équipe » : bulle message retirée, le nom ouvre la conversation. Le réglage `telephony` reste en base sans être lu.
- Accueil (21 décembre) : « Mes événements à venir » (ce qui reste aujourd’hui et le jour ouvré suivant, `nextWorkday` : vendredi → lundi, week-end exclu, jours fériés non pris en compte ; regroupés Aujourd’hui / Demain / date) ; « Mon équipe » par ordre alphabétique, de haut en bas sur deux colonnes.
- Téléphone (21 décembre) : liste des conversations avec bouton rond « Nouveau message » en bas à droite (le crayon de l’en-tête est réservé à l’ordinateur) ; page Équipes = arborescence dépliée des équipes et canaux (`components/teams-panel.tsx`, partagée avec la colonne de gauche de l’ordinateur), la boussole mène aux cartes et aux équipes publiques (`/teams?parcourir=1`).
- Lot D5 (18 décembre) : mise en page de Teams avec la charte Isocom : barre d'icônes sans libellé (réglage), fenêtre de notifications au lieu du bandeau, titres Segoe UI 18 px et libellés « Conversation » / « Activité », liste 52 px, en-têtes 60 px, bulles et séparateurs de jour, saisie centrée 750 px, réglages en interrupteurs (`components/client/switch.tsx`).
- Lot D4 (18 décembre) : « … » de l'en-tête (Paramètres Ctrl+Maj+,, Aide, Raccourcis clavier, Installer l'application) ; menu de l'avatar (lieu de travail, statut, compte) ; recherche en direct (`/api/search/suggest`) ; résultats à onglets avec Personnes et Canaux ; pastille d'Équipes ; Discussions suivies (`/suivies`) ; publications (@, « voir plus », Répondre avec avatar) ; réglages d'ouverture et de suivi ; grande fenêtre de profil.
- Lot D3 (18 décembre) : onglets Conversation / Partagé (Récents, Fichiers, Liens, Médias ; liens tirés des messages à l'affichage, sans index) et Publications / Fichiers du canal ; volet de recherche (Ctrl+F) avec filtres et extraits surlignés ; « Dernière lecture » et citations encadrées cliquables ; sélecteur unique « Émojis, GIF » ; aide de saisie ; « … » de la mise en forme complété. Pas de migration.
- Lot D2 (18 décembre) : menus partagés (`components/client/menu.tsx` : sous-menus, texte d'aide, feuille du bas et appui long sur téléphone, `ContextArea` pour le clic droit) ; clic droit sur les messages, conversations, canaux, équipes et notifications ; menu d'un message dans l'ordre de Teams ; menus complets des conversations, canaux, équipes, en-têtes et Activité. Pas de « Déplacer vers la section » pour les canaux : les sections n'existent que dans la liste des conversations.
- Lot C5 (18 décembre) : vue Mois de l'agenda ; « Ajouter un calendrier » par adresse ICS (personnel, ou pour tout le monde par un administrateur, dont « Jours fériés France » d'Etalab) ; l'agenda s'affiche aussi sans compte Google si un calendrier est ajouté.
- Lot C4 (17 décembre) : notifications du téléphone avec « Marquer comme lu » et « Répondre » (Windows et Android ; l'iPhone ignore les boutons), aperçu masquable, pause 1 h / 2 h / jusqu'à demain, 6 sons et clignotement de l'onglet, recherche dans un canal, filtres de recherche (De, Dans, Date, Avec pièce jointe, M'a mentionné ; dans l'adresse), statut affiché à qui m'écrit, carte de profil (copier l'e-mail, service, responsable, équipe), journal d'audit, thème Contraste élevé, densité Compacte, Mon compte en rubriques avec recherche.
- Lot C2 (16 décembre) : tableaux (barre de mise en forme, clic droit, Ctrl+Alt+= / Ctrl+Alt+-), titre 1, exposant, indice, ligne horizontale, retrait ; « Copier » sur les blocs de code (sans coloration) ; émojis par « : » ; réglage de la touche Entrée ; messages planifiés « Modifier » et « Envoyer maintenant » ; transfert de 5 messages regroupés ; réactions rapides personnalisées et teinte de peau ; « Copier le texte » ; actions au clic droit ; Alt+R / Alt+Maj+R.
- Lot D1 (16 décembre) : heures toujours en heure de Paris (`npm test`), présence de la personne connectée, menu partagé (`components/client/menu.tsx` : placé contre son bouton, Échap, clic extérieur, défilement, clavier) pour « … » et l'avatar, position de lecture gardée au rafraîchissement avec « Nouveaux messages ↓ », barre d'applications qui tient dans la fenêtre, barre de survol au-dessus de la bulle, aperçu « Ce message a été supprimé » et « A envoyé un GIF / une image / un fichier », photos partout.
- Discussions de groupe : nom modifiable et image ; conversation avec soi-même.
- Prise en main à la première connexion ; son de notification.
- Notifications sur le téléphone (Web Push) : mêmes préférences par type que les e-mails (les messages privés notifient toujours) ; « Ne pas déranger » diffère les e-mails et coupe les notifications système.
- E-mails envoyés par l'API Gmail au nom de contact@iso-com.fr (compte de service du serveur et délégation `gmail.send`, sans mot de passe stocké).

**Reste à faire**
- Adresse e-mail par canal (réception d'e-mails entrants).
- Sauvegardes automatiques de la base Cloud SQL (réglage payant à valider).
- Planifier une réponse dans un fil.
- Recherche très rapide sur de gros volumes : index trigrammes (`pg_trgm`), si le compte de l'application peut créer l'extension sur Cloud SQL (à vérifier avant).
- Confirmations de lecture dans les canaux.

**Écarté** : Loop, autocollants, clips vidéo ; réunion de canal (à revoir avec Google Meet).

## Lot E : serveur MCP pour agents IA (fait le 18 décembre 2026)
Demande : `claude/demande-lot-e.md` du projet ; compte rendu : `claude/compte-rendu-lot-e.md`. Migration unique `20261222090000_lot_e_mcp` appliquée en production le 18 décembre 2026.
- **E1** : Administration › Agents IA (MCP) (interrupteur, autorisations par personne, droits, jetons, exclusions d'équipes et de canaux, journal des appels conservé 12 mois, sans contenu) ; Mon compte › Agents IA (avertissement, conversations visibles Toutes / Sélection / Aucune, jetons personnels affichés une fois, hachés SHA-256, 90 jours) ; `/api/mcp` (SDK `@modelcontextprotocol/sdk` 1.32.3, sans session, 404 interrupteur coupé, 401 sans détail, 60 appels par minute).
- **E2** : 11 outils de lecture (conversations, canaux, messages, fil, recherche sans accents, tableaux, cartes, mes tâches, whoami) ; 200 messages au plus par lecture ; fichiers jamais transmis (nom, taille, lien).
- **E4** : OAuth 2.1 intégré pour Claude.ai (code + PKCE, identité publiée de Claude limitée à claude.ai et claude.com, consentement, jetons opaques hachés avec rotation, révocation). Fiche : `docs/connecteur-claude.md`.
- **E3** : propositions de messages et de réactions (carte Envoyer / Modifier / Jeter au-dessus de la zone de saisie, badge IA, péremption 24 h).
- **E3 bis** : tâches en direct sur les tableaux où la personne est éditrice (créer, modifier, checklist), membres et commentaires par proposition validée ; historique « Nom (via [jeton]) a … » ; ni suppression, ni archivage, ni droits.
- Recette locale rejouable : `scripts/mcp-recette` (99 vérifications sur base de test).

## Tâches (portage de Planka Community 2.3.1) et agenda : décidé le 4 décembre 2026
Choix : les fonctions de Planka sont réécrites dans IsoTeams (une seule application, une seule base, comptes unifiés), sous le nom « Tâches ». Licence PLANKA Community (Fair Use) : usage interne et intégration dans un outil interne autorisés, mentions de licence et avis de modification à conserver, pas de nom ni logo Planka dans l'interface. Maquettes : `docs/apercu/27` à `33`. Tout doit rester utilisable sur téléphone.
- **Agenda** : fait (lecture seule, vues jour / semaine de travail / semaine).
- **T1 (fait le 4 décembre 2026)** : projets (dont projet personnel « Mes tâches »), tableaux, listes, cartes, étiquettes, membres, échéance avec case « terminée », description, glisser-déposer, galerie de projets avec favoris et fonds. « + Ajouter une carte » dans l'en-tête de chaque liste (demande du 4 décembre : éviter de faire défiler la liste). Mobile : une liste par écran, défilement horizontal aimanté. Réalisé : galerie (favoris, recherche, fonds Planka), projet personnel créé à la première visite et invisible des autres (administrateurs compris), gestionnaires de projet, membres de tableau éditeur ou lecteur, onglets de tableaux, listes renommables et colorées, cartes (titre, description, échéance en heure de Paris, étiquettes, membres), déplacement par glisser-déposer (souris, clavier, appui long) ou vers un autre tableau du même projet, dupliquer, copier le lien, « Cartes qui me sont attribuées ». L'ancien outil reste accessible depuis la galerie jusqu'à l'import (T4).
- **T2 (fait le 4 décembre 2026)** : checklists, pièces jointes et couverture, commentaires avec mentions, historique (« Actions »), abonnements, notifications dans Activité et par e-mail, « Créer une tâche » depuis un message (carte dans « Mes tâches » par défaut, lien vers le message). Recherche globale étendue aux tâches (titre, description, commentaires) en plus des conversations et des équipes, filtrée par droits : on ne voit que les cartes des tableaux dont on est membre, et jamais le projet personnel d'un autre.
- **T3 (fait le 4 décembre 2026)** : vues grille et liste, chronomètre, champs personnalisés, archives et corbeille, filtres.
- **T4 (fait le 4 décembre 2026, import réel à lancer)** : script `npm run import:planka` (voir README, « Import depuis Planka 2.x ») : simulation par défaut, `--appliquer` pour écrire, `--fichiers` pour le dossier des pièces jointes ; relançable sans doublons (table ImportMap). Comptes rapprochés par e-mail, comptes inconnus créés désactivés ; cartes archivées et à la corbeille conservées ; notifications des 30 derniers jours avec leur état lu / non lu, les plus anciennes non reprises. Testé sur une base Planka fictive (schéma 2.x), pas encore sur le vrai dump.

## Prochaine étape envisagée : import depuis Microsoft Teams
Ce que l'import pourra afficher depuis le lot A : tout l'historique d'un canal (publications triées par dernière activité, la date de création importée sert de point de départ grâce au déclencheur) et de chaque conversation, quel que soit le volume ; la recherche sans accents sur tout le contenu importé, sans traitement supplémentaire (colonnes calculées par Postgres). Mesures sur 300 000 messages de canal et 300 000 messages privés fictifs (Postgres 16 local) : page d'un canal 9 ms, page d'une conversation moins de 1 ms, recherche 40 à 95 ms.

- Source retenue : **export du centre d'administration Teams** (archive ZIP de fichiers JSON), pas l'API Graph.
- À recevoir d'abord : un échantillon (une équipe, une courte période) pour valider le format.
- Principes : script lancé par un admin, relançable sans doublons (identifiant Teams conservé), personnes retrouvées par e-mail, anciens salariés importés en comptes désactivés, rapport d'import.
- À trancher : périmètre (canaux seuls recommandé ; conversations privées seulement avec avis du DPO), période, fichiers SharePoint.
