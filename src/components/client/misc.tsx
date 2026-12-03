"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { chatDate, listDate } from "@/lib/utils";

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
