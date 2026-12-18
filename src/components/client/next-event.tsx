"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Video } from "lucide-react";
import { whenLabel } from "@/lib/when-label";

type NextEventData = { title: string; start: string; end: string; meetUrl: string | null; day: string; color: string };

const time = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });

/**
 * Prochain événement de l'agenda dans la barre du haut, entre le logo et la recherche.
 * Relu toutes les 5 minutes (et au retour sur l'onglet), libellé recalculé toutes les 30 s.
 * Bouton « Rejoindre » quand la réunion Meet commence dans moins de 15 minutes ou est en cours.
 */
export function NextEvent() {
  const [event, setEvent] = useState<NextEventData | null>(null);
  // Heure lue seulement dans le navigateur (jamais au rendu préalable, refusé par Next avec cacheComponents).
  const [now, setNow] = useState<Date | null>(null);

  const load = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const r = await fetch("/api/agenda/prochain", { cache: "no-store" });
      if (!r.ok) return;
      const body = (await r.json()) as { event: NextEventData | null };
      setEvent(body.event);
      setNow(new Date());
    } catch {
      /* réseau indisponible : on garde le dernier événement connu */
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const reload = setInterval(load, 5 * 60_000);
    const tick = setInterval(() => setNow(new Date()), 30_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearTimeout(first);
      clearInterval(reload);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", load);
    };
  }, [load]);

  // Événement terminé : on passe au suivant.
  const ended = event && now ? new Date(event.end) <= now : false;
  useEffect(() => {
    if (!ended) return;
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [ended, load]);

  // Zone toujours présente sur écran large (même vide), juste à droite de la recherche (lot F),
  // la grille de l’en-tête garde la recherche au centre, qu’il y ait un événement ou non.
  const zone = "hidden min-w-0 flex-1 items-center justify-start gap-1 pl-2 lg:flex";
  if (!event || !now || ended) return <div className={zone} aria-hidden />;
  const start = new Date(event.start);
  const end = new Date(event.end);
  const label = whenLabel(start, end, now);
  const soon = start.getTime() - now.getTime() < 15 * 60_000;
  return (
    <div className={zone}>
      <Link
        href={`/agenda?d=${event.day}&vue=jour`}
        className="flex min-w-0 max-w-[380px] items-center gap-2 rounded-md px-2 py-1 text-[13px] hover:bg-white/10"
        title={`${event.title} · ${time.format(start)} – ${time.format(end)}`}
      >
        <CalendarDays size={16} className="shrink-0 opacity-80" aria-hidden />
        <span className={`shrink-0 rounded px-1.5 py-px text-[11.5px] ${soon ? "bg-coral font-semibold text-white" : "bg-white/15 text-white/85"}`}>{label}</span>
        <span className="h-3 w-[3px] shrink-0 rounded-full" style={{ background: event.color }} aria-hidden />
        <span className="min-w-0 truncate font-medium">{event.title}</span>
      </Link>
      {event.meetUrl && soon && (
        <a href={event.meetUrl} target="_blank" rel="noopener noreferrer" className="flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-1 text-[12.5px] font-semibold text-navy hover:bg-white/90">
          <Video size={14} aria-hidden />
          Rejoindre
        </a>
      )}
    </div>
  );
}
