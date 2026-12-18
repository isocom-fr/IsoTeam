# Ajouter le connecteur IsoTeams dans Claude

Pour que Claude.ai lise vos conversations et tâches IsoTeams (avec vos droits) et vous propose des messages.

## 1. Dans IsoTeams (administrateur)
1. Administration › Agents IA (MCP) : ouvrir l'interrupteur.
2. « Autoriser une personne » : vous autoriser vous-même (puis chaque personne concernée).
3. Cocher si besoin « Peut proposer des messages » et « Peut créer et modifier des tâches ».
4. Exclure les équipes ou canaux qu'aucun agent ne doit voir (direction, RH…).

Chaque personne autorisée règle ensuite dans Mon compte › Agents IA les conversations visibles (Toutes, Sélection ou Aucune ; « Aucune » par défaut).

## 2. Dans Claude (propriétaire de l'organisation Claude)
1. Console Claude › Paramètres de l'organisation › Connecteurs › Ajouter un connecteur personnalisé.
2. Adresse du serveur : `https://isoteams--isoteams-c267c.europe-west4.hosted.app/api/mcp`
3. Authentification : OAuth, avec l'option « Utiliser l'identité publiée de Claude ».
4. Ne pas activer la connexion automatique : chaque personne se connecte elle-même.

## 3. Chaque personne
1. Dans Claude : Paramètres › Connecteurs › IsoTeams › Se connecter.
2. IsoTeams affiche « Claude demande l'accès à vos conversations IsoTeams » : vérifier l'application (claude.ai) et le compte, puis Autoriser.
3. La connexion apparaît dans Mon compte › Agents IA, où elle se révoque à tout moment.

Une personne non autorisée par l'administrateur est refusée dès cet écran.

## Claude Code (poste de travail)
Mon compte › Agents IA › Créer un jeton : copier la commande affichée (une seule fois) et la lancer dans un terminal. Ne jamais coller le jeton dans une conversation ou un dépôt de code.

## Bon à savoir
- Les messages lus par l'agent sont transmis au fournisseur de l'IA (Anthropic pour Claude).
- L'agent ne publie jamais seul : ses propositions s'affichent au-dessus de la zone de saisie (Envoyer, Modifier, Jeter), ou sur la carte et dans Activité pour les tâches.
- Retirer l'accès d'une personne, ou désactiver son compte, coupe immédiatement tous ses jetons et connexions.
