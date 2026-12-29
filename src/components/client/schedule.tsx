"use client";

import { useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { X } from "lucide-react";
import { cancelScheduled, sendScheduledNow } from "@/lib/lotb-actions";
import { safely } from "@/components/client/toast";

/** Pictogramme « Planifier un message » de Teams : avion en papier et petite horloge. */
export function ScheduleIcon({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M11 17.5 3 21l2-9-2-9 18 9-5 2.5" />
      <path d="M5 12h6" />
      <circle cx="17.5" cy="17.5" r="4" />
      <path d="M17.5 15.6v2l1.3.8" />
    </svg>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TIMES = Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? "30" : "00"}`);

/** « Envoyer ce message le » : date et heure (heure de l'appareil), puis Continuer. */
export function ScheduleDialog({ onPick, onClose }: { onPick: (at: Date) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [day, setDay] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return isoDay(d);
  });
  const [time, setTime] = useState("08:00");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [onClose]);
  const go = () => {
    const at = new Date(`${day}T${time}:00`);
    if (Number.isNaN(at.getTime()) || at.getTime() < Date.now() + 60_000) return setError("Choisissez une date et une heure à venir.");
    onPick(at);
  };
  return (
    <div ref={ref} role="dialog" aria-label="Planifier un message" className="absolute bottom-full right-0 z-50 mb-2 w-64 rounded-lg border border-line bg-white p-4 text-sm shadow-xl">
      <p className="mb-3 text-muted">Envoyer ce message le</p>
      <input type="date" value={day} min={isoDay(new Date())} onChange={(e) => setDay(e.target.value)} className="input mb-2 w-full" aria-label="Date d’envoi" />
      <select value={time} onChange={(e) => setTime(e.target.value)} className="input mb-3 w-full" aria-label="Heure d’envoi">
        {TIMES.map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
      {error && <p className="mb-2 text-xs text-red-700">{error}</p>}
      <button type="button" onClick={go} className="btn btn-primary w-full justify-center">Continuer</button>
    </div>
  );
}

export const scheduleLabel = (at: Date) =>
  at.toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

/** Bandeau au-dessus de la saisie quand un envoi planifié est choisi. */
export function ScheduleBanner({ at, onCancel }: { at: Date; onCancel: () => void }) {
  return (
    <p className="flex items-center gap-2 border-b border-line bg-navy-50 px-3 py-1.5 text-xs text-navy">
      <ScheduleIcon size={14} />
      <span className="flex-1">Envoi planifié {scheduleLabel(at)}</span>
      <button type="button" onClick={onCancel} className="rounded p-0.5 hover:bg-black/5" aria-label="Ne plus planifier"><X size={14} aria-hidden /></button>
    </p>
  );
}

/** « Modifier » un message planifié : la zone de saisie de la conversation ou du canal reprend le texte et la date. */
export const EDIT_SCHEDULED_EVENT = "isoteams:edit-scheduled";
export type EditScheduledDetail = { id: string; html: string; sendAt: string; important: boolean; subject: string | null; conversationId: string | null; channelId: string | null };

/** Écoute « Modifier » pour une cible (conversation ou canal) ; renvoie l'identifiant du message planifié en cours de modification. */
export function useScheduledEdit(target: { conversationId?: string; channelId?: string }, apply: (d: EditScheduledDetail) => void) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });
  const { conversationId, channelId } = target;
  useEffect(() => {
    const on = (ev: Event) => {
      const d = (ev as CustomEvent<EditScheduledDetail>).detail;
      if ((conversationId && d.conversationId === conversationId) || (channelId && d.channelId === channelId)) {
        setEditingId(d.id);
        applyRef.current(d);
      }
    };
    window.addEventListener(EDIT_SCHEDULED_EVENT, on);
    return () => window.removeEventListener(EDIT_SCHEDULED_EVENT, on);
  }, [conversationId, channelId]);
  return { editingId, done: () => setEditingId(null) };
}

type ScheduledItem = { id: string; sendAt: string; text: string; error: string | null; html: string; important: boolean; subject: string | null; conversationId: string | null; channelId: string | null };

/** Messages planifiés de la personne (avant envoi) : « Modifier », « Envoyer maintenant », « Annuler ». */
export function ScheduledList({ items }: { items: ScheduledItem[] }) {
  const [pending, start] = useTransition();
  const [gone, setGone] = useState<string[]>([]);
  // « Modifier » ne retire plus le message de la liste (audit du 23/12/2026) : abandonné, il partirait sans être visible.
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = items.filter((i) => !gone.includes(i.id));
  if (shown.length === 0) return null;
  const link = "shrink-0 text-navy hover:underline disabled:opacity-50";
  return (
    <div className="mb-2 space-y-1">
      {shown.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-dashed border-navy/30 bg-white px-3 py-1.5 text-xs">
          <ScheduleIcon size={14} className="shrink-0 text-navy" />
          <span className="shrink-0 font-medium text-navy">{i.error ? "Non envoyé" : `Planifié ${scheduleLabel(new Date(i.sendAt))}`}{editing === i.id ? " · en cours de modification" : ""}</span>
          <span className="min-w-0 flex-1 truncate text-muted">{i.error ?? i.text}</span>
          {!i.error && (
            <>
              <button
                type="button"
                className={link}
                onClick={() => {
                  setEditing(i.id);
                  window.dispatchEvent(new CustomEvent<EditScheduledDetail>(EDIT_SCHEDULED_EVENT, { detail: { id: i.id, html: i.html, sendAt: i.sendAt, important: i.important, subject: i.subject, conversationId: i.conversationId, channelId: i.channelId } }));
                }}
              >
                Modifier
              </button>
              <button
                type="button"
                className={link}
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await sendScheduledNow(i.id);
                    if (r.error) setError(r.error);
                    else setGone((g) => [...g, i.id]);
                  })
                }
              >
                Envoyer maintenant
              </button>
            </>
          )}
          <button type="button" className={link} onClick={() => { setGone([...gone, i.id]); start(async () => { if (!(await safely(() => cancelScheduled(i.id)))) setGone((g) => g.filter((x) => x !== i.id)); }); }}>
            {i.error ? "Retirer" : "Annuler"}
          </button>
        </div>
      ))}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
