"use client";

import dynamic from "next/dynamic";

import { useEffect, useOptimistic, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { toggleChatReaction, toggleReaction } from "@/lib/actions";
import { IconSmile } from "@/components/icons";
import { Emoji } from "@/components/emoji";

import { anchorStyle } from "@/lib/anchor";

// Sélecteur chargé à l'ouverture seulement : il embarque le catalogue des émojis (audit du 23/12/2026).
const EmojiPanel = dynamic(() => import("@/components/client/emoji-panel").then((m) => m.EmojiPanel), { ssr: false, loading: () => <div className="h-[380px] w-[352px] max-w-full" aria-busy="true" /> });

/** Demande de réaction venue de la barre rapide au survol du message (voir QuickReactBar). */
export const REACT_EVENT = "isoteams:react";
export type ReactEventDetail = { messageId: string; emoji: string };

export type ReactionSummary = { emoji: string; count: number; mine: boolean; names: string[] };

export function Reactions({
  messageId,
  reactions,
  canReact,
  kind = "channel",
  align = "left",
}: {
  messageId: string;
  reactions: ReactionSummary[];
  canReact: boolean;
  kind?: "channel" | "chat";
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const [, start] = useTransition();
  const [optimistic, apply] = useOptimistic(reactions, (state: ReactionSummary[], emoji: string) => {
    const found = state.find((r) => r.emoji === emoji);
    if (found?.mine)
      return state.map((r) => (r.emoji === emoji ? { ...r, count: r.count - 1, mine: false, names: r.names.filter((n) => n !== "Vous") } : r)).filter((r) => r.count > 0);
    // Une seule réaction par personne : l'ancienne est retirée.
    const without = state
      .map((r) => (r.mine ? { ...r, count: r.count - 1, mine: false, names: r.names.filter((n) => n !== "Vous") } : r))
      .filter((r) => r.count > 0);
    return found
      ? without.map((r) => (r.emoji === emoji ? { ...r, count: r.count + 1, mine: true, names: [...r.names, "Vous"] } : r))
      : [...without, { emoji, count: 1, mine: true, names: ["Vous"] }];
  });

  function toggle(emoji: string) {
    setOpen(false);
    start(async () => {
      apply(emoji);
      await (kind === "chat" ? toggleChatReaction : toggleReaction)(messageId, emoji);
    });
  }
  const toggleRef = useRef(toggle);
  useEffect(() => {
    toggleRef.current = toggle;
  });
  useEffect(() => {
    const on = (ev: Event) => {
      const d = (ev as CustomEvent<ReactEventDetail>).detail;
      if (d?.messageId === messageId) toggleRef.current(d.emoji);
    };
    window.addEventListener(REACT_EVENT, on);
    return () => window.removeEventListener(REACT_EVENT, on);
  }, [messageId]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  if (!canReact && optimistic.length === 0) return null;
  const empty = optimistic.length === 0;
  return (
    // Sans réaction : rien sur ordinateur (la barre au survol sert à réagir), le bouton « + » seul sur téléphone.
    <div ref={box} className={`relative flex flex-wrap items-center gap-1 ${empty ? "mt-1 sm:mt-0" : "mt-1.5"} ${align === "right" ? "justify-end" : ""}`}>
      {optimistic.map((r) => (
        <button
          key={r.emoji}
          type="button"
          disabled={!canReact}
          onClick={() => toggle(r.emoji)}
          title={r.names.join(", ")}
          aria-pressed={r.mine}
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[13px] transition ${
            r.mine ? "border-navy/40 bg-navy-50 text-navy" : "border-line bg-white hover:bg-paper"
          }`}
        >
          <Emoji e={r.emoji} size={18} />
          <span className="text-xs font-semibold">{r.count}</span>
        </button>
      ))}
      {canReact && (
        <button
          type="button"
          onClick={(e) => { setPos(anchorStyle(e.currentTarget, 352, 430, align)); setOpen(!open); }}
          className={`h-[26px] w-[34px] items-center justify-center rounded-full border border-line bg-white text-muted hover:bg-paper hover:text-text ${empty ? "inline-flex sm:hidden" : "inline-flex"}`}
          aria-label="Ajouter une réaction"
          aria-expanded={open}
        >
          <IconSmile width={16} height={16} />
          <span className="-ml-0.5 text-[11px] font-bold">+</span>
        </button>
      )}
      {open && (
        <div style={{ ...pos, width: undefined }} className="z-50 overflow-hidden rounded-lg border border-line bg-white shadow-xl">
          <EmojiPanel onPick={toggle} />
        </div>
      )}
    </div>
  );
}
