"use client";

import { useCallback, useEffect, useState } from "react";
import { sendTestPush } from "@/lib/admin-actions";

type State = "unsupported" | "ios-browser" | "denied" | "off" | "on" | "loading";

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function save(sub: PushSubscription) {
  await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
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
      await save(sub).catch(() => {}); // garde l'abonnement à jour côté serveur (iOS peut le renouveler)
      setState("on");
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
      setError(e instanceof Error ? e.message : "Activation impossible.");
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
export function PushBanner({ vapidKey }: { vapidKey: string }) {
  const { state, enable } = usePush(vapidKey);
  const [hidden, setHidden] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return Date.now() < Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    } catch {
      return false;
    }
  });
  const later = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + 14 * 86400_000));
    } catch {
      /* stockage indisponible : masqué jusqu'au rechargement */
    }
    setHidden(true);
  };
  if (hidden || (state !== "off" && state !== "ios-browser")) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-navy-50 px-3 py-2 text-sm">
      {state === "off" ? (
        <>
          <span className="flex-1">Recevoir les notifications d’IsoTeams sur cet appareil, même application fermée ?</span>
          <button type="button" onClick={enable} className="btn btn-primary h-8 px-3 text-sm">Activer</button>
        </>
      ) : (
        <span className="flex-1">Sur iPhone, ajoutez IsoTeams à l’écran d’accueil (Partager › « Sur l’écran d’accueil ») puis ouvrez-le depuis l’icône pour recevoir les notifications.</span>
      )}
      <button type="button" onClick={later} className="h-8 px-2 text-sm text-muted hover:text-text">Plus tard</button>
    </div>
  );
}

/** Carte « Mon compte » : état sur cet appareil, activer, désactiver, envoyer un test. */
export function PushDeviceCard({ vapidKey, devices }: { vapidKey: string; devices: number }) {
  const { state, error, enable, disable } = usePush(vapidKey);
  const [test, setTest] = useState<string | null>(null);
  const runTest = async () => {
    setTest("Envoi…");
    const r = await sendTestPush();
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
