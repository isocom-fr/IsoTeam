"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { chatDate, listDate } from "@/lib/utils";
import { heartbeat } from "@/lib/actions";

/**
 * Signale au serveur que la personne utilise IsoTeams (onglet visible + clavier, souris ou toucher
 * dans les 2 dernières minutes), au plus une fois par minute. Sert à ne pas envoyer d'e-mail inutile.
 */
export function Presence() {
  useEffect(() => {
    let lastInput = Date.now();
    let lastBeat = 0;
    const beat = () => {
      const now = Date.now();
      if (document.visibilityState !== "visible" || now - lastInput > 2 * 60_000 || now - lastBeat < 60_000) return;
      lastBeat = now;
      heartbeat().catch(() => {});
    };
    const onInput = () => {
      lastInput = Date.now();
      beat();
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, onInput, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", onInput);
    const t = setInterval(beat, 30_000);
    beat();
    return () => {
      events.forEach((e) => window.removeEventListener(e, onInput, { capture: true }));
      document.removeEventListener("visibilitychange", onInput);
      clearInterval(t);
    };
  }, []);
  return null;
}

const IDLE_AFTER_MS = 2 * 60_000; // sans clic, frappe, défilement ni toucher depuis 2 minutes
const IDLE_EVERY_MS = 60_000; // rythme ralenti pendant l'inactivité

/**
 * Relit les données du serveur à intervalle régulier tant que l'onglet est visible (en attendant le temps réel).
 * Ralentit à une fois par minute quand la personne n'interagit plus, et rattrape dès qu'elle revient.
 */
export function AutoRefresh({ ms = 10000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    let lastInput = Date.now();
    let lastRefresh = Date.now();
    const refresh = () => {
      lastRefresh = Date.now();
      router.refresh();
    };
    const onInput = () => {
      const wasIdle = Date.now() - lastInput > IDLE_AFTER_MS;
      lastInput = Date.now();
      if (wasIdle && Date.now() - lastRefresh > ms && document.visibilityState === "visible") refresh();
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, onInput, { passive: true, capture: true });
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const idle = Date.now() - lastInput > IDLE_AFTER_MS;
      if (!idle || Date.now() - lastRefresh >= IDLE_EVERY_MS) refresh();
    }, ms);
    return () => {
      clearInterval(t);
      for (const e of events) window.removeEventListener(e, onInput, { capture: true });
    };
  }, [ms, router]);
  return null;
}

/** Keeps a scroll container pinned to the bottom when content first renders and when it grows. */
/** Fait défiler jusqu'en bas à chaque nouveau message, ou une fois jusqu'au message `focusId` (ouvert depuis une notification). */
export function ScrollToBottom({ dep, focusId }: { dep: string; focusId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef<string | null>(null);
  useEffect(() => {
    const el = ref.current?.closest("[data-scroll]") as HTMLElement | null;
    if (!el) return;
    if (focusId && focused.current !== focusId) {
      const target = document.getElementById(`msg-${focusId}`);
      if (target) {
        focused.current = focusId;
        target.scrollIntoView({ block: "center" });
        return;
      }
    }
    el.scrollTop = el.scrollHeight; // nouveau message reçu après l'ouverture : retour en bas
  }, [dep, focusId]);
  return <div ref={ref} />;
}

/** Affiche une date dans le fuseau du navigateur (le serveur rend en UTC). */
const noopSubscribe = () => () => {};

export function LocalTime({ iso, mode = "chat" }: { iso: string; mode?: "chat" | "list" | "time" | "datetime" }) {
  // Premier rendu identique au serveur, puis nouveau rendu dans le fuseau du navigateur
  // (sans cela, le texte UTC du serveur restait affiché après l'hydratation).
  useSyncExternalStore(noopSubscribe, () => true, () => false);
  const d = new Date(iso);
  const text =
    mode === "chat"
      ? chatDate(d)
      : mode === "list"
        ? listDate(d)
        : mode === "time"
          ? d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
          : d.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
  return (
    <time dateTime={iso} title={d.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" })} suppressHydrationWarning>
      {text}
    </time>
  );
}
