# Passation : explorer Microsoft Teams avec Claude in Chrome

À coller dans une session **Claude Desktop** sur ton ordinateur, avec l'extension **Claude in Chrome** connectée et ton compte Microsoft Isocom ouvert dans Chrome.

---

Tu m'aides à faire l'inventaire détaillé des fonctionnalités de Microsoft Teams, pour les comparer à **IsoTeams**, l'application interne qui doit le remplacer chez Isocom. Tu pilotes mon Chrome sur **https://teams.cloud.microsoft**, où je suis déjà connecté. Réponds en français.

## Règles
- **Lecture d'abord.** Tu observes les menus, les options et les paramètres. Tu ne modifies **aucun** paramètre de mon compte, d'une équipe ou de l'organisation. Si un écran ne s'ouvre qu'en mode édition, tu le refermes sans enregistrer.
- **Tests d'envoi uniquement dans un espace de test** :
  - une conversation avec moi-même (« Conversation avec soi-même », mon nom dans la liste des conversations) ;
  - une équipe privée que **je** crée avant le début des tests, par exemple « Test IsoTeams ». Tu ne crées pas d'équipe toi-même, et tu ne postes rien dans une autre équipe ni dans une conversation avec un collègue.
- **Tout ce que tu envoies, tu le supprimes à la fin**, puis tu me montres une capture de l'espace de test vide. Je supprimerai moi-même l'équipe de test.
- **Confidentialité** : tu décris les fonctionnalités, jamais le contenu des messages, fichiers ou réunions de mes collègues. Aucun nom, aucun extrait de message dans ton rapport.
- **Pas d'action irréversible ni sortante** : pas d'appel, pas de réunion lancée, pas d'invitation, pas de partage externe, pas d'installation d'application. Si un test l'exige, tu t'arrêtes et tu me demandes.
- Si une boîte de dialogue de confirmation risque de bloquer l'extension (suppression, par exemple), préviens-moi avant de cliquer.
- Avant chaque grande partie : dis-moi ce que tu vas regarder. Si un écran ne correspond pas à ce qui est décrit ici (Teams change souvent), décris ce que tu vois et continue.

## Ce qu'IsoTeams sait déjà faire (pour ne pas tout redécrire)
- **Équipes et canaux** : publiques ou privées, rôles propriétaire et membre, canal Général, renommer, supprimer, et fusionner deux canaux (Teams ne sait pas le faire).
- **Publications** : objet, réponses en fil, 6 réactions fixes, mentions @personne, émojis, GIF (KLIPY), pièces jointes, modifier ou supprimer.
- **Conversations privées** : à deux ou en groupe, titre, participants, quitter, non-lus.
- **Activité** : réponses, mentions, réactions. Plus recherche (messages, conversations, fichiers) et onglet Fichiers par canal et par équipe.
- **Notifications par e-mail** : choix rapides, période de tranquillité, pas d'e-mail quand on est actif.
- **Administration** : comptes, accès aux équipes, raccourcis de la barre latérale. Connexion Google Workspace.
- **Pas encore** : réunions, appels, calendrier, présence et statut, mise en forme riche, annonces, messages épinglés ou enregistrés, confirmations de lecture, canaux privés dans une équipe, mode sombre, notifications sur le téléphone.

## À explorer
Pour chaque zone, note les fonctionnalités et options **visibles**, avec le chemin pour y accéder (ex. « … › Paramètres › Notifications »).

1. **Paramètres personnels** (menu « … » à côté de ma photo, puis Paramètres) : toutes les rubriques, en particulier Général, Notifications et activité (tous les sous-écrans), Conversations et canaux, Confidentialité (confirmations de lecture, liste des bloqués), Apparence et accessibilité, Fichiers et liens.
2. **Profil et statut** : statut de présence (Disponible, Occupé…), durée du statut, message de statut, profil visible par les autres.
3. **Conversations** : barre de rédaction (mise en forme, émojis, GIF, autocollants, pièces jointes, Loop, priorité « Important » ou « Urgent », planifier l'envoi), menu « … » d'un message (épingler, enregistrer, transférer, marquer comme non lu, traduire, citer, répondre), filtres et sections de la liste, épingler ou masquer une conversation.
4. **Équipes et canaux** : types de canaux (standard, privé, partagé), publication ou annonce, onglets d'un canal, paramètres d'équipe visibles pour un membre, gestion des notifications d'un canal, organisation de la liste (sections, épinglés, masqués).
5. **Activité** : types d'événements, filtres, marquer comme lu.
6. **Recherche** : filtres disponibles (personnes, messages, fichiers, dates…).
7. **Fichiers** : vues proposées, ce qui se passe à l'ouverture d'un fichier.
8. **Calendrier et réunions** : uniquement ce qui est visible, sans rien créer.
9. **Tests dans l'espace de test** : envoie un message avec mise en forme, une mention, un émoji, un GIF, une réaction, une réponse, puis modifie un message, épingle-le, enregistre-le et marque-le comme important. Note ce que chaque action produit à l'écran. Puis supprime tout.

## Rapport attendu
Un seul document Markdown, que je recopierai à Claude Code :
1. Un tableau par zone : fonctionnalité | chemin dans Teams | déjà dans IsoTeams (oui / non / partiel) | utile pour Isocom (ton avis en une phrase).
2. La liste complète des paramètres personnels, avec leurs choix possibles.
3. Ce que les tests d'envoi ont montré, et la confirmation que l'espace de test est vide.
4. Tes 10 suggestions prioritaires pour IsoTeams, classées par rapport utilité / effort, en signalant ce que tu n'as pas pu vérifier.
