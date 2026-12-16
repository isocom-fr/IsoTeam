"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { addCalendarSubscription } from "@/lib/ics-actions";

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

/** « Ajouter un calendrier » par adresse ICS (lot C5) ; l'administrateur peut l'ajouter pour tout le monde. */
export function AddCalendar({ colors, isAdmin, holidays, label = "+ Ajouter un calendrier" }: { colors: string[]; isAdmin: boolean; holidays: { name: string; url: string; color: string } | null; label?: string }) {
  const [open, setOpen] = useState(false);
  const [color, setColor] = useState(holidays && colors.includes(holidays.color) ? holidays.color : colors[0]);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="px-1 text-left text-[13px] text-navy hover:underline">
        {label}
      </button>
    );
  return (
    <ActionForm action={addCalendarSubscription} className="space-y-2 rounded-md border border-line bg-white p-2.5 text-[13px]" resetOnOk>
      <label className="block">
        <span className="mb-0.5 block text-xs font-semibold">Adresse du calendrier (ICS)</span>
        <input name="url" required inputMode="url" placeholder="https://…/calendrier.ics" className="input h-8 text-[13px]" defaultValue={holidays?.url ?? ""} />
      </label>
      <label className="block">
        <span className="mb-0.5 block text-xs font-semibold">Nom</span>
        <input name="name" required maxLength={60} className="input h-8 text-[13px]" defaultValue={holidays?.name ?? ""} placeholder="ex. Salons professionnels" />
      </label>
      <fieldset>
        <legend className="mb-1 text-xs font-semibold">Couleur</legend>
        <div className="flex flex-wrap gap-1.5">
          {colors.map((c) => (
            <label key={c} className="cursor-pointer">
              <input type="radio" name="color" value={c} checked={color === c} onChange={() => setColor(c)} className="sr-only" />
              <span className={`block h-5 w-5 rounded ${color === c ? "ring-2 ring-navy ring-offset-1" : ""}`} style={{ background: c }} aria-label={c} />
            </label>
          ))}
        </div>
      </fieldset>
      {isAdmin && (
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" name="shared" value="1" defaultChecked={!!holidays} /> Pour tout le monde (administrateur)
        </label>
      )}
      <p className="text-[11px] text-muted">Lecture seule, relu au plus toutes les 6 heures. Adresses https:// ou webcal:// uniquement.</p>
      <div className="flex gap-2">
        <SubmitButton pendingText="Vérification…">Ajouter</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost">Fermer</button>
      </div>
    </ActionForm>
  );
}
