"use client";

import { useState, useTransition } from "react";
import { setComposePrefs } from "@/lib/compose-actions";
import { QUICK_REACTIONS, SKIN_TONES, withSkinTone } from "@/lib/emoji";
import { Emoji } from "@/components/emoji";
import { EmojiPanel } from "@/components/client/emoji-panel";
import { setPrefs, usePrefs } from "@/components/client/prefs";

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
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5" checked={prefs.rightClickActions} onChange={(e) => set({ rightClickActions: e.target.checked })} />
        <span>
          Afficher les actions du message au clic droit plutôt qu’au survol
          <span className="block text-xs text-muted">La barre de survol disparaît ; le clic droit ouvre le menu complet avec les réactions rapides en tête. Sur téléphone, l’appui long reste inchangé.</span>
        </span>
      </label>
    </div>
  );
}
