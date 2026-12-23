"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FileText, Hash, ListTodo, MessageCircle, MessagesSquare, Search, Users } from "lucide-react";
import { normSearch, searchWords } from "@/lib/search-norm";
import { Avatar } from "@/components/ui";

type QuickItem = { kind: "conversation" | "canal" | "personne"; label: string; hint: string; href: string };
type Recent = { id: string; name: string; color: string };
type Msg = { id: string; author: string; at: string; text: string; where: string; href: string };

const SCOPES: [string, string, typeof Search][] = [
  ["messages", "Messages", MessagesSquare],
  ["fichiers", "Fichiers", FileText],
  ["canaux", "Canaux", Hash],
  ["personnes", "Conversations", MessageCircle],
  ["taches", "Tâches", ListTodo],
];

function Marked({ text, words }: { text: string; words: string[] }) {
  const n = normSearch(text);
  let first = -1;
  let len = 0;
  for (const w of words) {
    const i = n.indexOf(w);
    if (i >= 0 && (first < 0 || i < first)) {
      first = i;
      len = w.length;
    }
  }
  if (first < 0) return <>{text}</>;
  // Une lettre accentuée garde la même place en forme normalisée (une lettre pour une lettre).
  return (
    <>
      {text.slice(0, first)}
      <mark className="rounded-sm bg-coral-50 px-px text-text">{text.slice(first, first + len)}</mark>
      {text.slice(first + len)}
    </>
  );
}

/**
 * Recherche du haut en direct (lot D4), comme dans Teams. Avant la frappe : pastilles de type, « Rechercher dans cette
 * conversation (Ctrl+F) », personnes récentes. Pendant la frappe (2 caractères, 200 ms) : conversations, canaux et
 * personnes, puis messages récents surlignés, puis « Appuyez sur Entrée… ». Flèches et Entrée au clavier.
 */
export function LiveSearch() {
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<QuickItem[] | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const term = q.trim();
  const words = searchWords(term);
  const typing = term.length >= 2;
  const inScope = path.startsWith("/conversations/") || /^\/t\/[^/]+\/[^/]+/.test(path);

  // Relue à chaque ouverture (audit du 23/12/2026) : un canal ou une conversation créé depuis apparaît ;
  // la liste précédente reste affichée en attendant.
  useEffect(() => {
    if (!open) return;
    fetch("/api/quick", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [], recent: [] }))
      .then((d: { items: QuickItem[]; recent?: Recent[] }) => {
        setItems(d.items);
        setRecent(d.recent ?? []);
      })
      .catch(() => setItems((cur) => cur ?? []));
  }, [open]);
  useEffect(() => {
    if (!open || !typing) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((d: { results: Msg[] }) => setMsgs(d.results))
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [term, open, typing]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const match = (i: QuickItem) => words.every((w) => normSearch(`${i.label} ${i.hint}`).includes(w));
  const by = (k: QuickItem["kind"]) => (typing && items ? items.filter((i) => i.kind === k && match(i)).slice(0, 4) : []);
  const hits = { conversation: by("conversation"), canal: by("canal"), personne: by("personne") };
  const flat = typing ? [...hits.conversation, ...hits.canal, ...hits.personne, ...(typing ? msgs : [])].map((x) => x.href) : [];
  const go = (href: string) => {
    setOpen(false);
    setQ("");
    setMsgs([]);
    input.current?.blur();
    router.push(href);
  };
  const all = (onglet?: string) => `/recherche?${new URLSearchParams({ q: term, ...(onglet ? { onglet } : {}) })}`;

  const group = (title: string, list: QuickItem[], Icon: typeof Search, offset: number) =>
    list.length > 0 && (
      <div>
        <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</p>
        {list.map((i, n) => (
          <button key={i.href} type="button" onMouseEnter={() => setActive(offset + n)} onClick={() => go(i.href)} className={`flex w-full items-center gap-3 px-3 py-1.5 text-left text-sm ${active === offset + n ? "bg-paper" : ""}`}>
            <Icon size={16} className="shrink-0 text-muted" aria-hidden />
            <span className="min-w-0 flex-1 truncate"><Marked text={i.label} words={words} /></span>
            <span className="shrink-0 truncate text-xs text-muted">{i.hint}</span>
          </button>
        ))}
      </div>
    );
  const o1 = hits.conversation.length;
  const o2 = o1 + hits.canal.length;
  const o3 = o2 + hits.personne.length;

  return (
    <div ref={box} className="relative mx-auto hidden w-full max-w-xl sm:block" role="search">
      <form
        action="/recherche"
        onSubmit={(e) => {
          e.preventDefault();
          if (active >= 0 && flat[active]) go(flat[active]);
          else if (term) go(all());
        }}
      >
        <label className="relative block">
          <span className="sr-only">Rechercher</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/70 peer-focus:text-muted" aria-hidden />
          <input
            ref={input}
            name="q"
            value={q}
            autoComplete="off"
            onChange={(e) => {
              setQ(e.target.value);
              setActive(-1);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setOpen(false);
                input.current?.blur();
              } else if (e.key === "ArrowDown" && flat.length) {
                e.preventDefault();
                setActive((a) => (a + 1) % flat.length);
              } else if (e.key === "ArrowUp" && flat.length) {
                e.preventDefault();
                setActive((a) => (a <= 0 ? flat.length - 1 : a - 1));
              }
            }}
            placeholder="Rechercher des messages, des fichiers et des tâches"
            aria-expanded={open}
            aria-controls="live-search-panel"
            role="combobox"
            className="h-8 w-full rounded-md border border-white/10 bg-white/12 pl-9 pr-3 text-sm text-white outline-none placeholder:text-white/65 focus:bg-white focus:text-text focus:placeholder:text-muted"
          />
        </label>
      </form>
      {open && (
        <div id="live-search-panel" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[70vh] overflow-y-auto rounded-lg border border-line bg-white pb-1 text-text shadow-2xl">
          {!typing ? (
            <div className="space-y-2 p-3">
              <div className="flex flex-wrap gap-1.5">
                {SCOPES.map(([k, l, Icon]) => (
                  <button key={k} type="button" onClick={() => (term ? go(all(k)) : input.current?.focus())} className="flex h-7 items-center gap-1.5 rounded-full border border-line px-2.5 text-xs hover:bg-paper">
                    <Icon size={14} aria-hidden /> {l}
                  </button>
                ))}
              </div>
              {inScope && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    input.current?.blur();
                    document.dispatchEvent(new KeyboardEvent("keydown", { key: "f", ctrlKey: true, bubbles: true }));
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-paper"
                >
                  <Search size={16} className="text-muted" aria-hidden />
                  <span className="flex-1">Rechercher dans {path.startsWith("/conversations/") ? "cette conversation" : "ce canal"}</span>
                  <kbd className="font-sans text-xs text-muted">Ctrl+F</kbd>
                </button>
              )}
              {recent.length > 0 && (
                <div>
                  <p className="pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Personnes récentes</p>
                  <div className="flex flex-wrap gap-3">
                    {recent.map((p) => (
                      <button key={p.id} type="button" onClick={() => go(`/conversations/new?avec=${p.id}`)} className="flex w-14 flex-col items-center gap-1 text-center text-[11px] hover:text-navy" title={p.name}>
                        <Avatar id={p.id} name={p.name} color={p.color} size={36} />
                        <span className="w-full truncate">{p.name.split(" ")[0]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {term.length === 1 && <p className="text-xs text-muted">Tapez au moins 2 caractères.</p>}
            </div>
          ) : (
            <>
              {group("Conversations", hits.conversation, MessageCircle, 0)}
              {group("Canaux", hits.canal, Hash, o1)}
              {group("Personnes", hits.personne, Users, o2)}
              {msgs.length > 0 && (
                <div>
                  <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Messages récents</p>
                  {msgs.map((m, n) => (
                    <button key={m.id} type="button" onMouseEnter={() => setActive(o3 + n)} onClick={() => go(m.href)} className={`block w-full px-3 py-1.5 text-left ${active === o3 + n ? "bg-paper" : ""}`}>
                      <span className="flex justify-between gap-2 text-xs text-muted"><span className="truncate font-semibold text-text">{m.author}</span><span className="shrink-0 truncate">{m.where}</span></span>
                      <span className="line-clamp-1 text-sm"><Marked text={m.text} words={words} /></span>
                    </button>
                  ))}
                </div>
              )}
              <button type="button" onClick={() => go(all())} className="mt-1 block w-full border-t border-line px-3 py-2 text-left text-xs text-muted hover:bg-paper">
                Appuyez sur <kbd className="font-sans font-semibold">Entrée</kbd> pour afficher tous les résultats de « {term} »
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
