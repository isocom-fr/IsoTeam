"use client";

import { safely } from "@/components/client/toast";
import { useOptimistic } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { Bell, BellOff, BellRing, Check } from "lucide-react";
import { setChannelNotifLevel } from "@/lib/channel-actions";
import { CHANNEL_NOTIF_LEVELS } from "@/lib/channel-notif";
import { Popover } from "@/components/client/menu";

/**
 * Notifications du canal à 3 niveaux (et désactivé), comme dans Teams :
 * toutes les publications et réponses, publications seulement, mentions seulement (défaut), désactivé.
 */
export function ChannelNotifMenu({ channelId, level }: { channelId: string; level: string }) {
  const [pending, start] = useTransition();
  const [current, setCurrent] = useOptimistic(level);
  const Icon = current === "off" ? BellOff : current === "all" || current === "posts" ? BellRing : Bell;
  const label = `Notifications du canal : ${CHANNEL_NOTIF_LEVELS.find((l) => l.id === current)?.label ?? "Mentions seulement"}`;
  return (
    <Popover
      label={label}
      width={290}
      button={
        <span title={label} className={`flex items-center gap-1.5 rounded px-2 py-1.5 text-sm transition hover:bg-black/5 ${current === "all" || current === "posts" ? "font-semibold text-navy" : "text-muted hover:text-navy"}`}>
          <Icon size={18} strokeWidth={1.8} aria-hidden />
          <span className="hidden sm:inline">{CHANNEL_NOTIF_LEVELS.find((l) => l.id === current)?.short ?? "Mentions"}</span>
        </span>
      }
    >
      <p className="px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-muted">Notifications du canal</p>
      <ul role="radiogroup" aria-label="Notifications du canal" className="-mx-1 text-sm">
        {CHANNEL_NOTIF_LEVELS.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              role="radio"
              aria-checked={current === l.id}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setCurrent(l.id);
                  await safely(() => setChannelNotifLevel(channelId, l.id));
                })
              }
              className="flex w-full items-center gap-2 rounded px-2 py-2 text-left hover:bg-paper"
            >
              <span className="w-4">{current === l.id && <Check size={16} aria-hidden />}</span>
              <span className="flex-1">{l.label}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="px-1 pt-2 text-xs text-muted">
        {current === "off" ? "Seules les mentions personnelles vous notifient (pas @canal ni @équipe)." : current === "mentions" ? "Les mentions et les réponses à vos conversations vous notifient." : "Les nouveautés arrivent dans Notifications."}
      </p>
    </Popover>
  );
}
