"use client";

import dynamic from "next/dynamic";

import { FlEmoji } from "@/components/fluent-icons";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { pushRecentEmoji, readRecentEmojis } from "@/components/client/emoji-recent";
import { Emoji } from "@/components/emoji";
import { errorText } from "@/lib/user-error";

// Sélecteur chargé à l'ouverture seulement : il embarque le catalogue des émojis (audit du 23/12/2026).
const EmojiPanel = dynamic(() => import("@/components/client/emoji-panel").then((m) => m.EmojiPanel), { ssr: false, loading: () => <div className="h-[380px] w-[352px] max-w-full" aria-busy="true" /> });

export type Gif = { id: string; title: string; preview: string; url: string; width: number; height: number };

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
const panelBase = "absolute z-40 w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-lg border border-line bg-white shadow-xl";
const panel = (up: boolean, align: "left" | "right" = "right") => `${panelBase} ${align === "left" ? "left-0" : "right-0"} ${up ? "bottom-full mb-2" : "top-full mt-2"}`;

export function EmojiButton({ onPick, align = "right", iconSize = 16 }: { onPick: (emoji: string) => void; align?: "left" | "right"; iconSize?: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const up = useOpenUp(open, ref);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label="Insérer un émoji" title="Émojis" aria-expanded={open} className={toolBtn} onClick={() => setOpen(!open)}>
        <FlEmoji size={iconSize} />
      </button>
      {open && (
        <div className={panel(up, align)}>
          <EmojiPanel onPick={(e) => { onPick(e); setOpen(false); }} />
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

const RECENT_GIFS = "isoteams:gifs-recents";
function readRecentGifs(): Gif[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_GIFS) ?? "[]");
    return Array.isArray(v) ? (v as Gif[]).filter((g) => g && typeof g.url === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}
function pushRecentGif(g: Gif) {
  try {
    localStorage.setItem(RECENT_GIFS, JSON.stringify([g, ...readRecentGifs().filter((x) => x.id !== g.id)].slice(0, 8)));
  } catch {}
}

/** GIF de KLIPY pour une recherche (tendances si vide), avec chargement de la suite au défilement. */
function useGifs(q: string, active: boolean) {
  const [gifs, setGifs] = useState<Gif[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const seq = useRef(0);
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
      setError(errorText(e, "Le service de GIF ne répond pas."));
      setState("error");
    }
  }
  // Recherche différée pendant la frappe (limite le nombre d'appels à KLIPY).
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => load(q.trim()), q ? 450 : 0);
    return () => clearTimeout(t);
  }, [q, active]);
  return { gifs, next, state, error, more: () => next !== null && state === "idle" && load(q.trim(), next) };
}

function GifGrid({ gifs, onPick }: { gifs: Gif[]; onPick: (g: Gif) => void }) {
  return (
    <div className="columns-2 gap-2 [&>*]:mb-2">
      {gifs.map((g) => (
        <button key={g.id} type="button" onClick={() => onPick(g)} className="block w-full overflow-hidden rounded-md bg-paper hover:ring-2 hover:ring-coral" title={g.title || "GIF"} aria-label={g.title || "GIF"}>
          {/* eslint-disable-next-line @next/next/no-img-element -- aperçu servi par le CDN KLIPY */}
          <img src={g.preview} alt="" loading="lazy" referrerPolicy="no-referrer" className="block w-full" style={{ aspectRatio: `${g.width} / ${g.height}` }} />
        </button>
      ))}
    </div>
  );
}

type Tab = "tout" | "emojis" | "gif";

/**
 * Sélecteur unique « Émojis, GIF » de la zone de saisie (lot D3), comme dans Teams : onglets Tout / Émojis / GIF,
 * recherche commune, « Récemment utilisés », « Tout afficher » par section. Sans clé KLIPY, seuls les émojis restent.
 */
export function ExpressionButton({ onEmoji, onGif, align = "right", iconSize = 16 }: { onEmoji: (emoji: string) => void; onGif: (gif: Gif) => void; /** Côté où s'ouvre le panneau (« left » quand le bouton est à gauche de la zone de saisie). */ align?: "left" | "right"; iconSize?: number }) {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("tout");
  const [q, setQ] = useState("");
  const [recentEmojis, setRecentEmojis] = useState<string[]>([]);
  const [recentGifs, setRecentGifs] = useState<Gif[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const up = useOpenUp(open, ref);
  const gifTab = enabled && (tab === "gif" || tab === "tout");
  const g = useGifs(q, open && gifTab);
  useEffect(() => {
    let alive = true;
    gifsEnabled().then((v) => alive && setEnabled(v));
    return () => { alive = false; };
  }, []);
  // Catalogue (mots-clés) chargé à la première ouverture du panneau (audit du 23/12/2026).
  const [catalog, setCatalog] = useState<typeof import("@/lib/emoji-search") | null>(null);
  useEffect(() => {
    if (!open || catalog) return;
    let alive = true;
    // Échec du chargement (réseau coupé) : le panneau reste sans émojis, une nouvelle ouverture réessaie.
    import("@/lib/emoji-search").then((m) => alive && setCatalog(m)).catch(() => {});
    return () => { alive = false; };
  }, [open, catalog]);
  const close = () => { setOpen(false); setQ(""); setTab("tout"); };
  const pickEmoji = (e: string) => { pushRecentEmoji(e); onEmoji(e); close(); };
  const pickGif = (gif: Gif) => { pushRecentGif(gif); onGif(gif); close(); };
  const emojis = !catalog ? [] : q ? catalog.searchEmojis(q) : (catalog.EMOJI_CATEGORIES[0]?.items.map((i) => i[0]) ?? []);
  const tabs: [Tab, string][] = enabled ? [["tout", "Tout"], ["emojis", "Émojis"], ["gif", "GIF"]] : [["tout", "Tout"], ["emojis", "Émojis"]];
  const head = (title: string, to?: Tab) => (
    <div className="flex items-center justify-between py-1.5">
      <h3 className="text-xs font-semibold text-muted">{title}</h3>
      {to && <button type="button" onClick={() => setTab(to)} className="text-xs font-semibold text-navy hover:underline">Tout afficher</button>}
    </div>
  );
  const cell = (e: string) => (
    <button key={e} type="button" onClick={() => pickEmoji(e)} aria-label={e} title={e} className="flex aspect-square items-center justify-center rounded-md hover:bg-navy-50">
      <Emoji e={e} size={26} />
    </button>
  );
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Émojis, GIF"
        title="Émojis, GIF"
        aria-expanded={open}
        className={toolBtn}
        onClick={() => {
          if (!open) {
            setRecentEmojis(readRecentEmojis());
            setRecentGifs(readRecentGifs());
          }
          setOpen(!open);
        }}
      >
        <FlEmoji size={iconSize} />
      </button>
      {open && (
        <div className={panel(up, align)} role="dialog" aria-label="Émojis, GIF">
          <div className="space-y-2 border-b border-line p-2">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={enabled ? "Rechercher des émojis et des GIF" : "Rechercher des émojis"} aria-label="Rechercher" className="input h-8 bg-paper text-sm" />
            <div className="flex gap-1" role="tablist" aria-label="Type">
              {tabs.map(([t, l]) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-3 py-0.5 text-xs ${tab === t ? "bg-navy text-white" : "text-muted hover:bg-black/5"}`}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          {tab === "emojis" ? (
            <EmojiPanel query={q} onPick={(e) => { onEmoji(e); close(); }} />
          ) : (
            <div
              className="max-h-72 overflow-y-auto px-2 pb-2"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (tab === "gif" && el.scrollTop + el.clientHeight > el.scrollHeight - 80) g.more();
              }}
            >
              {tab === "tout" && !q && (recentEmojis.length > 0 || recentGifs.length > 0) && (
                <section>
                  {head("Récemment utilisés")}
                  {recentEmojis.length > 0 && <div className="grid grid-cols-8 gap-0.5">{recentEmojis.slice(0, 16).map(cell)}</div>}
                  {enabled && recentGifs.length > 0 && <div className="mt-2"><GifGrid gifs={recentGifs.slice(0, 4)} onPick={pickGif} /></div>}
                </section>
              )}
              {tab === "tout" && (
                <section>
                  {head("Émojis", "emojis")}
                  {emojis.length ? <div className="grid grid-cols-8 gap-0.5">{emojis.slice(0, 24).map(cell)}</div> : <p className="py-2 text-sm text-muted">Aucun émoji trouvé.</p>}
                </section>
              )}
              {gifTab && (
                <section>
                  {head("GIF", tab === "tout" ? "gif" : undefined)}
                  {g.state === "error" && <p className="py-4 text-center text-sm text-red-700">{g.error}</p>}
                  {g.state !== "error" && g.gifs.length === 0 && <p className="py-4 text-center text-sm text-muted">{g.state === "loading" ? "Chargement…" : "Aucun GIF trouvé."}</p>}
                  <GifGrid gifs={tab === "tout" ? g.gifs.slice(0, 6) : g.gifs} onPick={pickGif} />
                </section>
              )}
            </div>
          )}
          {gifTab && <p className="border-t border-line px-2 py-1 text-right text-[10px] font-semibold uppercase tracking-wide text-muted">Propulsé par KLIPY</p>}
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
