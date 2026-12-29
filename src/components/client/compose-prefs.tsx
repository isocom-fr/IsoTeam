"use client";

import dynamic from "next/dynamic";

import { Switch } from "@/components/client/switch";
import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { setComposePrefs } from "@/lib/compose-actions";
import { QUICK_REACTIONS, SKIN_TONES, withSkinTone } from "@/lib/emoji";
import { Emoji } from "@/components/emoji";

import { setPrefs, usePrefs } from "@/components/client/prefs";

// Sélecteur chargé à l'ouverture seulement : il embarque le catalogue des émojis (audit du 23/12/2026).
const EmojiPanel = dynamic(() => import("@/components/client/emoji-panel").then((m) => m.EmojiPanel), { ssr: false, loading: () => <div className="h-[380px] w-[352px] max-w-full" aria-busy="true" /> });

/**
 * Réactions rapides personnalisées : 4 emplacements (clic sur un emplacement puis sur un émoji) et teinte de peau.
 * Enregistré sur le compte, donc identique sur tous les appareils.
 */
export function QuickReactionsEditor({ onDone }: { onDone?: () => void }) {
  const prefs = usePrefs();
  const [list, setList] = useState<string[]>(prefs.quickReactions.length === 4 ? prefs.quickReactions : [...QUICK_REACTIONS]);
  const [tone, setTone] = useState(prefs.skinTone ?? "");
  const [slot, setSlot] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await setComposePrefs({ quickReactions: list, skinTone: tone || null });
      if (r.error) return setError(r.error);
      setPrefs({ quickReactions: list, skinTone: tone || null });
      onDone?.();
    });
  return (
    <div className="space-y-3 text-sm">
      <div>
        <p className="mb-1.5 font-semibold">Réactions rapides</p>
        <div className="flex gap-2">
          {list.map((e, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setSlot(i)}
              aria-pressed={slot === i}
              aria-label={`Emplacement ${i + 1}`}
              className={`flex h-11 w-11 items-center justify-center rounded-lg border-2 ${slot === i ? "border-navy bg-navy-50" : "border-line"}`}
            >
              <Emoji e={withSkinTone(e, tone)} size={26} />
            </button>
          ))}
          <button type="button" className="ml-auto self-center text-xs text-navy hover:underline" onClick={() => setList([...QUICK_REACTIONS])}>
            Par défaut
          </button>
        </div>
        <p className="mt-1 text-xs text-muted">Choisissez un emplacement, puis un émoji ci-dessous.</p>
      </div>
      <div className="overflow-hidden rounded-lg border border-line">
        <EmojiPanel autoFocus={false} onPick={(e) => setList(list.map((x, i) => (i === slot ? e : x)))} />
      </div>
      <div>
        <p className="mb-1.5 font-semibold">Teinte de peau</p>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Teinte de peau">
          {SKIN_TONES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={tone === t.id}
              title={t.label}
              aria-label={t.label}
              onClick={() => setTone(t.id)}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border-2 text-xl ${tone === t.id ? "border-navy bg-navy-50" : "border-line"}`}
            >
              {"👍" + t.mod}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        {onDone && (
          <button type="button" className="btn btn-ghost" onClick={onDone}>
            Annuler
          </button>
        )}
        <button type="button" className="btn btn-primary" disabled={pending} onClick={save}>
          Enregistrer
        </button>
      </div>
    </div>
  );
}

/** Réglages de rédaction (Mon compte) : touche Entrée, actions au clic droit. */
export function ComposePrefsForm() {
  const prefs = usePrefs();
  const [, start] = useTransition();
  const set = (p: { enterSends?: boolean; rightClickActions?: boolean }) => {
    setPrefs(p);
    start(async () => {
      await setComposePrefs(p);
    });
  };
  return (
    <div className="space-y-4 text-sm">
      <fieldset className="space-y-1.5">
        <legend className="mb-1 font-medium">Touche Entrée</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="enter" checked={prefs.enterSends} onChange={() => set({ enterSends: true })} />
          Entrée envoie le message (Maj+Entrée passe à la ligne)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="enter" checked={!prefs.enterSends} onChange={() => set({ enterSends: false })} />
          Entrée passe à la ligne, Ctrl+Entrée envoie
        </label>
      </fieldset>
      <Switch
        checked={prefs.rightClickActions}
        onChange={(v) => set({ rightClickActions: v })}
        label="Masquer la barre de survol des messages"
        description="Les actions passent par le clic droit (toujours disponible) : menu complet avec les réactions rapides en tête. Sur téléphone, l’appui long reste inchangé."
      />
    </div>
  );
}
