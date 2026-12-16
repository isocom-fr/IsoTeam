"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Bell, BellOff, ChevronDown } from "lucide-react";
import { CHOOSABLE, PRESENCE_DURATIONS, PRESENCES, type PresenceDuration, type PresenceKey } from "@/lib/presence";
import { PresenceIcon, refreshPresence } from "@/components/client/presence";
import { createReminder, restartOnboarding, setChannelMuted, setConversationMuted, setPresence, setTyping, setWeeklyDigest, type ReminderWhen } from "@/lib/lotb-actions";
import { playChime, SOUND_KEY, soundEnabled } from "@/components/client/tab-badge";

/** Sourdine d'une conversation ou d'un canal (cloche barrée). */
export function MuteToggle({ kind, id, muted }: { kind: "conversation" | "channel"; id: string; muted: boolean }) {
  const [on, setOn] = useState(muted);
  const [pending, start] = useTransition();
  const label = on ? "Réactiver les notifications" : "Désactiver les notifications";
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        const next = !on;
        setOn(next);
        start(async () => {
          try {
            await (kind === "conversation" ? setConversationMuted : setChannelMuted)(id, next);
          } catch {
            setOn(!next);
          }
        });
      }}
      aria-pressed={on}
      aria-label={label}
      title={label}
      className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text aria-pressed:text-coral-700"
    >
      {on ? <BellOff size={18} strokeWidth={1.75} aria-hidden /> : <Bell size={18} strokeWidth={1.75} aria-hidden />}
    </button>
  );
}

/** Signale la frappe au plus toutes les 3 secondes (« … est en train d'écrire »). */
export function useTypingPing(conversationId: string) {
  const last = useRef(0);
  return () => {
    const now = Date.now();
    if (now - last.current < 3000) return;
    last.current = now;
    setTyping(conversationId).catch(() => {});
  };
}

const CHOICES: [ReminderWhen, string][] = [
  ["20m", "Dans 20 minutes"],
  ["1h", "Dans 1 heure"],
  ["3h", "Dans 3 heures"],
  ["tomorrow", "Demain à 9 h"],
  ["monday", "Lundi prochain à 9 h"],
];

/** Choix de l'heure de « Rappelez-le moi ». */
export function ReminderPicker({ kind, id, align = "right", onClose }: { kind: "message" | "chat"; id: string; align?: "left" | "right"; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [onClose]);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(onClose, 1800);
    return () => clearTimeout(t);
  }, [done, onClose]);
  return (
    <div ref={ref} role="dialog" aria-label="Rappelez-le moi" className={`absolute top-full z-40 mt-1 w-60 rounded-lg border border-line bg-white py-1 text-sm shadow-xl ${align === "right" ? "right-0" : "left-0"}`}>
      <p className="px-3 py-1.5 text-xs font-semibold text-muted">Rappelez-le moi</p>
      {done ? (
        <p className="px-3 py-2 text-navy">Rappel prévu {done}.</p>
      ) : (
        CHOICES.map(([when, label]) => (
          <button
            key={when}
            type="button"
            disabled={pending}
            className="block w-full px-3 py-2 text-left hover:bg-paper"
            onClick={() =>
              start(async () => {
                try {
                  const r = await createReminder(kind, id, when);
                  const d = new Date(r.remindAt);
                  setDone(d.toLocaleString("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).replace(/^/, "le "));
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Rappel impossible.");
                }
              })
            }
          >
            {label}
          </button>
        ))
      )}
      {error && <p className="px-3 pb-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** Choix de la présence dans le menu du compte, comme dans Teams. */
export function PresencePicker({ userId, chosen, current, until }: { userId: string; chosen: string | null; current: PresenceKey; until?: string | null }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<PresenceKey>(current);
  const [duration, setDuration] = useState<PresenceDuration>("never");
  const [pending, start] = useTransition();
  const pick = (p: PresenceKey | null) => {
    setOpen(false);
    if (p) setValue(p);
    start(async () => {
      await setPresence(p, p && p !== "available" ? duration : "never");
      refreshPresence(userId);
    });
  };
  const untilLabel = until ? new Date(until).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }) : null;
  return (
    <div className="mt-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} disabled={pending} className="flex w-full items-center gap-2 rounded-md border border-line px-2.5 py-2 text-left text-sm hover:bg-paper">
        <PresenceIcon presence={value} size={14} ring={false} />
        <span className="flex-1">
          {PRESENCES[value].label}
          {!chosen && <span className="text-xs text-muted"> · automatique</span>}
          {chosen && untilLabel && <span className="text-xs text-muted"> · jusqu’à {untilLabel}</span>}
        </span>
        <ChevronDown size={16} className="text-muted" aria-hidden />
      </button>
      {open && (
        <div className="mt-1 overflow-hidden rounded-md border border-line bg-white text-sm">
          <label className="flex items-center gap-2 border-b border-line px-2.5 py-2 text-xs text-muted">
            Pendant
            <select value={duration} onChange={(e) => setDuration(e.target.value as PresenceDuration)} className="input h-7 flex-1 py-0 text-xs" aria-label="Durée de l’état">
              {PRESENCE_DURATIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <ul className="py-1">
            {CHOOSABLE.map((p) => (
              <li key={p}>
                <button type="button" onClick={() => pick(p)} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-paper">
                  <PresenceIcon presence={p} size={14} ring={false} />
                  {p === "offline" ? "Apparaître hors ligne" : PRESENCES[p].label}
                </button>
              </li>
            ))}
            <li className="border-t border-line">
              <button type="button" onClick={() => pick(null)} className="w-full px-2.5 py-1.5 text-left text-muted hover:bg-paper">Rétablir l’état automatique</button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

/** Mon compte : son, résumé du lundi, prise en main, raccourcis. */
export function MoreSettings({ weekly, mailOn }: { weekly: boolean; mailOn: boolean }) {
  const [sound, setSound] = useState(() => (typeof window === "undefined" ? true : soundEnabled()));
  const [digest, setDigest] = useState(weekly);
  const [, start] = useTransition();
  return (
    <div className="space-y-3 text-sm">
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5"
          suppressHydrationWarning
          checked={sound}
          onChange={(e) => {
            setSound(e.target.checked);
            try {
              localStorage.setItem(SOUND_KEY, e.target.checked ? "on" : "off");
            } catch {}
            if (e.target.checked) playChime();
          }}
        />
        <span>Son à l’arrivée d’un nouveau message ou d’une notification <span className="block text-xs text-muted">Sur cet appareil, quand IsoTeams est ouvert.</span></span>
      </label>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={digest}
          onChange={(e) => {
            setDigest(e.target.checked);
            start(() => setWeeklyDigest(e.target.checked));
          }}
        />
        <span>Résumé de la semaine par e-mail, le lundi matin {!mailOn && <span className="block text-xs text-muted">L’envoi d’e-mails n’est pas encore activé sur IsoTeams.</span>}</span>
      </label>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
        <button type="button" className="btn btn-ghost" onClick={() => start(() => restartOnboarding())}>Revoir la prise en main</button>
        <span className="text-xs text-muted">Raccourcis : Ctrl+K recherche rapide · Ctrl+Maj+F filtrer la liste · Alt+N nouveau message · Alt+R citer le message sous le pointeur (ou le dernier reçu) · Alt+Maj+R répondre au dernier message reçu · ↑ dans une zone de saisie vide : modifier mon dernier message</span>
      </div>
    </div>
  );
}
