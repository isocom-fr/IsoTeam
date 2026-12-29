"use client";

import { useRef } from "react";

/** Identifiant d'envoi : repris tel quel si on renvoie le même texte après un échec (la réponse a pu se perdre). */
export function useSendKey() {
  const last = useRef<{ text: string; key: string } | null>(null);
  return {
    keyFor: (text: string) => (last.current?.text === text ? last.current.key : (last.current = { text, key: crypto.randomUUID() }).key),
    done: () => (last.current = null),
  };
}
