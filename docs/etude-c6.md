# Lot C, étape C6 : études avant développement

Rédigé le 16/12/2026. Aucune ligne de code n'est écrite pour ces trois chantiers tant que Matthieu n'a pas choisi.
Les montants sont des estimations : **à vérifier dans le simulateur de prix Google Cloud avant d'agir**.

---

## 44. Temps réel (messages, réactions, « en train d'écrire », présence, compteurs)

Aujourd'hui : rechargement de la page toutes les 3 s (conversation ouverte) à 10 s (listes), compteurs toutes les 15 à 60 s.

### Option A : rechargement intelligent (« ne recharger que ce qui a changé »)
- Une route `/api/changements?depuis=<jeton>` renvoie en quelques octets ce qui a bougé pour la personne (numéro de version par conversation, canal, activité, présence). Le navigateur ne rafraîchit la page que si quelque chose a changé.
- Délai ressenti : 2 à 3 s (au lieu de 3 à 10 s), sans connexion ouverte en permanence.
- Coût mensuel : **≈ 0 €** de plus. Moins de requêtes lourdes qu'aujourd'hui, donc plutôt une baisse.
- Risques : faibles. Fonctionne partout, y compris quand le téléphone met l'onglet en veille.
- Effort : 1 étape (migration : un compteur de version, ou calcul à partir des dates existantes).

### Option B : flux d'événements serveur (SSE) depuis App Hosting + `LISTEN/NOTIFY` de Postgres
- Chaque onglet ouvert garde une connexion vers Cloud Run. Le serveur écoute Postgres et pousse les événements.
- Limites :
  - une requête Cloud Run dure au plus 60 min, il faut se reconnecter ;
  - en facturation à la requête, le processeur est facturé tant que la connexion est ouverte ;
  - App Hosting peut mettre les réponses en mémoire tampon (cas signalés avec Next.js) ;
  - chaque instance garde une connexion Postgres dédiée ;
  - sur téléphone, la connexion est coupée en arrière-plan, d'où une reconnexion et un rattrapage.
- Coût mensuel pour 11 personnes connectées de 8 h à 18 h, 22 jours par mois :
  - une instance occupée environ 220 h, soit environ 790 000 vCPU-secondes ;
  - moins le palier gratuit de 240 000 vCPU-secondes, il en reste environ 550 000 à facturer ;
  - **≈ 10 à 15 € par mois** au tarif de base (je ne suis pas sûr du prix unitaire en europe-west4, à vérifier) ;
  - c'est proche de ton alerte budgétaire de 20 €.
- Effort : 2 étapes, plus des essais en production (mise en mémoire tampon).

### Option C : Firestore comme simple canal de signalisation
- Le serveur écrit un petit document « il y a du nouveau pour X » ; le navigateur écoute ce document et recharge ce qu'il faut. Les données restent dans Postgres.
- Coût : 11 personnes, environ 500 événements par personne et par jour, soit environ 5 500 lectures et 1 500 écritures par jour. C'est très en dessous du palier gratuit (50 000 lectures et 20 000 écritures par jour). **≈ 0 €**.
- Ce qu'il faut d'abord :
  - **nouveau service** à activer (base Firestore dans le projet), donc ton accord ;
  - le kit Firebase côté navigateur ;
  - un jeton de connexion Firebase par personne, émis par le serveur ;
  - des règles de sécurité.
- Risques : moyens (un second système à tenir à jour et à sécuriser). La reconnexion sur téléphone est gérée par le kit Firebase.
- Effort : 2 étapes.

### Recommandation
**A tout de suite** : gain net, aucun service ni coût, et rien n'empêche de faire C ensuite. **C** si tu veux l'instantané vrai : quasiment gratuit, mais un service de plus. **B déconseillée** : le coût est proche de ton alerte et la mise en mémoire tampon d'App Hosting reste incertaine.

---

## 45. Canal privé dans une équipe

### Modèle proposé
- `Channel.visibility` : `standard` (défaut) ou `private`.
- `ChannelMember` (channelId, userId, role `owner` ou `member`, addedAt) : seulement pour les canaux privés.
- Création par un propriétaire de l'équipe. Il en devient propriétaire et choisit les membres parmi ceux de l'équipe. Quitter l'équipe retire aussi des canaux privés.

### Tout ce qui doit respecter le droit (un oubli = une fuite)
1. Lecture du canal, des fils, des publications épinglées et de la page À propos.
2. Liste des équipes (canal invisible pour les non-membres), filtres, favoris, canaux masqués.
3. Recherche : page Recherche, volet de recherche du canal, recherche en direct, suggestions.
4. Ctrl+K (`/api/quick`).
5. Notifications système, e-mails, résumé du lundi, rappels.
6. Activité (mentions, réponses, réactions), Discussions suivies, pastille d'Équipes.
7. Fichiers : onglet Fichiers, téléchargements `/api/files/[id]`, Fichiers de l'équipe, Administration › Fichiers.
8. Mentions @canal et @équipe (une @équipe ne doit pas notifier dans un canal privé les non-membres).
9. Fusion de canaux (interdite vers ou depuis un canal privé, sauf même liste de membres).
10. Transfert d'un message (cible et source), publication dans plusieurs canaux.
11. Éléments enregistrés, liens copiés (un lien ouvert par un non-membre doit répondre « introuvable »).
12. Tâches créées depuis un message, abonnements, index des liens.
13. Administration : journal, accès aux équipes, suppression.

### Tests de non-régression proposés (avant de coder)
- Un script de tests qui crée une équipe avec A (propriétaire), B (membre du canal privé) et C (membre de l'équipe seulement).
- Il vérifie que **C ne voit rien** sur chacun des 13 points ci-dessus, par appel direct aux fonctions et aux routes.
- Il est lancé avec `npm test` à chaque étape suivante.

Effort : 2 étapes (modèle et droits, puis interface). Coût : 0 €. Risque principal : l'oubli d'un point d'accès, d'où les tests d'abord.

---

## 46 et 47. Répondre à une invitation et créer une réunion Google Meet

### Impact
- Il faut le droit Google `https://www.googleapis.com/auth/calendar.events` (lecture et écriture des événements) en plus de la lecture actuelle.
- **Chaque personne devra accepter une nouvelle autorisation** au prochain passage dans l'agenda.
- Si le projet Google Cloud est configuré en type d'utilisateur **Interne** (comptes Google Workspace d'Isocom seulement), aucune validation de Google n'est demandée.
- En type **Externe**, ce droit est « sensible » : vérification par Google, ou liste de testeurs limitée. Vérifie ce point avant d'agir.

### Ce que tu devras changer dans la console Google Cloud (projet isoteams-c267c)
1. API et services › **Écran de consentement OAuth** :
   - vérifier que le type est « Interne » ;
   - ajouter le champ d'application `.../auth/calendar.events`.
2. Aucun nouveau secret : le même client OAuth est réutilisé.
3. L'API Google Calendar est déjà activée (lecture actuelle).

### Fonctions ensuite
- **Répondre** : depuis un événement de l'agenda, « Accepter », « Refuser » ou « Provisoire », avec un message facultatif (mise à jour de sa propre réponse dans l'invitation).
- **Nouvelle réunion** :
  - titre, participants IsoTeams, date, heure et durée ;
  - lien Meet créé automatiquement par Google Agenda ;
  - aussi depuis une conversation : « Planifier une réunion » avec ses membres.

Effort : 1 étape après ton accord et ta modification de la console. Coût : 0 €. Risque : faible, les écritures se limitent aux événements dont la personne est organisatrice ou invitée.

---

## Décisions attendues
1. Temps réel : A seule, A puis C, ou C directement ?
2. Canal privé : je commence par les tests de non-régression, puis le modèle ?
3. Agenda en écriture : tu modifies l'écran de consentement (type Interne à confirmer), puis je code ?
