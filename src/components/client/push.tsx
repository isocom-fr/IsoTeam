"use client";

import { useCallback, useEffect, useState } from "react";
import { sendTestPush } from "@/lib/admin-actions";
import { errorText } from "@/lib/user-error";
import { errorOf } from "@/lib/read-json";

type State = "unsupported" | "ios-browser" | "denied" | "off" | "on" | "loading";

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function save(sub: PushSubscription) {
  const r = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
  // Refusé par le serveur : ne pas annoncer « Activées sur cet appareil » (audit du 28/12/2026).
  if (!r.ok) throw new Error(await errorOf(r, "IsoTeams n’a pas pu enregistrer cet appareil. Réessayez."));
}

/** État des notifications système sur CET appareil, et actions Activer / Désactiver. */
function usePush(vapidKey: string) {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setState(isIOS() && !isStandalone() ? "ios-browser" : "unsupported");
      return;
    }
    if (Notification.permission === "denied") return setState("denied");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub && Notification.permission === "granted") {
      // Garde l'abonnement à jour côté serveur (iOS peut le renouveler) ; hors ligne, l'ancien enregistrement reste valable.
      try {
        await save(sub);
        setState("on");
      } catch (e) {
        if (!(e instanceof TypeError)) setError(errorText(e, "Appareil non enregistré."));
        setState(e instanceof TypeError ? "on" : "off");
      }
    } else setState("off");
  }, []);

  useEffect(() => {
    const t = setTimeout(() => refresh().catch(() => setState("unsupported")), 0);
    return () => clearTimeout(t);
  }, [refresh]);

  /** Doit être appelé directement depuis un clic : iOS refuse la demande sinon. */
  const enable = useCallback(async () => {
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) }));
      await save(sub);
      setState("on");
    } catch (e) {
      setError(errorText(e, "Activation impossible."));
    }
  }, [vapidKey]);

  const disable = useCallback(async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    setState("off");
  }, []);

  return { state, error, enable, disable };
}

const DISMISS_KEY = "isoteams.push.plusTard";

/** Bandeau discret proposant d'activer les notifications système sur cet appareil (ou d'installer l'app sur iPhone). */
/**
 * Proposition d'activer les notifications (lot D5) : plus de bandeau permanent, une petite fenêtre en bas à droite,
 * une fois la prise en main terminée. « Plus tard » (ou la croix) ne la remontre pas avant 14 jours ;
 * l'activation reste possible à tout moment dans Mon compte.
 */
export function PushBanner({ vapidKey, ready = true }: { vapidKey: string; ready?: boolean }) {
  const { state, enable } = usePush(vapidKey);
  const [hidden, setHidden] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return Date.now() < Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    } catch {
      return false;
    }
  });
  const [shown, setShown] = useState(false);
  // Un court délai après l'arrivée sur la page : la fenêtre ne s'affiche pas en même temps que tout le reste.
  useEffect(() => {
    if (!ready || hidden) return;
    const t = setTimeout(() => setShown(true), 4000);
    return () => clearTimeout(t);
  }, [ready, hidden]);
  const later = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + 14 * 86400_000));
    } catch {
      /* stockage indisponible : masquée jusqu'au rechargement */
    }
    setHidden(true);
  };
  if (!shown || hidden || (state !== "off" && state !== "ios-browser")) return null;
  return (
    <div role="dialog" aria-label="Notifications sur cet appareil" className="fixed bottom-16 right-3 z-50 w-[min(340px,calc(100vw-1.5rem))] rounded-xl border border-line bg-white p-4 text-sm shadow-2xl md:bottom-4">
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="font-semibold">🔔 Ne manquez aucun message</p>
        <button type="button" onClick={later} className="-mr-1 -mt-1 rounded p-1 text-muted hover:bg-black/5" aria-label="Fermer">✕</button>
      </div>
      {state === "off" ? (
        <p className="text-muted">Recevez les notifications d’IsoTeams sur cet appareil, même application fermée.</p>
      ) : (
        <p className="text-muted">Sur iPhone, ajoutez IsoTeams à l’écran d’accueil (Partager › « Sur l’écran d’accueil ») puis ouvrez-le depuis l’icône pour recevoir les notifications.</p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={later} className="btn btn-ghost h-8 px-3 text-sm">Plus tard</button>
        {state === "off" && <button type="button" onClick={() => { enable(); setHidden(true); }} className="btn btn-primary h-8 px-3 text-sm">Activer</button>}
      </div>
    </div>
  );
}

/** Carte « Mon compte » : état sur cet appareil, activer, désactiver, envoyer un test. */
export function PushDeviceCard({ vapidKey, devices }: { vapidKey: string; devices: number }) {
  const { state, error, enable, disable } = usePush(vapidKey);
  const [test, setTest] = useState<string | null>(null);
  const runTest = async () => {
    setTest("Envoi…");
    const r = await sendTestPush().catch(() => ({ ok: undefined, error: "Envoi impossible. Vérifiez la connexion." }));
    setTest(r?.ok ?? r?.error ?? null);
  };
  const text: Record<State, string> = {
    loading: "Vérification…",
    on: "Activées sur cet appareil.",
    off: "Pas encore activées sur cet appareil.",
    denied: "Bloquées par le navigateur pour IsoTeams. Autorisez les notifications dans les réglages du site (icône à gauche de l’adresse), puis rechargez la page.",
    "ios-browser": "Sur iPhone et iPad, les notifications ne fonctionnent que depuis l’application installée : Safari › Partager › « Sur l’écran d’accueil », puis ouvrez IsoTeams depuis l’icône.",
    unsupported: "Ce navigateur ne prend pas en charge les notifications système.",
  };
  return (
    <div className="space-y-2 rounded-md border border-line p-3">
      <p className="text-sm font-medium">Sur cet appareil</p>
      <p className="text-xs text-muted">{text[state]}</p>
      {error && <p className="text-xs text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {state === "off" && <button type="button" onClick={enable} className="btn btn-primary h-8 px-3 text-sm">Activer sur cet appareil</button>}
        {state === "on" && (
          <>
            <button type="button" onClick={runTest} className="btn btn-outline h-8 px-3 text-sm">Envoyer une notification de test</button>
            <button type="button" onClick={disable} className="h-8 px-3 text-sm text-muted hover:text-text hover:underline">Désactiver sur cet appareil</button>
          </>
        )}
      </div>
      {test && <p className="text-xs text-muted">{test}</p>}
      <p className="text-[11px] text-muted">{devices} appareil{devices > 1 ? "s" : ""} abonné{devices > 1 ? "s" : ""} sur votre compte.</p>
    </div>
  );
}
