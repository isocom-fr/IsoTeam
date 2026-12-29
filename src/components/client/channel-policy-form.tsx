"use client";

import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { setChannelPolicy } from "@/lib/channel-actions";

/** Paramètres du canal (propriétaires) : qui peut publier, qui peut répondre. */
export function ChannelPolicyForm({ channelId, postPolicy, replyPolicy }: { channelId: string; postPolicy: string; replyPolicy: string }) {
  const [v, setV] = useState({ postPolicy, replyPolicy });
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (next: typeof v) => {
    setV(next);
    setMsg(null);
    start(async () => {
      const r = await setChannelPolicy(channelId, next.postPolicy, next.replyPolicy);
      setMsg(r.error ?? "Enregistré.");
    });
  };
  const row = (field: keyof typeof v, label: string) => (
    <fieldset className="space-y-1">
      <legend className="label">{label}</legend>
      {(
        [
          ["all", "Tout le monde"],
          ["owners", "Propriétaires de l’équipe seulement"],
        ] as const
      ).map(([val, text]) => (
        <label key={val} className="flex items-center gap-2 text-sm">
          <input type="radio" name={field} checked={v[field] === val} disabled={pending} onChange={() => save({ ...v, [field]: val })} />
          {text}
        </label>
      ))}
    </fieldset>
  );
  return (
    <div className="card space-y-4 p-5">
      <div>
        <h2 className="font-display text-lg font-bold text-ink">Modération</h2>
        <p className="text-sm text-muted">Réservé aux propriétaires de l’équipe. La règle est vérifiée par le serveur, pas seulement masquée dans l’interface.</p>
      </div>
      {row("postPolicy", "Qui peut publier")}
      {row("replyPolicy", "Qui peut répondre")}
      {msg && <p className="text-xs text-muted" role="status">{msg}</p>}
    </div>
  );
}
