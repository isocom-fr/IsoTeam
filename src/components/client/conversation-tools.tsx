"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { Pencil, Search, X } from "lucide-react";
import { renameConversation } from "@/lib/actions";
import { DRAFTS_EVENT, draftText } from "@/lib/drafts";
import { normSearch, searchWords } from "@/lib/search-norm";
import { MoreMenu, type MenuItem } from "@/components/client/menu";
import { readJson } from "@/lib/read-json";
import { batchTooHeavy } from "@/lib/upload-size";

/** Nom d'une discussion de groupe, modifiable avec le crayon comme dans Teams. */
export function GroupTitle({ conversationId, title, custom }: { conversationId: string; title: string; custom: string | null }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(custom ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const fd = new FormData();
      fd.set("title", value);
      const r = await renameConversation(conversationId, undefined, fd);
      if (r && "error" in r && r.error) setError(r.error);
      else setEditing(false);
    });
  if (editing)
    return (
      <div className="flex items-center gap-2">
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setEditing(false);
          }}
          maxLength={80}
          placeholder="Nom du groupe"
          aria-label="Nom du groupe"
          className="input h-8 max-w-xs py-1 text-sm"
          disabled={pending}
        />
        <button type="button" className="btn btn-primary h-8 py-0" onClick={save} disabled={pending}>Enregistrer</button>
        <button type="button" className="rounded p-1 text-muted hover:bg-black/5" onClick={() => setEditing(false)} aria-label="Annuler"><X size={16} aria-hidden /></button>
        {error && <span className="text-xs text-red-700">{error}</span>}
      </div>
    );
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <h2 className="truncate text-[18px] font-bold">{title}</h2>
      <button type="button" onClick={() => { setValue(custom ?? ""); setEditing(true); }} className="shrink-0 rounded p-1 text-muted hover:bg-black/5 hover:text-text" aria-label="Renommer le groupe" title="Renommer le groupe">
        <Pencil size={15} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}

type Hit = { id: string; author: string; at: string; text: string; href: string };

/** Loupe de l'en-tête : recherche dans le contenu de la conversation, clic = aller au message. */
export function ConversationSearch({ conversationId }: { conversationId: string }) {
  return <ScopedSearch endpoint={`/api/conversations/${conversationId}/search`} label="Rechercher dans cette conversation" />;
}

/** Recherche dans un canal (lot C4) : publications et réponses, saut au message dans son fil. */
export function ChannelSearch({ channelId }: { channelId: string }) {
  return <ScopedSearch endpoint={`/api/channels/${channelId}/search`} label="Rechercher dans ce canal" />;
}

type Filters = { type: "" | "messages" | "fichiers" | "liens"; date: "" | "jour" | "7" | "30"; de: string; pj: boolean; mention: boolean };
const NO_FILTERS: Filters = { type: "", date: "", de: "", pj: false, mention: false };

/** Texte avec les mots cherchés surlignés (sans accents ni majuscules), extrait centré sur le premier mot trouvé. */
function Highlighted({ text, words }: { text: string; words: string[] }) {
  // Correspondance caractère par caractère entre le texte et sa forme normalisée.
  const chars = [...text];
  let norm = "";
  const owner: number[] = [];
  chars.forEach((c, i) => {
    const n = normSearch(c);
    norm += n;
    for (let k = 0; k < n.length; k++) owner.push(i);
  });
  const marks = new Array<boolean>(chars.length).fill(false);
  let first = -1;
  for (const w of words) {
    if (!w) continue;
    let at = norm.indexOf(w);
    while (at >= 0) {
      for (let k = at; k < at + w.length; k++) marks[owner[k]] = true;
      if (first < 0 || owner[at] < first) first = owner[at];
      at = norm.indexOf(w, at + w.length);
    }
  }
  const start = first > 60 ? first - 40 : 0;
  const slice = chars.slice(start, start + 220);
  const parts: React.ReactNode[] = [];
  let buf = "";
  let on = false;
  slice.forEach((c, i) => {
    const m = marks[start + i];
    if (m !== on && buf) {
      parts.push(on ? <mark key={i} className="rounded-sm bg-coral-50 px-px text-text">{buf}</mark> : buf);
      buf = "";
    }
    on = m;
    buf += c;
  });
  if (buf) parts.push(on ? <mark key="end" className="rounded-sm bg-coral-50 px-px text-text">{buf}</mark> : buf);
  return <>{start > 0 && "… "}{parts}</>;
}

/** Pastille de filtre avec menu de choix. */
function FilterPill({ label, active, items }: { label: string; active: boolean; items: MenuItem[] }) {
  return (
    <MoreMenu
      label={label}
      align="left"
      items={items}
      className={`flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs ${active ? "border-navy bg-navy text-white" : "border-line bg-white text-text hover:bg-paper"}`}
      icon={<>{label} <span aria-hidden>▾</span></>}
    />
  );
}

/**
 * Volet de recherche d'une conversation ou d'un canal (lot D3), comme le volet Détails : champ, pastilles de filtres
 * (type, date, personne, pièce jointe, mention), extraits surlignés, clic = aller au message (le volet reste ouvert).
 */
function ScopedSearch({ endpoint, label }: { endpoint: string; label: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [more, setMore] = useState(false);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const panel = useRef<HTMLElement>(null);
  const params = (extra: Record<string, string> = {}) =>
    new URLSearchParams({
      q: q.trim(),
      // « Messages » est transmis aussi (audit du 23/12/2026) : seul, il liste les messages récents.
      ...(f.type ? { type: f.type } : {}),
      ...(f.date ? { date: f.date } : {}),
      ...(f.de ? { de: f.de } : {}),
      ...(f.pj ? { pj: "1" } : {}),
      ...(f.mention ? { mention: "1" } : {}),
      ...extra,
    });
  const filtering = f.type !== "" || f.date !== "" || f.de !== "" || f.pj || f.mention;
  const ready = q.trim().length >= 2 || filtering;
  // Ctrl+F ouvre le volet (comme dans Teams) quand une conversation ou un canal est affiché.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setOpen(true);
        setTimeout(() => panel.current?.querySelector("input")?.focus(), 0);
      } else if (e.key === "Escape" && open && panel.current?.contains(document.activeElement)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => {
    if (!open || people.length) return;
    fetch(`${endpoint}?personnes=1`, { cache: "no-store" })
      .then((r) => readJson<{ people: { id: string; name: string }[] }>(r, { people: [] }))
      .then((d) => setPeople(d.people ?? []))
      .catch(() => {});
  }, [open, endpoint, people.length]);
  useEffect(() => {
    if (!open || !ready) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`${endpoint}?${params()}`, { signal: ctrl.signal, cache: "no-store" })
        .then((r) => readJson<{ results: Hit[]; more: boolean }>(r, { results: [], more: false }))
        .then((d) => {
          setHits(d.results);
          setMore(d.more);
        })
        .catch(() => {});
    }, 250);
    return () => { clearTimeout(t); ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, f, open, endpoint, ready]);
  const shown = ready ? hits : null;
  const words = searchWords(q);
  const fmt = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }));
  const dateLabel = { "": "Date", jour: "Aujourd’hui", "7": "7 derniers jours", "30": "30 derniers jours" }[f.date];
  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={`rounded p-1.5 hover:bg-black/5 hover:text-text ${open ? "bg-navy-50 text-navy" : "text-muted"}`} aria-label={label} title={`${label} (Ctrl+F)`}>
        <Search size={18} strokeWidth={1.75} aria-hidden />
      </button>
      {open && (
        <aside ref={panel} aria-label={label} className="fixed inset-x-0 bottom-0 top-12 z-40 flex flex-col border-l border-line bg-white shadow-xl sm:left-auto sm:w-[380px]">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-semibold">Rechercher</h2>
            <button type="button" onClick={() => setOpen(false)} className="rounded p-1 text-muted hover:bg-black/5 hover:text-text" aria-label="Fermer la recherche">
              <X size={18} aria-hidden />
            </button>
          </div>
          <div className="space-y-2 border-b border-line p-3">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={label} aria-label={label} className="input w-full" />
            <div className="flex flex-wrap gap-1.5">
              <FilterPill
                label={f.type === "fichiers" ? "Fichiers" : f.type === "liens" ? "Liens" : f.type === "messages" ? "Messages" : "Type"}
                active={f.type !== ""}
                items={[
                  { label: "Tous", checked: f.type === "", onSelect: () => set({ type: "" }) },
                  { label: "Messages", checked: f.type === "messages", onSelect: () => set({ type: "messages" }) },
                  { label: "Fichiers", checked: f.type === "fichiers", onSelect: () => set({ type: "fichiers" }) },
                  { label: "Liens", checked: f.type === "liens", onSelect: () => set({ type: "liens" }) },
                ]}
              />
              <FilterPill
                label={dateLabel}
                active={f.date !== ""}
                items={(
                  [
                    ["", "N’importe quand"],
                    ["jour", "Aujourd’hui"],
                    ["7", "7 derniers jours"],
                    ["30", "30 derniers jours"],
                  ] as const
                ).map(([v, l]) => ({ label: l, checked: f.date === v, onSelect: () => set({ date: v }) }))}
              />
              <FilterPill
                label={people.find((p) => p.id === f.de)?.name ?? "Personne"}
                active={f.de !== ""}
                items={[{ label: "Tout le monde", checked: f.de === "", onSelect: () => set({ de: "" }) }, ...people.map((p) => ({ label: p.name, checked: f.de === p.id, onSelect: () => set({ de: p.id }) }))]}
              />
              <button type="button" aria-pressed={f.pj} onClick={() => set({ pj: !f.pj })} className={`h-7 rounded-full border px-2.5 text-xs ${f.pj ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}>
                Avec pièce jointe
              </button>
              <button type="button" aria-pressed={f.mention} onClick={() => set({ mention: !f.mention })} className={`h-7 rounded-full border px-2.5 text-xs ${f.mention ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}>
                M’a mentionné
              </button>
              {filtering && (
                <button type="button" onClick={() => setF(NO_FILTERS)} className="h-7 px-1 text-xs text-navy hover:underline">
                  Effacer
                </button>
              )}
            </div>
          </div>
          <ul className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-2" aria-live="polite">
            {!ready && <li className="px-2 py-2 text-xs text-muted">Tapez au moins 2 caractères ou choisissez un filtre.</li>}
            {shown?.length === 0 && <li className="px-2 py-2 text-xs text-muted">Aucun résultat.</li>}
            {shown?.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => { router.push(h.href); /* Téléphone : le volet couvre tout l'écran, il se ferme pour montrer le message. */ if (matchMedia("(max-width: 639px)").matches) setOpen(false); }} className="block w-full rounded px-2 py-2 text-left hover:bg-paper">
                  <span className="flex justify-between gap-2 text-xs text-muted">
                    <span className="truncate font-semibold text-text">{h.author}</span>
                    <span className="shrink-0">{fmt.format(new Date(h.at))}</span>
                  </span>
                  <span className="line-clamp-3 text-sm"><Highlighted text={h.text} words={words} /></span>
                </button>
              </li>
            ))}
            {shown && more && (
              <li>
                <button
                  type="button"
                  className="w-full rounded px-2 py-1.5 text-center text-sm font-semibold text-navy hover:bg-paper"
                  onClick={async () => {
                    const last = shown.at(-1);
                    const r = await fetch(`${endpoint}?${params({ avant: last?.id ?? "" })}`, { cache: "no-store" });
                    if (!r.ok) return;
                    const d = (await r.json()) as { results: Hit[]; more: boolean };
                    setHits([...(hits ?? []), ...d.results]);
                    setMore(d.more);
                  }}
                >
                  Plus de résultats
                </button>
              </li>
            )}
          </ul>
        </aside>
      )}
    </>
  );
}

/** Aperçu dans la liste : « Brouillon : … » à la place du dernier message quand un brouillon existe sur cet appareil. */
export function DraftPreview({ conversationId, children }: { conversationId: string; children: React.ReactNode }) {
  const text = useSyncExternalStore(
    (fn) => {
      window.addEventListener(DRAFTS_EVENT, fn);
      window.addEventListener("storage", fn);
      return () => {
        window.removeEventListener(DRAFTS_EVENT, fn);
        window.removeEventListener("storage", fn);
      };
    },
    () => draftText(`c:${conversationId}`),
    () => "",
  );
  if (!text) return <>{children}</>;
  return (
    <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">
      <span className="text-coral-700">Brouillon :</span> {text}
    </span>
  );
}

/** « Envoyer un fichier » de l'onglet Partagé (lot D3) : envoie le ou les fichiers dans la conversation. */
export function SharedUpload({ conversationId }: { conversationId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={async (e) => {
          const files = [...(e.target.files ?? [])].slice(0, 10);
          e.target.value = "";
          if (!files.length) return;
          const heavy = batchTooHeavy(files);
          if (heavy) return setError(heavy);
          setBusy(true);
          setError(null);
          const fd = new FormData();
          fd.set("conversationId", conversationId);
          for (const f of files) fd.append("files", f);
          const res = await fetch("/api/chat-upload", { method: "POST", body: fd }).catch(() => null);
          setBusy(false);
          if (!res?.ok) setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "L’envoi a échoué.");
          else router.refresh();
        }}
      />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="btn btn-primary h-8 px-3 text-xs">
        {busy ? "Envoi…" : "Envoyer un fichier"}
      </button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
