"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { addCalendarSubscription } from "@/lib/ics-actions";
import { createMeetingAction, respondInvitation } from "@/lib/calendar-actions";
import { guarded } from "@/components/client/use-safe-transition";
import { keepValues } from "@/components/client/forms";
import { useOverlay } from "@/components/client/overlay";
import { useFormMemory } from "@/components/client/form-memory";
import { errorText } from "@/lib/user-error";
import { clockMinutes } from "@/lib/agenda";
import { parisDay } from "@/lib/status";
import { refreshIfOnline } from "@/components/client/misc";

/** Recharge l'agenda toutes les 5 minutes (et au retour sur l'onglet) ; affiche l'heure de la dernière synchronisation. */
export function AgendaRefresh({ syncedAt }: { syncedAt: string }) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") refreshIfOnline(router);
    };
    const t = setInterval(refresh, 5 * 60_000);
    const first = setTimeout(() => setNow(Date.now()), 0);
    const m = setInterval(() => setNow(Date.now()), 30_000);
    const onVis = () => {
      if (document.visibilityState === "visible" && Date.now() - new Date(syncedAt).getTime() > 60_000) refreshIfOnline(router);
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
export function NowLine({ day, firstHour, pxPerMin }: { day: string; firstHour: number; pxPerMin: number }) {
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
  // Heure lue sur l'horloge de Paris : juste aussi un jour de changement d'heure.
  const min = clockMinutes(new Date(now)) - firstHour * 60;
  if (parisDay(new Date(now)) !== day || min < 0) return null;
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

type EventInfo = {
  title: string;
  when: string;
  location: string | null;
  meetUrl: string | null;
  htmlLink: string | null;
  calendarId: string;
  eventId?: string;
  myResponse?: string | null;
  canRespond?: boolean;
};

const RESPONSES: [("accepted" | "tentative" | "declined"), string][] = [
  ["accepted", "Accepter"],
  ["tentative", "Provisoire"],
  ["declined", "Refuser"],
];

/**
 * Clic sur un événement (lot C6) : détails, « Rejoindre Meet », « Ouvrir dans Google Agenda » et, pour une invitation,
 * Accepter / Provisoire / Refuser avec un message facultatif (si l'agenda en écriture est autorisé).
 */
export function EventDetails({ e, writeOk, className, children }: { e: EventInfo; writeOk: boolean; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const [comment, setComment] = useState("");
  const [state, setState] = useState<string | null>(null);
  const [mine, setMine] = useState(e.myResponse ?? null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (ev: PointerEvent) => {
      if (!box.current?.contains(ev.target as Node) && !btn.current?.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);
  useOverlay(open, () => setOpen(false));
  const respond = (r: "accepted" | "tentative" | "declined") =>
    start(async () => {
      setState(null);
      try {
        await respondInvitation(e.calendarId, e.eventId!, r, comment);
        setMine(r);
        setState("Réponse envoyée à l’organisateur.");
      } catch (err) {
        setState(errorText(err, "Réponse impossible."));
      }
    });
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={className}
        onClick={(ev) => {
          const r = ev.currentTarget.getBoundingClientRect();
          const w = 300;
          const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
          const top = r.bottom + 260 > window.innerHeight ? Math.max(8, r.top - 260) : r.bottom + 4;
          setPos({ position: "fixed", left, top, width: w });
          setOpen(!open);
        }}
        aria-expanded={open}
      >
        {children}
      </button>
      {open && (
        <div ref={box} role="dialog" aria-label={e.title} style={pos} className="z-50 space-y-2 rounded-lg border border-line bg-white p-3 text-left text-sm text-text shadow-2xl">
          <p className="font-semibold">{e.title}</p>
          <p className="text-xs text-muted">{e.when}{e.location ? ` · ${e.location}` : ""}</p>
          <div className="flex flex-wrap gap-2">
            {e.meetUrl && <a href={e.meetUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary h-7 px-2.5 text-xs">Rejoindre Meet</a>}
            {e.htmlLink && <a href={e.htmlLink} target="_blank" rel="noopener noreferrer" className="btn btn-ghost h-7 px-2.5 text-xs">Ouvrir dans Google Agenda ↗</a>}
          </div>
          {e.canRespond && e.eventId && writeOk && (
            <div className="space-y-2 border-t border-line pt-2">
              <p className="text-xs font-semibold">
                Votre réponse{mine && mine !== "needsAction" ? ` : ${RESPONSES.find(([r]) => r === mine)?.[1] ?? mine}` : ""}
              </p>
              <input value={comment} onChange={(ev) => setComment(ev.target.value)} maxLength={300} placeholder="Message facultatif" aria-label="Message à l’organisateur" className="input h-8 text-xs" />
              <div className="flex gap-1.5">
                {RESPONSES.map(([r, l]) => (
                  <button key={r} type="button" disabled={pending} onClick={() => respond(r)} className={`btn h-7 px-2.5 text-xs ${mine === r ? "btn-primary" : "btn-ghost border border-line"}`}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          )}
          {e.canRespond && !writeOk && <p className="border-t border-line pt-2 text-xs text-muted">Pour répondre d’ici, autorisez IsoTeams à modifier votre agenda (bandeau en haut de l’agenda).</p>}
          {state && <p role="status" className="text-xs text-navy">{state}</p>}
        </div>
      )}
    </>
  );
}

/** « Nouvelle réunion » (lot C6) : titre, participants IsoTeams, date, heure, durée ; lien Meet automatique. */
export function NewMeetingButton({ people, initialOpen = false, preselected = [], defaultDay }: { people: { id: string; name: string }[]; initialOpen?: boolean; preselected?: string[]; defaultDay: string }) {
  const [open, setOpen] = useState(initialOpen);
  const [q, setQ] = useState("");
  // Champs vidés seulement après une création réussie : sur une erreur, date, heure et invités restent (audit du 28/12/2026).
  const [round, setRound] = useState(0);
  const [state, action, pending] = useActionState(
    guarded(
      async (prev: { error?: string; ok?: string } | undefined, fd: FormData): Promise<{ error?: string; ok?: string } | undefined> => {
        const res = await createMeetingAction(prev, fd);
        if (res?.ok) {
          setPicked(new Set());
          setRound((n) => n + 1);
        }
        return res;
      },
      (error): { error?: string; ok?: string } | undefined => ({ error }),
    ),
    undefined,
  );
  useOverlay(open, () => setOpen(false));
  const form = useRef<HTMLFormElement>(null);
  useFormMemory(form, open ? "reunion" : undefined);
  // Personnes cochées gardées hors du filtre : une personne masquée par la recherche reste invitée (audit du 23/12/2026).
  const [picked, setPicked] = useState<Set<string>>(() => new Set(preselected));
  const matchQ = (name: string) => name.toLowerCase().includes(q.toLowerCase());
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-primary">+ Nouvelle réunion</button>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-3" onPointerDown={(ev) => ev.target === ev.currentTarget && setOpen(false)}>
          <form key={round} ref={form} action={action} onReset={keepValues} role="dialog" aria-modal="true" aria-label="Nouvelle réunion" className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-white p-5 text-sm text-text shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold">Nouvelle réunion</h2>
              <button type="button" onClick={() => setOpen(false)} className="rounded p-1 text-muted hover:bg-black/5" aria-label="Fermer">✕</button>
            </div>
            <input name="title" required maxLength={200} placeholder="Titre" aria-label="Titre" className="input" autoFocus />
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs">Date<input type="date" name="date" required defaultValue={defaultDay} className="input mt-0.5 h-9" /></label>
              <label className="text-xs">Heure<input type="time" name="time" required step={300} defaultValue="09:00" className="input mt-0.5 h-9" /></label>
              <label className="text-xs">
                Durée
                <select name="minutes" defaultValue="30" className="input mt-0.5 h-9">
                  {[15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h${m % 60 ? " 30" : ""}`}</option>)}
                </select>
              </label>
            </div>
            <fieldset className="space-y-1">
              <legend className="text-xs font-semibold">Participants</legend>
              <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Filtrer" aria-label="Filtrer les participants" className="input h-8 text-xs" />
              <div className="max-h-40 space-y-0.5 overflow-y-auto">
                {people.map((p) => (
                  <label key={p.id} hidden={!matchQ(p.name)} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="people"
                      value={p.id}
                      checked={picked.has(p.id)}
                      onChange={(ev) => setPicked((s) => { const n = new Set(s); if (ev.target.checked) n.add(p.id); else n.delete(p.id); return n; })}
                    />{" "}
                    {p.name}
                  </label>
                ))}
              </div>
              {picked.size > 0 && <p className="text-xs text-muted">{picked.size} participant{picked.size > 1 ? "s" : ""} choisi{picked.size > 1 ? "s" : ""}</p>}
            </fieldset>
            <textarea name="description" maxLength={2000} placeholder="Description (facultatif)" aria-label="Description" className="input min-h-16 text-xs" />
            <p className="text-xs text-muted">La réunion est créée dans votre agenda Google avec un lien Google Meet ; les participants reçoivent l’invitation.</p>
            {state?.error && <p role="alert" className="text-xs text-red-700">{state.error}</p>}
            {state?.ok && <p role="status" className="break-all text-xs text-navy">{state.ok}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost">Fermer</button>
              <button className="btn btn-primary" disabled={pending}>{pending ? "Création…" : "Créer la réunion"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
