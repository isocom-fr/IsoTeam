"use client";

import { useSyncExternalStore } from "react";

let names: string[] = [];
let text = "";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** Prénoms affichés en ce moment : présentés au serveur, qui répond dès qu'ils changent (voir LiveRefresh). */
export const typingNow = () => names;

/** Personnes en train d'écrire dans la conversation ouverte, reçues avec la surveillance des changements. */
export function showTyping(list: string[]) {
  names = list;
  const next = list.length ? `${list.join(", ")} ${list.length > 1 ? "sont" : "est"} en train d’écrire…` : "";
  if (next === text) return;
  text = next;
  listeners.forEach((fn) => fn());
}

/** « … est en train d'écrire », au-dessus de la zone de saisie : mis à jour sans recalculer la page. */
export function TypingLine() {
  const shown = useSyncExternalStore(subscribe, () => text, () => "");
  return <p className="h-5 px-1 text-xs italic text-muted" aria-live="polite">{shown}</p>;
}
