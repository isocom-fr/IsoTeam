"use client";

import { useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { Bell, BellOff, ChevronDown } from "lucide-react";
import { CHOOSABLE, PRESENCE_DURATIONS, PRESENCES, type PresenceDuration, type PresenceKey } from "@/lib/presence";
import { PresenceIcon, refreshPresence } from "@/components/client/presence";
import { createReminder, restartOnboarding, setChannelMuted, setConversationMuted, setNotifPause, setNotifSound, setPresence, setTyping, setWeeklyDigest, setWorkLocation } from "@/lib/lotb-actions";
import { laterTodayAvailable, reminderHint, remindTime, type ReminderWhen } from "@/lib/reminder-times";
import { SOUND_KEY, soundEnabled } from "@/components/client/tab-badge";
import { playSound, SOUNDS } from "@/components/client/sounds";
import { Switch } from "@/components/client/switch";
import { errorText } from "@/lib/user-error";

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

/** Choix proposés par « Rappelez-le moi », avec l'heure calculée (menu du message et fenêtre). */
export function reminderChoices(now = new Date()): { when: ReminderWhen; label: string; hint: string }[] {
  const list: [ReminderWhen, string][] = [
    ["20m", "Dans 20 minutes"],
    ...(laterTodayAvailable(now) ? [["later", "Plus tard aujourd’hui"] as [ReminderWhen, string]] : []),
    ["tomorrow", "Demain 9:00"],
    ["monday", "Semaine prochaine lun. 9:00"],
  ];
  return list.map(([when, label]) => ({ when, label, hint: reminderHint(remindTime(when, now), now) }));
}

const doneLabel = (iso: string) => new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

/** Valeur par défaut du champ « Personnalisé » : demain 9:00, en heure locale du navigateur. */
function defaultLocal() {
  const d = remindTime("tomorrow");
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Rappel créé depuis le menu (sans fenêtre) : message de confirmation bref. */
export async function remindFromMenu(kind: "message" | "chat", id: string, when: ReminderWhen) {
  const r = await createReminder(kind, id, when);
  return `Rappel prévu ${doneLabel(r.remindAt)}.`;
}

/** Choix de l'heure de « Rappelez-le moi » (fenêtre « Personnalisé » : date et heure libres). */
export function ReminderPicker({ kind, id, align = "right", onClose, custom = false }: { kind: "message" | "chat"; id: string; align?: "left" | "right"; onClose: () => void; custom?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [at, setAt] = useState(defaultLocal);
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
  const create = (when: ReminderWhen | { at: string }) =>
    start(async () => {
      try {
        const r = await createReminder(kind, id, when);
        setDone(doneLabel(r.remindAt));
      } catch (e) {
        setError(errorText(e, "Rappel impossible."));
      }
    });
  return (
    <div ref={ref} role="dialog" aria-label="Rappelez-le moi" className={`absolute top-full z-40 mt-1 w-64 rounded-lg border border-line bg-white py-1 text-sm shadow-xl ${align === "right" ? "right-0" : "left-0"}`}>
      <p className="px-3 py-1.5 text-xs font-semibold text-muted">Rappelez-le moi</p>
      {done ? (
        <p className="px-3 py-2 text-navy">Rappel prévu {done}.</p>
      ) : custom ? (
        <form
          className="space-y-2 px-3 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            create({ at: new Date(at).toISOString() });
          }}
        >
          <input type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} className="input h-9 text-sm" aria-label="Date et heure du rappel" />
          <button className="btn btn-primary w-full" disabled={pending}>Programmer le rappel</button>
        </form>
      ) : (
        reminderChoices().map((c) => (
          <button key={c.when} type="button" disabled={pending} className="flex w-full justify-between px-3 py-2 text-left hover:bg-paper" onClick={() => create(c.when)}>
            <span>{c.label}</span>
            <span className="text-xs text-muted">{c.hint}</span>
          </button>
        ))
      )}
      {error && <p className="px-3 pb-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/**
 * « Suspendre les notifications » (lot C4) : ni notification système ni son ; e-mails différés jusqu'à la reprise.
 */
function NotifPause({ pausedUntil }: { pausedUntil: string | null }) {
  const [until, setUntil] = useState(pausedUntil);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const active = until && new Date(until) > new Date();
  const label = active ? new Date(until!).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }) : null;
  const set = (v: "1h" | "2h" | "tomorrow" | null) => {
    setOpen(false);
    start(async () => {
      setUntil(await setNotifPause(v));
    });
  };
  if (active)
    return (
      <div className="mt-2 flex items-center gap-2 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
        <BellOff size={14} aria-hidden />
        <span className="flex-1">Notifications suspendues jusqu’à {label}</span>
        <button type="button" disabled={pending} onClick={() => set(null)} className="font-semibold underline">Reprendre</button>
      </div>
    );
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} disabled={pending} className="flex w-full items-center gap-2 rounded-md border border-line px-2.5 py-2 text-left text-sm hover:bg-paper">
        <BellOff size={14} className="text-muted" aria-hidden />
        <span className="flex-1">Suspendre les notifications</span>
        <ChevronDown size={16} className="text-muted" aria-hidden />
      </button>
      {open && (
        <ul className="mt-1 overflow-hidden rounded-md border border-line bg-white py-1 text-sm">
          {(
            [
              ["1h", "Pendant 1 heure"],
              ["2h", "Pendant 2 heures"],
              ["tomorrow", "Jusqu’à demain 8 h"],
            ] as const
          ).map(([v, l]) => (
            <li key={v}>
              <button type="button" onClick={() => set(v)} className="w-full px-2.5 py-1.5 text-left hover:bg-paper">{l}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Choix de la présence dans le menu du compte, comme dans Teams. */
export function PresencePicker({ userId, chosen, current, until, pausedUntil }: { userId: string; chosen: string | null; current: PresenceKey; until?: string | null; pausedUntil?: string | null }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<PresenceKey>(current);
  const [auto, setAuto] = useState(!chosen);
  // « Aujourd'hui » par défaut (audit du 28/12/2026) : « Ne pas déranger » choisi en passant restait pour toujours.
  const [duration, setDuration] = useState<PresenceDuration>("today");
  const [pending, start] = useTransition();
  const pick = (p: PresenceKey | null) => {
    setOpen(false);
    // Retour à l'automatique : la personne est là, donc « Disponible » (l'ancien état restait affiché).
    setValue(p ?? "available");
    setAuto(!p);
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
          {auto && <span className="text-xs text-muted"> · automatique</span>}
          {!auto && chosen === value && untilLabel && <span className="text-xs text-muted"> · jusqu’à {untilLabel}</span>}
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
      <NotifPause pausedUntil={pausedUntil ?? null} />
    </div>
  );
}

/** Mon compte : son, résumé du lundi, prise en main, raccourcis. */
export function MoreSettings({ weekly, mailOn, sound: initialSound = "carillon", tabFlash = true }: { weekly: boolean; mailOn: boolean; sound?: string; tabFlash?: boolean }) {
  // Son : choix du compte ; l'ancien interrupteur « off » de cet appareil vaut « Aucun » tant que le compte garde le défaut.
  const [sound, setSound] = useState(() => (typeof window !== "undefined" && initialSound === "carillon" && !soundEnabled("carillon") ? "aucun" : initialSound));
  const [flash, setFlash] = useState(tabFlash);
  const [digest, setDigest] = useState(weekly);
  const [, start] = useTransition();
  return (
    <div className="space-y-3 text-sm">
      <fieldset className="space-y-1.5">
        <legend className="mb-1">Son à l’arrivée d’un nouveau message ou d’une notification <span className="block text-xs text-muted">Quand IsoTeams est ouvert. Sons créés par IsoTeams, sans service extérieur.</span></legend>
        <div className="flex flex-wrap gap-2">
          {SOUNDS.map((x) => (
            <label key={x.id} className={`flex items-center gap-1.5 rounded-md border px-2 py-1 ${sound === x.id ? "border-navy bg-navy-50" : "border-line"}`}>
              <input
                type="radio"
                name="notif-sound"
                suppressHydrationWarning
                checked={sound === x.id}
                onChange={() => {
                  setSound(x.id);
                  try {
                    localStorage.setItem(SOUND_KEY, x.id === "aucun" ? "off" : "on");
                  } catch {}
                  playSound(x.id);
                  start(() => setNotifSound({ sound: x.id }));
                }}
              />
              {x.label}
              {x.id !== "aucun" && (
                <button type="button" onClick={() => playSound(x.id)} className="text-xs text-navy hover:underline" aria-label={`Écouter ${x.label}`}>
                  ▶
                </button>
              )}
            </label>
          ))}
        </div>
      </fieldset>
      <Switch
        checked={flash}
        onChange={(v) => {
          setFlash(v);
          start(() => setNotifSound({ tabFlash: v }));
        }}
        label="Faire clignoter l’onglet à l’arrivée d’un message"
        description="Quand IsoTeams est en arrière-plan, le titre de l’onglet alterne avec « Nouveau message de … » jusqu’à votre retour."
      />
      <Switch
        checked={digest}
        onChange={(v) => {
          setDigest(v);
          start(() => setWeeklyDigest(v));
        }}
        label="Résumé de la semaine par e-mail, le lundi matin"
        description={!mailOn ? "L’envoi d’e-mails n’est pas encore activé sur IsoTeams." : undefined}
      />
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
        <button type="button" className="btn btn-ghost" onClick={() => start(() => restartOnboarding())}>Revoir la prise en main</button>
        <span className="text-xs text-muted">Raccourcis : Ctrl+K recherche rapide · Ctrl+Maj+F filtrer la liste · Alt+N nouveau message · Alt+R citer le message sous le pointeur (ou le dernier reçu) · Alt+Maj+R répondre au dernier message reçu · ↑ dans une zone de saisie vide : modifier mon dernier message</span>
      </div>
    </div>
  );
}

/** « Définir un lieu de travail » (lot D4) : sous-partie repliable du menu du compte, pour aujourd'hui. */
export function WorkLocationRow({ location }: { location: "bureau" | "distance" | null }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(location);
  const [, start] = useTransition();
  const pick = (v: "bureau" | "distance" | null) => {
    setValue(v);
    setOpen(false);
    start(() => setWorkLocation(v));
  };
  const label = value === "bureau" ? "🏢 Au bureau aujourd’hui" : value === "distance" ? "🏠 À distance aujourd’hui" : null;
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-paper">
        <span className="flex-1">{label ?? "Définir un lieu de travail"}</span>
        <ChevronDown size={16} className={`text-muted transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <ul className="ml-2 border-l-2 border-line py-1 pl-2 text-sm">
          <li><button type="button" onClick={() => pick("bureau")} className="w-full rounded px-2 py-1.5 text-left hover:bg-paper">🏢 Bureau</button></li>
          <li><button type="button" onClick={() => pick("distance")} className="w-full rounded px-2 py-1.5 text-left hover:bg-paper">🏠 À distance</button></li>
          {value && <li><button type="button" onClick={() => pick(null)} className="w-full rounded px-2 py-1.5 text-left text-muted hover:bg-paper">Effacer</button></li>}
        </ul>
      )}
    </div>
  );
}
