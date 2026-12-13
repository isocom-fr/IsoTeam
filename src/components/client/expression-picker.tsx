"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { EMOJI_CATEGORIES, searchEmojis } from "@/lib/emojis";

export type Gif = { id: string; title: string; preview: string; url: string; width: number; height: number };

const RECENT_KEY = "isoteams:emojis-recents";

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 24) : [];
  } catch {
    return [];
  }
}
function pushRecent(e: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...readRecent().filter((x) => x !== e)].slice(0, 24)));
  } catch {}
}

/** Ferme un panneau au clic à l'extérieur ou sur Échap. */
function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open, close, ref]);
}

const PANEL_HEIGHT = 380; // hauteur maximale d'un panneau (recherche, onglets, grille)

/** Bord haut visible : celui du premier parent qui coupe son contenu (zone défilante), sinon le haut de la fenêtre. */
function visibleTop(el: HTMLElement) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === "auto" || o === "scroll" || o === "hidden") return Math.max(0, p.getBoundingClientRect().top);
  }
  return 0;
}

/**
 * Ouvre le panneau au-dessus du bouton s'il y a la place, sinon en dessous.
 * Évite que le panneau soit coupé quand la zone de saisie est en haut de l'écran (canal vide, nouvelle publication).
 */
function useOpenUp(open: boolean, ref: React.RefObject<HTMLElement | null>) {
  const [up, setUp] = useState(true);
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const above = r.top - visibleTop(ref.current);
    const below = window.innerHeight - r.bottom;
    setUp(above >= PANEL_HEIGHT || above >= below);
  }, [open, ref]);
  return up;
}

const toolBtn = "rounded p-1.5 text-muted hover:bg-black/5 hover:text-text aria-expanded:bg-navy-50 aria-expanded:text-navy";
const panelBase = "absolute left-0 z-40 w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-lg border border-line bg-white shadow-xl";
const panel = (up: boolean) => `${panelBase} ${up ? "bottom-full mb-2" : "top-full mt-2"}`;

export function EmojiButton({ onPick }: { onPick: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("recent");
  const [recent, setRecent] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const up = useOpenUp(open, ref);

  const list = q ? searchEmojis(q) : cat === "recent" ? recent : (EMOJI_CATEGORIES.find((c) => c.id === cat)?.items.map((i) => i[0]) ?? []);
  const tabs = [{ id: "recent", label: "Récents", icon: "🕘" }, ...EMOJI_CATEGORIES];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Insérer un émoji"
        title="Émojis"
        aria-expanded={open}
        className={toolBtn}
        onClick={() => {
          if (!open) {
            const r = readRecent();
            setRecent(r);
            setCat(r.length ? "recent" : EMOJI_CATEGORIES[0].id);
            setQ("");
          }
          setOpen(!open);
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0" /><path d="M9 9.5h.01M15 9.5h.01" strokeWidth="2.6" /></svg>
      </button>
      {open && (
        <div className={panel(up)} role="dialog" aria-label="Émojis">
          <div className="border-b border-line p-2">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un émoji (merci, bravo, café…)" aria-label="Rechercher un émoji" className="input h-8 text-sm" />
          </div>
          {!q && (
            <div className="flex border-b border-line px-1" role="tablist">
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={cat === t.id} title={t.label} aria-label={t.label} onClick={() => setCat(t.id)}
                  className={`flex-1 border-b-2 py-1.5 text-lg ${cat === t.id ? "border-coral" : "border-transparent opacity-60 hover:opacity-100"}`}>
                  {t.icon}
                </button>
              ))}
            </div>
          )}
          <div className="grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto p-2" role="listbox" aria-label="Émojis disponibles">
            {list.length === 0 && <p className="col-span-8 py-6 text-center text-sm text-muted">{q ? "Aucun émoji trouvé." : "Aucun émoji récent."}</p>}
            {list.map((e) => (
              <button
                key={e}
                type="button"
                role="option"
                aria-selected={false}
                aria-label={e}
                onClick={() => { pushRecent(e); onPick(e); setOpen(false); }}
                className="flex aspect-square items-center justify-center rounded text-[22px] hover:bg-navy-50"
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

let gifStatus: Promise<boolean> | null = null;
/** Les GIF sont-ils activés sur le serveur (clé KLIPY configurée) ? Une seule requête par page. */
function gifsEnabled() {
  gifStatus ??= fetch("/api/gifs?status=1").then((r) => (r.ok ? r.json() : { enabled: false })).then((j) => !!j.enabled).catch(() => false);
  return gifStatus;
}

export function GifButton({ onPick }: { onPick: (gif: Gif) => void }) {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<Gif[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  useDismiss(open, () => setOpen(false), ref);
  const up = useOpenUp(open, ref);

  useEffect(() => {
    let alive = true;
    gifsEnabled().then((v) => alive && setEnabled(v));
    return () => { alive = false; };
  }, []);

  async function load(query: string, page = 1) {
    const n = ++seq.current;
    setState("loading");
    try {
      const res = await fetch(`/api/gifs?${new URLSearchParams({ q: query, page: String(page) })}`);
      const j = await res.json();
      if (n !== seq.current) return;
      if (!res.ok) throw new Error(j.error ?? "Le service de GIF ne répond pas.");
      setGifs((g) => (page > 1 ? [...g, ...j.gifs] : j.gifs));
      setNext(j.next);
      setState("idle");
    } catch (e) {
      if (n !== seq.current) return;
      setError(e instanceof Error ? e.message : "Le service de GIF ne répond pas.");
      setState("error");
    }
  }

  // Recherche différée pendant la frappe (limite le nombre d'appels à KLIPY).
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => load(q.trim()), q ? 450 : 0);
    return () => clearTimeout(t);
  }, [q, open]);

  if (!enabled) return null;
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="Insérer un GIF" title="GIF" aria-expanded={open} className={toolBtn} onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" /><text x="12" y="15.2" textAnchor="middle" fontSize="7" fontWeight="700" fill="currentColor" stroke="none" fontFamily="system-ui, sans-serif">GIF</text></svg>
      </button>
      {open && (
        <div className={panel(up)} role="dialog" aria-label="GIF">
          <div className="border-b border-line p-2">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher sur KLIPY" aria-label="Rechercher un GIF" className="input h-8 text-sm" />
          </div>
          <div
            className="max-h-72 overflow-y-auto p-2"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (next !== null && state === "idle" && el.scrollTop + el.clientHeight > el.scrollHeight - 80) load(q.trim(), next);
            }}
          >
            {state === "error" && <p className="py-6 text-center text-sm text-red-700">{error}</p>}
            {state !== "error" && gifs.length === 0 && <p className="py-6 text-center text-sm text-muted">{state === "loading" ? "Chargement…" : "Aucun GIF trouvé."}</p>}
            <div className="columns-2 gap-2 [&>*]:mb-2">
              {gifs.map((g) => (
                <button key={g.id} type="button" onClick={() => { onPick(g); setOpen(false); setQ(""); }} className="block w-full overflow-hidden rounded-md bg-paper hover:ring-2 hover:ring-coral" title={g.title || "GIF"} aria-label={g.title || "GIF"}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- aperçu servi par le CDN KLIPY */}
                  <img src={g.preview} alt="" loading="lazy" referrerPolicy="no-referrer" className="block w-full" style={{ aspectRatio: `${g.width} / ${g.height}` }} />
                </button>
              ))}
            </div>
          </div>
          <p className="border-t border-line px-2 py-1 text-right text-[10px] font-semibold uppercase tracking-wide text-muted">Propulsé par KLIPY</p>
        </div>
      )}
    </div>
  );
}

/** Texte du message envoyé : le GIF est un lien KLIPY sur sa propre ligne, affiché en image dans le message. */
export const withGif = (body: string, gif: Gif | null) => [body.trim(), gif?.url].filter(Boolean).join("\n");

/** Aperçu du GIF choisi, avant envoi. */
export function GifPreview({ gif, onRemove }: { gif: Gif; onRemove: () => void }) {
  return (
    <div className="relative mx-3 mb-2 inline-block">
      {/* eslint-disable-next-line @next/next/no-img-element -- GIF servi par le CDN KLIPY */}
      <img src={gif.url} alt={gif.title || "GIF"} referrerPolicy="no-referrer" className="block max-h-40 rounded-md" />
      <button type="button" onClick={onRemove} aria-label="Retirer le GIF" className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black/80">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
  );
}

/** Insère un texte à la position du curseur d'une zone de texte contrôlée. */
export function insertAtCaret(el: HTMLTextAreaElement | null, value: string, text: string, set: (v: string) => void) {
  const start = el?.selectionStart ?? value.length;
  const end = el?.selectionEnd ?? value.length;
  set(value.slice(0, start) + text + value.slice(end));
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    el.setSelectionRange(start + text.length, start + text.length);
  });
}
