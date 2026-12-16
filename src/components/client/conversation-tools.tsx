"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Search, X } from "lucide-react";
import { renameConversation } from "@/lib/actions";
import { DRAFTS_EVENT, draftText } from "@/lib/drafts";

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
      <h2 className="truncate text-[15px] font-semibold">{title}</h2>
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

/** Loupe de recherche limitée à une conversation ou à un canal (l'API renvoie l'adresse de chaque résultat). */
function ScopedSearch({ endpoint, label }: { endpoint: string; label: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [more, setMore] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  useEffect(() => {
    const term = q.trim();
    if (!open || term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`${endpoint}?q=${encodeURIComponent(term)}`, { signal: ctrl.signal, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { results: [], more: false }))
        .then((d: { results: Hit[]; more: boolean }) => {
          setHits(d.results);
          setMore(d.more);
        })
        .catch(() => {});
    }, 250);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, open, endpoint]);
  const shown = q.trim().length >= 2 ? hits : null;
  const fmt = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text" aria-label={label} title={label}>
        <Search size={18} strokeWidth={1.75} aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-40 w-[min(24rem,calc(100vw-2rem))] rounded-lg border border-line bg-white p-2 shadow-xl">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={label} aria-label={label} className="input w-full" />
          <ul className="mt-2 max-h-80 overflow-y-auto">
            {q.trim().length < 2 && <li className="px-2 py-2 text-xs text-muted">Tapez au moins 2 caractères.</li>}
            {shown?.length === 0 && <li className="px-2 py-2 text-xs text-muted">Aucun résultat.</li>}
            {shown?.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  onClick={() => { setOpen(false); router.push(h.href); }}
                  className="block w-full rounded px-2 py-1.5 text-left hover:bg-paper"
                >
                  <span className="flex justify-between gap-2 text-xs text-muted"><span className="truncate font-semibold text-text">{h.author}</span><span className="shrink-0">{fmt.format(new Date(h.at))}</span></span>
                  <span className="line-clamp-2 text-sm">{h.text}</span>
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
                    const r = await fetch(`${endpoint}?q=${encodeURIComponent(q.trim())}&avant=${last?.id ?? ""}`, { cache: "no-store" });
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
        </div>
      )}
    </div>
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
