"use client";

import { useActionState, useState } from "react";
import { saveStatus } from "@/lib/actions";
import { LocalTime } from "@/components/client/misc";
import { guarded } from "@/components/client/use-safe-transition";
import { keepValues } from "@/components/client/forms";

/** Message de statut (avec durée) et lieu de travail du jour, dans le menu du compte. */
export function StatusForm({
  message,
  location,
  locations,
  durations,
  expiresAt,
  showOnWrite = false,
  withLocation = true,
}: {
  message: string;
  location: string;
  locations: [string, string][];
  durations: [string, string][];
  expiresAt: string | null;
  /** Afficher le message au-dessus de la zone de saisie quand quelqu'un m'écrit (lot C4). */
  showOnWrite?: boolean;
  /** Lieu de travail dans ce formulaire ; sinon il est réglé à part (« Définir un lieu de travail », lot D4) et conservé. */
  withLocation?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(
    guarded(
      async (prev: Awaited<ReturnType<typeof saveStatus>>, fd: FormData) => {
        const res = await saveStatus(prev, fd);
        if (res?.ok) setOpen(false);
        return res;
      },
      (error): Awaited<ReturnType<typeof saveStatus>> => ({ error }),
    ),
    undefined,
  );
  const locLabel = locations.find(([v]) => v === location)?.[1];

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 block w-full rounded-md border border-line px-2.5 py-2 text-left text-sm hover:bg-paper">
        {message || (withLocation && locLabel) ? (
          <>
            {withLocation && locLabel && <span className="block text-xs font-semibold text-navy">{location === "bureau" ? "🏢" : "🏠"} {locLabel} aujourd’hui</span>}
            {message && <span className="block truncate">💬 {message}</span>}
            {message && expiresAt && <span className="block text-xs text-muted">Jusqu’à <LocalTime iso={expiresAt} /></span>}
          </>
        ) : (
          <span className="text-muted">💬 Définir le message de statut</span>
        )}
      </button>
    );

  return (
    <form action={action} onReset={keepValues} className="mt-3 space-y-2 rounded-md border border-line p-2.5">
      <label className="block text-xs font-semibold" htmlFor="statusMessage">Message de statut</label>
      <input id="statusMessage" name="statusMessage" defaultValue={message} maxLength={120} placeholder="Ex. En rendez-vous client jusqu’à 15 h" className="input" autoFocus />
      <label className="block text-xs font-semibold" htmlFor="duration">Effacer le message après</label>
      <select id="duration" name="duration" defaultValue="today" className="input">
        {durations.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" name="showOnWrite" value="1" defaultChecked={showOnWrite} /> Afficher quand des personnes m’écrivent
      </label>
      {!withLocation && <input type="hidden" name="workLocation" value={location} />}
      <fieldset hidden={!withLocation}>
        <legend className="mb-1 text-xs font-semibold">Lieu de travail aujourd’hui</legend>
        <div className="flex flex-wrap gap-3 text-sm">
          {[["", "Non précisé"], ...locations].map(([v, l]) => (
            <label key={v} className="flex items-center gap-1.5">
              <input type="radio" name={withLocation ? "workLocation" : undefined} value={v} defaultChecked={location === v} /> {l}
            </label>
          ))}
        </div>
      </fieldset>
      {state?.error && <p className="text-xs text-red-700">{state.error}</p>}
      <div className="flex gap-2 pt-1">
        <button className="btn btn-primary" disabled={pending}>Enregistrer</button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Annuler</button>
      </div>
    </form>
  );
}
