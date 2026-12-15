"use client";

import { logout } from "@/lib/actions";
import { clearAllDrafts } from "@/lib/drafts";

/**
 * Déconnexion : avant de fermer la session, détache l'abonnement push de cet appareil côté serveur
 * et efface la pastille de l'icône. Sinon, sur un poste partagé, les notifications de la personne
 * déconnectée continueraient d'arriver. L'abonnement du navigateur est conservé : il sera rattaché
 * à la prochaine personne qui se connecte sur cet appareil (si elle a ce canal activé).
 */
async function detachDevice() {
  try {
    const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
    await nav.clearAppBadge?.().catch(() => {});
    if (!("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    }
  } catch {
    /* la déconnexion ne doit jamais être bloquée par ce nettoyage */
  }
}

export function LogoutForm() {
  return (
    <form
      action={async () => {
        await detachDevice();
        // Rien ne reste sur un poste partagé.
        clearAllDrafts();
        await logout();
      }}
    >
      <button className="text-xs text-muted hover:text-text hover:underline">Se déconnecter</button>
    </form>
  );
}
