"use client";

import { useEffect, useRef } from "react";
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

/** Re-fetches server data on an interval while the tab is visible (v1 stand-in for realtime). */
export function AutoRefresh({ ms = 10000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, ms);
    return () => clearInterval(t);
  }, [ms, router]);
  return null;
}

/** Keeps a scroll container pinned to the bottom when content first renders and when it grows. */
export function ScrollToBottom({ dep }: { dep: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.closest("[data-scroll]") as HTMLElement | null;
    if (el) el.scrollTop = el.scrollHeight;
  }, [dep]);
  return <div ref={ref} />;
}

/** Affiche une date dans le fuseau du navigateur (le serveur rend en UTC). */
export function LocalTime({ iso, mode = "chat" }: { iso: string; mode?: "chat" | "list" | "time" | "datetime" }) {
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
