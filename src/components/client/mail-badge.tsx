"use client";

import { useEffect, useState } from "react";

/** Adresse Gmail ? (le raccourci « Mail » de la barre latérale). */
export function isGmailUrl(url: string) {
  try {
    return new URL(url).hostname === "mail.google.com";
  } catch {
    return false;
  }
}

/** Nombre de mails non lus, relu toutes les 60 s et au retour sur l'onglet. null tant qu'inconnu ou non autorisé. */
export function useMailUnread(enabled: boolean) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/mail/unread", { cache: "no-store" });
        if (!r.ok) return;
        const body = (await r.json()) as { unread: number | null };
        if (alive) setN(typeof body.unread === "number" ? body.unread : null);
      } catch {
        /* réseau indisponible : on garde la dernière valeur */
      }
    };
    void load();
    const t = setInterval(load, 60_000);
    document.addEventListener("visibilitychange", load);
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener("focus", load);
    };
  }, [enabled]);
  return n;
}
