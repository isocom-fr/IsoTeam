"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PRESENCES, type PresenceKey } from "@/lib/presence";
import { initials } from "@/lib/utils";

/* ---------- Présence : une seule requête groupée pour tous les avatars de la page, relue chaque minute ---------- */

const values = new Map<string, PresenceKey>();
const listeners = new Map<string, Set<() => void>>();
let pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let poll: ReturnType<typeof setInterval> | null = null;

async function load(ids: string[]) {
  for (let i = 0; i < ids.length; i += 200) {
    try {
      const r = await fetch(`/api/presence?ids=${ids.slice(i, i + 200).join(",")}`, { cache: "no-store" });
      if (!r.ok) continue;
      const data = (await r.json()) as Record<string, PresenceKey>;
      for (const [id, p] of Object.entries(data)) {
        if (values.get(id) === p) continue;
        values.set(id, p);
        listeners.get(id)?.forEach((fn) => fn());
      }
    } catch {
      /* hors ligne : on garde les dernières valeurs */
    }
  }
}

function request(id: string) {
  pending.add(id);
  timer ??= setTimeout(() => {
    const ids = [...pending];
    pending = new Set();
    timer = null;
    void load(ids);
  }, 40);
  poll ??= setInterval(() => {
    if (document.visibilityState === "visible" && listeners.size) void load([...listeners.keys()]);
  }, 60_000);
}

function subscribe(id: string, fn: () => void) {
  const set = listeners.get(id) ?? new Set();
  set.add(fn);
  listeners.set(id, set);
  if (!values.has(id)) request(id);
  return () => {
    set.delete(fn);
    if (set.size === 0) listeners.delete(id);
  };
}

/** Rafraîchit tout de suite (après un changement de sa propre présence). */
export function refreshPresence(id?: string) {
  if (id) values.delete(id);
  void load(id ? [id] : [...listeners.keys()]);
}

export function usePresence(id: string) {
  return useSyncExternalStore(
    (fn) => subscribe(id, fn),
    () => values.get(id) ?? null,
    () => null,
  );
}

/** Pastille de présence, comme dans Teams (vert, rouge, jaune, gris). */
export function PresenceIcon({ presence, size = 12, ring = true }: { presence: PresenceKey; size?: number; ring?: boolean }) {
  const c = PRESENCES[presence].color;
  const s = size;
  return (
    <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden className={ring ? "rounded-full bg-white ring-2 ring-white" : ""}>
      {presence === "offline" ? (
        <>
          <circle cx="8" cy="8" r="6.5" fill="none" stroke={c} strokeWidth="2" />
          <path d="m5.5 5.5 5 5m0-5-5 5" stroke={c} strokeWidth="1.6" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="7.5" fill={c} />
          {presence === "available" && <path d="m4.8 8.2 2.2 2.2 4.2-4.6" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
          {presence === "dnd" && <path d="M4.5 8h7" stroke="#fff" strokeWidth="2" strokeLinecap="round" />}
          {(presence === "away" || presence === "brb") && <path d="M8 4.5V8l2.3 1.6" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />}
        </>
      )}
    </svg>
  );
}

/** Pastille posée en bas à droite d'un avatar. */
export function PresenceDot({ id, size }: { id: string; size: number }) {
  const p = usePresence(id);
  if (!p) return null;
  const s = Math.max(10, Math.round(size * 0.34));
  return (
    <span className="pointer-events-none absolute -bottom-px -right-px leading-none" title={PRESENCES[p].label}>
      <PresenceIcon presence={p} size={s} />
    </span>
  );
}

/* ---------- Carte de profil (clic sur un avatar) ---------- */

type Person = { id: string; name: string; title: string | null; email: string; color: string; presence: PresenceKey; status: string | null; location: string | null; me: boolean };

export function ProfileCardTrigger({ id, children }: { id: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [person, setPerson] = useState<Person | null>(null);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setError(false);
      fetch(`/api/people/${id}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
        .then((p: Person) => setPerson(p))
        .catch(() => setError(true));
    }
  };
  const p = person?.id === id ? person : null;
  return (
    <span ref={ref} className="relative inline-flex shrink-0">
      <button type="button" onClick={toggle} aria-expanded={open} aria-haspopup="dialog" className="inline-flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-navy" aria-label="Voir la carte de profil">
        {children}
      </button>
      {open && (
        <div role="dialog" aria-label="Carte de profil" className="absolute left-0 top-full z-50 mt-1 w-72 rounded-lg border border-line bg-white p-4 text-left text-sm text-text shadow-xl">
          {error && <p className="text-muted">Profil indisponible.</p>}
          {!error && !p && <p className="text-muted">Chargement…</p>}
          {p && (
            <>
              <div className="flex items-center gap-3">
                <span className="relative inline-flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full text-lg font-semibold text-white" style={{ background: p.color }}>
                  {initials(p.name)}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/photo/u/${p.id}`} alt="" className="absolute inset-0 h-full w-full object-cover" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold">{p.name}</p>
                  {p.title && <p className="truncate text-xs text-muted">{p.title}</p>}
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs"><PresenceIcon presence={p.presence} size={12} ring={false} />{PRESENCES[p.presence].label}</p>
                </div>
              </div>
              {(p.status || p.location) && (
                <p className="mt-3 rounded bg-paper px-2 py-1.5 text-xs">{[p.location, p.status ? `« ${p.status} »` : null].filter(Boolean).join(" · ")}</p>
              )}
              <a href={`mailto:${p.email}`} className="mt-3 block truncate text-xs text-navy hover:underline">{p.email}</a>
              {!p.me && (
                <div className="mt-3 flex gap-2">
                  <Link href={`/conversations/new?avec=${p.id}`} className="btn btn-primary flex-1 justify-center" onClick={() => setOpen(false)}>Envoyer un message</Link>
                  <a href={`mailto:${p.email}`} className="btn btn-ghost">E-mail</a>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </span>
  );
}
