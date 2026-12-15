"use client";

import { useEffect, useRef, useState } from "react";
import { ConversationRow, type ConversationRowData } from "@/components/conversation-row";

/** Conversations suivantes, chargées par 50 quand on arrive en bas de la liste. */
export function MoreConversations({ next, shown, preview, mutedApart }: { next: string | null; shown: string[]; preview: boolean; mutedApart: boolean }) {
  const [rows, setRows] = useState<ConversationRowData[]>([]);
  const [cursor, setCursor] = useState(next);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const shownKey = shown.join(",");
  // Liste du serveur rafraîchie (nouveau message) : on repart de son curseur, sans doublons.
  const [base, setBase] = useState(shownKey);
  if (base !== shownKey) {
    setBase(shownKey);
    setRows((r) => r.filter((c) => !shown.includes(c.id)));
  }
  useEffect(() => {
    const el = ref.current;
    if (!el || !cursor) return;
    const io = new IntersectionObserver(async (entries) => {
      if (!entries.some((e) => e.isIntersecting) || loading) return;
      setLoading(true);
      try {
        const r = await fetch(`/api/conversations/list?avant=${encodeURIComponent(cursor)}`, { cache: "no-store" });
        if (r.ok) {
          const d = (await r.json()) as { rows: ConversationRowData[]; next: string | null };
          setRows((cur) => [...cur, ...d.rows.filter((c) => !cur.some((x) => x.id === c.id))]);
          setCursor(d.next);
        }
      } finally {
        setLoading(false);
      }
    }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, loading]);
  const set = new Set(shown);
  return (
    <>
      {/* Les sections, épinglées et sourdines sont déjà sur la première page : ici, seulement la liste générale. */}
      {rows.filter((c) => !set.has(c.id) && !c.pinned && !c.sectionId && !(mutedApart && c.muted)).map((c) => <ConversationRow key={c.id} c={c} preview={preview} />)}
      {cursor && <li ref={ref} className="px-2 py-3 text-center text-xs text-muted">{loading ? "Chargement…" : "…"}</li>}
    </>
  );
}
