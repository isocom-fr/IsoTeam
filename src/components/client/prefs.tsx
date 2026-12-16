"use client";

import { useEffect, useSyncExternalStore } from "react";
import { QUICK_REACTIONS, withSkinTone } from "@/lib/emoji";

/** Préférences de rédaction de la personne connectée, lues partout dans l'interface (voir PrefsSync dans la mise en page). */
export type ComposePrefs = { enterSends: boolean; quickReactions: string[]; skinTone: string | null; rightClickActions: boolean };

const DEFAULTS: ComposePrefs = { enterSends: true, quickReactions: [...QUICK_REACTIONS], skinTone: null, rightClickActions: false };
let current = DEFAULTS;
const subs = new Set<() => void>();
const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => subs.delete(fn);
};

/** Met à jour les préférences (après un enregistrement, sans attendre le rafraîchissement). */
export function setPrefs(p: Partial<ComposePrefs>) {
  current = { ...current, ...p };
  subs.forEach((f) => f());
}

export function usePrefs() {
  return useSyncExternalStore(subscribe, () => current, () => DEFAULTS);
}

/** Les 4 réactions rapides, teinte de peau appliquée. */
export function useQuickReactions() {
  const p = usePrefs();
  const list = p.quickReactions.length === 4 ? p.quickReactions : [...QUICK_REACTIONS];
  return list.map((e) => withSkinTone(e, p.skinTone));
}

/** Recopie les préférences enregistrées sur le compte dans le magasin du navigateur. */
export function PrefsSync({ prefs }: { prefs: ComposePrefs }) {
  const key = JSON.stringify(prefs);
  useEffect(() => {
    setPrefs(JSON.parse(key) as ComposePrefs);
  }, [key]);
  return null;
}
