"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Recharge l'agenda toutes les 5 minutes (et au retour sur l'onglet) ; affiche l'heure de la dernière synchronisation. */
export function AgendaRefresh({ syncedAt }: { syncedAt: string }) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const t = setInterval(refresh, 5 * 60_000);
    const first = setTimeout(() => setNow(Date.now()), 0);
    const m = setInterval(() => setNow(Date.now()), 30_000);
    const onVis = () => {
      if (document.visibilityState === "visible" && Date.now() - new Date(syncedAt).getTime() > 60_000) router.refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      clearInterval(m);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [router, syncedAt]);
  const min = now === null ? 0 : Math.floor((now - new Date(syncedAt).getTime()) / 60_000);
  return (
    <span className="hidden text-xs text-muted lg:inline">
      {min < 1 ? "Synchronisé à l’instant" : `Synchronisé il y a ${min} min`}
    </span>
  );
}

/** Trait « maintenant » dans la colonne du jour, mis à jour chaque minute. */
export function NowLine({ dayStartMs, firstHour, pxPerMin }: { dayStartMs: number; firstHour: number; pxPerMin: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const first = setTimeout(update, 0);
    const t = setInterval(update, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (now === null) return null;
  const raw = (now - dayStartMs) / 60_000;
  const min = raw - firstHour * 60;
  if (raw < 0 || raw > 24 * 60 || min < 0) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-coral-700" style={{ top: min * pxPerMin }} aria-hidden="true">
      <span className="absolute -left-[5px] -top-[6px] h-2.5 w-2.5 rounded-full bg-coral-700" />
    </div>
  );
}
