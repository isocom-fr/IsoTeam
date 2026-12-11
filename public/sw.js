/* Service worker IsoTeams.
 * Lot 1 : rend l'application installable (écran d'accueil, application de bureau).
 * Lot 2 : réception des notifications push et pastille de l'icône.
 * Aucune mise en cache : IsoTeams reste une application en ligne.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
