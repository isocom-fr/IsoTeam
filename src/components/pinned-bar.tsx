"use client";

import Link from "next/link";
import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { ChevronLeft, ChevronRight, List, PinOff } from "lucide-react";
import { MoreMenu } from "@/components/client/menu";
import { pinChatMessage, pinMessage } from "@/lib/actions";

export type PinnedItem = { id: string; href: string; author: string; text: string; at?: string; kind?: "message" | "chat" };

const day = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Paris" });

/**
 * Bandeau des messages épinglés, comme dans Teams (lot G) : une ligne avec l'icône d'épingle, le prénom de l'auteur,
 * le message en gras et sa date ; flèches pour passer d'un épinglé à l'autre, « … » pour tout afficher ou désépingler.
 */
export function PinnedBar({ items }: { items: PinnedItem[] }) {
  const [index, setIndex] = useState(0);
  const [all, setAll] = useState(false);
  const [, start] = useTransition();
  if (items.length === 0) return null;
  const i = Math.min(index, items.length - 1);
  const p = items[i];
  const unpin = (x: PinnedItem) =>
    start(async () => {
      try {
        await (x.kind === "chat" ? pinChatMessage(x.id, false) : pinMessage(x.id, false));
      } catch {
        /* droit refusé (pas membre) : le bandeau reste tel quel */
      }
    });
  const first = (name: string) => name.split(" ")[0];
  return (
    <div className="shrink-0 border-b border-line bg-white">
      <div className="flex items-center gap-3 px-3 py-2 text-[13px] sm:px-5">
        <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" className="shrink-0 text-muted" aria-label="Épinglé">
          <path d="M13.33 2.48a1.5 1.5 0 0 0-2.4.38L9.2 6.36a1.5 1.5 0 0 1-.77.72l-3.07 1.3a1 1 0 0 0-.32 1.64L7.29 12.3 3.15 16.44 3 17l.56-.15 4.14-4.14 2.27 2.27a1 1 0 0 0 1.63-.32l1.3-3.07a1.5 1.5 0 0 1 .72-.76l3.5-1.75a1.5 1.5 0 0 0 .4-2.4zm-1.5.82a.5.5 0 0 1 .8-.12l4.2 4.2a.5.5 0 0 1-.13.8l-3.5 1.75a2.5 2.5 0 0 0-1.2 1.27l-1.3 3.07-5.86-5.86 3.07-1.3a2.5 2.5 0 0 0 1.27-1.2z" />
        </svg>
        <Link href={p.href} className="flex min-w-0 flex-1 items-baseline gap-3 hover:underline">
          <span className="shrink-0 text-muted">{first(p.author)}</span>
          <span className="min-w-0 flex-1 truncate font-semibold text-text">{p.text || "Message"}</span>
        </Link>
        {items.length > 1 && (
          <span className="flex shrink-0 items-center gap-0.5 text-xs text-muted">
            <button type="button" className="rounded p-0.5 hover:bg-black/5" aria-label="Épinglé précédent" onClick={() => setIndex((i - 1 + items.length) % items.length)}>
              <ChevronLeft size={14} aria-hidden />
            </button>
            {i + 1}/{items.length}
            <button type="button" className="rounded p-0.5 hover:bg-black/5" aria-label="Épinglé suivant" onClick={() => setIndex((i + 1) % items.length)}>
              <ChevronRight size={14} aria-hidden />
            </button>
          </span>
        )}
        {p.at && <span className="shrink-0 text-xs text-muted">{day.format(new Date(p.at))}</span>}
        <MoreMenu
          label="Options du message épinglé"
          items={[
            { label: all ? "Masquer la liste des épinglés" : "Afficher tous les messages épinglés", icon: List, hidden: items.length < 2, onSelect: () => setAll(!all) },
            { label: "Désépingler", icon: PinOff, onSelect: () => unpin(p) },
          ]}
        />
      </div>
      {all && items.length > 1 && (
        <ul className="max-h-56 overflow-y-auto border-t border-line px-3 py-1 sm:px-5">
          {items.map((x) => (
            <li key={x.id}>
              <Link href={x.href} className="flex items-baseline gap-3 rounded px-1 py-1.5 text-[13px] hover:bg-paper">
                <span className="shrink-0 text-muted">{first(x.author)}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{x.text || "Message"}</span>
                {x.at && <span className="shrink-0 text-xs text-muted">{day.format(new Date(x.at))}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
