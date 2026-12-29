"use client";

import { safely } from "@/components/client/toast";
import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { Settings2 } from "lucide-react";
import { Popover } from "@/components/client/menu";
import { setHomeHiddenCalendars } from "@/lib/calendar-actions";

/**
 * Choix des agendas de « Mes événements à venir » (lot G) : on décoche les agendas partagés peu utiles
 * (jours fériés, salles…). Le réglage vaut pour l'Accueil seulement ; la page Agenda montre toujours tout.
 */
export function HomeCalendarsPicker({ calendars, hidden }: { calendars: { id: string; name: string; color: string }[]; hidden: string[] }) {
  const [off, setOff] = useState(() => new Set(hidden));
  const [, start] = useTransition();
  const toggle = (id: string) => {
    const next = new Set(off);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOff(next);
    start(async () => void (await safely(() => setHomeHiddenCalendars([...next]))));
  };
  if (calendars.length < 2) return null;
  return (
    <Popover
      label="Agendas affichés"
      width={300}
      button={<span className="flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-black/5 hover:text-navy" title="Choisir les agendas affichés"><Settings2 size={15} aria-hidden /></span>}
    >
      <p className="mb-2 text-sm font-semibold text-navy">Agendas affichés sur l’Accueil</p>
      <ul className="max-h-72 space-y-1 overflow-y-auto">
        {calendars.map((c) => (
          <li key={c.id}>
            <label className="flex items-center gap-2 rounded px-1 py-1 text-sm hover:bg-paper">
              <input type="checkbox" checked={!off.has(c.id)} onChange={() => toggle(c.id)} />
              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: c.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">La page Agenda affiche toujours tous vos agendas.</p>
    </Popover>
  );
}
