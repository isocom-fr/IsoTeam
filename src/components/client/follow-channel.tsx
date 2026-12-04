"use client";

import { useOptimistic, useTransition } from "react";
import { setChannelFollow } from "@/lib/actions";

/** Cloche « Suivre ce canal » : chaque nouvelle publication arrive dans Notifications. */
export function FollowChannelButton({ channelId, following }: { channelId: string; following: boolean }) {
  const [pending, start] = useTransition();
  const [on, setOn] = useOptimistic(following);
  const label = on ? "Ne plus suivre ce canal" : "Suivre ce canal (notification à chaque nouvelle publication)";
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setOn(!on);
          await setChannelFollow(channelId, !on);
        })
      }
      className={`flex items-center gap-1.5 rounded px-2 py-1.5 text-sm transition hover:bg-black/5 ${on ? "font-semibold text-navy" : "text-muted hover:text-navy"}`}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Z" />
        <path d="M10 19a2 2 0 0 0 4 0" fill="none" />
      </svg>
      <span className="hidden sm:inline">{on ? "Suivi" : "Suivre"}</span>
    </button>
  );
}
