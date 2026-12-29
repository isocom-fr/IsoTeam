"use client";

import { safely } from "@/components/client/toast";
import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { setOpenFollowPrefs } from "@/lib/list-actions";
import { Switch } from "@/components/client/switch";

type P = { openAt: string; followStarted: boolean; followReplied: boolean; followMentioned: boolean };

/** Réglages de Mon compte (lot D4) : où arriver en ouvrant une conversation, fils suivis automatiquement. */
export function OpenFollowPrefs({ initial }: { initial: P }) {
  const [p, setP] = useState(initial);
  const [, start] = useTransition();
  const save = (patch: Partial<P>) => {
    setP((x) => ({ ...x, ...patch }));
    start(async () => void (await safely(() => setOpenFollowPrefs(patch as Parameters<typeof setOpenFollowPrefs>[0]))));
  };
  return (
    <div className="space-y-4 text-sm">
      <fieldset>
        <legend className="mb-1 font-medium">À l’ouverture d’une conversation, m’amener au :</legend>
        {(
          [
            ["lastRead", "Dernier message lu"],
            ["latest", "Message le plus récent"],
          ] as const
        ).map(([v, l]) => (
          <label key={v} className="flex items-center gap-2 py-0.5">
            <input type="radio" name="openAt" checked={p.openAt === v} onChange={() => save({ openAt: v })} /> {l}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="mb-1 font-medium">Suivre automatiquement les fils de canal :</legend>
        {(
          [
            ["followStarted", "Que j’ai démarrés"],
            ["followReplied", "Auxquels je réponds"],
            ["followMentioned", "Où je suis mentionné"],
          ] as const
        ).map(([k, l]) => (
          <Switch key={k} checked={p[k]} onChange={(v) => save({ [k]: v })} label={l} />
        ))}
        <p className="mt-1 text-xs text-muted">Un fil suivi vous notifie de ses nouvelles réponses. « Ne plus suivre la conversation » reste possible fil par fil.</p>
      </fieldset>
    </div>
  );
}
