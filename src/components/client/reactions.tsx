"use client";

import { useOptimistic, useState, useTransition } from "react";
import { toggleChatReaction, toggleReaction } from "@/lib/actions";
import { REACTIONS } from "@/lib/utils";
import { IconSmile } from "@/components/icons";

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
  const [, start] = useTransition();
  const [optimistic, apply] = useOptimistic(reactions, (state: ReactionSummary[], emoji: string) => {
    const found = state.find((r) => r.emoji === emoji);
    if (!found) return [...state, { emoji, count: 1, mine: true, names: ["Vous"] }];
    const count = found.mine ? found.count - 1 : found.count + 1;
    return state.map((r) => (r.emoji === emoji ? { ...r, count, mine: !r.mine } : r)).filter((r) => r.count > 0);
  });

  function toggle(emoji: string) {
    setOpen(false);
    start(async () => {
      apply(emoji);
      await (kind === "chat" ? toggleChatReaction : toggleReaction)(messageId, emoji);
    });
  }

  if (!canReact && optimistic.length === 0) return null;
  return (
    <div className={`relative mt-1.5 flex flex-wrap items-center gap-1 ${align === "right" ? "justify-end" : ""}`}>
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
          <span>{r.emoji}</span>
          <span className="text-xs font-semibold">{r.count}</span>
        </button>
      ))}
      {canReact && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="inline-flex h-[26px] w-[34px] items-center justify-center rounded-full border border-line bg-white text-muted hover:bg-paper hover:text-text"
          aria-label="Ajouter une réaction"
          aria-expanded={open}
        >
          <IconSmile width={16} height={16} />
          <span className="-ml-0.5 text-[11px] font-bold">+</span>
        </button>
      )}
      {open && (
        <div className={`absolute top-8 z-20 flex gap-1 rounded-full border border-line bg-white px-2 py-1 shadow-lg ${align === "right" ? "right-0" : "left-0"}`}>
          {REACTIONS.map((e) => (
            <button key={e} type="button" onClick={() => toggle(e)} className="rounded-full p-1 text-lg transition hover:scale-125" aria-label={`Réagir avec ${e}`}>
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
