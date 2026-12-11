"use client";

import { useEffect } from "react";

/** Enregistre le service worker (/sw.js) : nécessaire pour installer IsoTeams et, au lot 2, recevoir les notifications push. */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => console.warn("[sw]", err));
  }, []);
  return null;
}
