"use client";

import { useMemo, useRef, useState } from "react";
import { Cat, Clock, Flag, Hand, Hash, Lightbulb, Pizza, Plane, Smile, Trophy, Users, type LucideIcon } from "lucide-react";
import { EMOJI_CATEGORIES, searchEmojis } from "@/lib/emoji";
import { Emoji } from "@/components/emoji";

const RECENT_KEY = "isoteams:emojis-recents"; // même clé qu'avant : les récents sont conservés
const ICONS: Record<string, LucideIcon> = {
  recent: Clock, smileys: Smile, gestes: Hand, personnes: Users, animaux: Cat, nourriture: Pizza,
  voyages: Plane, activites: Trophy, objets: Lightbulb, symboles: Hash, drapeaux: Flag,
};

export function readRecentEmojis(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 24) : [];
  } catch {
    return [];
  }
}
export function pushRecentEmoji(e: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...readRecentEmojis().filter((x) => x !== e)].slice(0, 24)));
  } catch {}
}

/**
 * Sélecteur d'émojis façon Teams : recherche en haut, sections défilantes (Récent, Smileys, Gestes…),
 * barre de catégories en bas. Images Fluent Emoji.
 */
export function EmojiPanel({ onPick, autoFocus = true, query }: { onPick: (e: string) => void; autoFocus?: boolean; /** Recherche fournie par le sélecteur unique (lot D3) : le champ interne est masqué. */ query?: string }) {
  const [ownQ, setQ] = useState("");
  const q = query ?? ownQ;
  const [recent] = useState(readRecentEmojis);
  const [active, setActive] = useState(recent.length ? "recent" : "smileys");
  const scroller = useRef<HTMLDivElement>(null);
  const sections = useMemo(
    () => [...(recent.length ? [{ id: "recent", label: "Récent", items: recent }] : []), ...EMOJI_CATEGORIES.map((c) => ({ id: c.id, label: c.label, items: c.items.map((i) => i[0]) }))],
    [recent],
  );
  const results = q ? searchEmojis(q) : null;

  const pick = (e: string) => {
    pushRecentEmoji(e);
    onPick(e);
  };
  const cell = (e: string) => (
    <button key={e} type="button" onClick={() => pick(e)} aria-label={e} title={e} className="flex aspect-square items-center justify-center rounded-md transition hover:bg-navy-50 focus-visible:bg-navy-50">
      <Emoji e={e} size={28} />
    </button>
  );

  return (
    <div className="flex w-[min(340px,calc(100vw-2rem))] flex-col" role="dialog" aria-label="Émojis">
      <div className="p-2" hidden={query !== undefined}>
        <input
          autoFocus={autoFocus && query === undefined}
          value={ownQ}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Trouver un émoji (merci, bravo, café…)"
          aria-label="Rechercher un émoji"
          className="input h-9 bg-paper text-sm"
        />
      </div>
      <div
        ref={scroller}
        className="h-64 overflow-y-auto px-2 pb-2"
        onScroll={(ev) => {
          if (results) return;
          const top = ev.currentTarget.scrollTop;
          let current = sections[0]?.id;
          for (const s of sections) {
            const el = ev.currentTarget.querySelector<HTMLElement>(`[data-sec="${s.id}"]`);
            if (el && el.offsetTop - 8 <= top) current = s.id;
          }
          if (current && current !== active) setActive(current);
        }}
      >
        {results ? (
          results.length ? <div className="grid grid-cols-8 gap-0.5">{results.map(cell)}</div> : <p className="py-8 text-center text-sm text-muted">Aucun émoji trouvé.</p>
        ) : (
          sections.map((s) => (
            <section key={s.id} data-sec={s.id}>
              <h3 className="sticky top-0 z-[1] bg-white py-1.5 text-xs font-semibold text-muted">{s.label}</h3>
              <div className="grid grid-cols-8 gap-0.5">{s.items.map(cell)}</div>
            </section>
          ))
        )}
      </div>
      {!results && (
        <div className="flex border-t border-line px-1" role="tablist" aria-label="Catégories d’émojis">
          {sections.map((s) => {
            const Icon = ICONS[s.id] ?? Smile;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={active === s.id}
                title={s.label}
                aria-label={s.label}
                onClick={() => {
                  setActive(s.id);
                  const el = scroller.current?.querySelector<HTMLElement>(`[data-sec="${s.id}"]`);
                  if (el && scroller.current) scroller.current.scrollTop = el.offsetTop - 4;
                }}
                className={`flex flex-1 justify-center rounded-md py-2 ${active === s.id ? "bg-navy-50 text-navy" : "text-muted hover:text-text"}`}
              >
                <Icon size={16} strokeWidth={2} aria-hidden />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
