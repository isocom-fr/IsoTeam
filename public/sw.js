/* Service worker IsoTeams.
 * - Rend l'application installable (écran d'accueil, application de bureau).
 * - Reçoit les notifications push et met à jour la pastille de l'icône de l'application installée.
 * Aucune mise en cache : IsoTeams reste une application en ligne.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function setBadge(n) {
  if (!("setAppBadge" in self.navigator)) return;
  try {
    if (typeof n === "number" && n > 0) await self.navigator.setAppBadge(n);
    else await self.navigator.clearAppBadge();
  } catch {
    /* pastille refusée par le système : sans conséquence */
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "IsoTeams", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "IsoTeams";
  const options = {
    body: data.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url: data.url || "/activite", read: data.read || null },
    lang: "fr",
    // Actions (lot C4) : « Marquer comme lu » et « Répondre ». Windows et Android les affichent ; iPhone les ignore.
    // Sur une conversation, « Répondre » devient une zone de saisie là où le navigateur le permet (type "text").
    actions: data.read
      ? [
          { action: "read", title: "Marquer comme lu" },
          data.read.type === "conversation"
            ? { action: "reply", title: "Répondre", type: "text", placeholder: "Votre réponse" }
            : { action: "reply", title: "Répondre" },
        ]
      : [],
  };
  // Chaque push affiche une notification : iOS et Chrome l'exigent (userVisibleOnly).
  event.waitUntil(Promise.all([self.registration.showNotification(title, options), setBadge(data.badge)]));
});

const post = (path, body) =>
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(body) });

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const read = event.notification.data?.read;
  // « Marquer comme lu » : sans ouvrir IsoTeams.
  if (event.action === "read" && read) {
    event.waitUntil(
      post("/api/push/read", read)
        // La pastille de l'icône suit : elle gardait l'ancien nombre jusqu'à l'ouverture d'IsoTeams.
        .then(() => fetch("/api/badge", { credentials: "include", cache: "no-store" }))
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => (d && d.icon ? setBadge(d.total) : undefined))
        .catch(() => {}),
    );
    return;
  }
  // Réponse tapée dans la notification (conversation) : envoyée sans ouvrir IsoTeams.
  if (event.action === "reply" && read?.type === "conversation" && event.reply) {
    event.waitUntil(
      post("/api/push/reply", { id: read.id, text: event.reply })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
        })
        // Échec (réseau, session expirée) : le texte est rendu, dans une notification qui rouvre la conversation avec ce brouillon.
        .catch(() =>
          self.registration.showNotification("Réponse non envoyée", {
            body: event.reply + "\n\nTouchez pour la renvoyer.",
            icon: "/icons/icon-192.png",
            badge: "/icons/badge-96.png",
            tag: "echec-" + read.id,
            lang: "fr",
            data: { url: "/conversations/" + read.id + "#brouillon=" + encodeURIComponent(event.reply) },
          }),
        ),
    );
    return;
  }
  const base = event.notification.data?.url || "/activite";
  // « Répondre » (sans saisie dans la notification) : IsoTeams s'ouvre avec la zone de saisie active.
  const target = event.action === "reply" ? base + (base.includes("?") ? "&" : "?") + "repondre=1" : base;
  const url = new URL(target, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const same = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (same) {
        await same.focus();
        if ("navigate" in same) return same.navigate(url).catch(() => self.clients.openWindow(url));
        return;
      }
      return self.clients.openWindow(url);
    })(),
  );
});

/* Abonnement renouvelé par le navigateur : on le réenregistre côté serveur. */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const key = event.oldSubscription?.options?.applicationServerKey;
      const sub = event.newSubscription || (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
      if (!sub) return;
      await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(sub.toJSON()) });
    })(),
  );
});
