"use client";

import { useCallback, useTransition as useReactTransition } from "react";
import { showToast } from "@/components/client/toast";
import { errorText, isNextInternal } from "@/lib/user-error";

/**
 * useTransition de React, avec les erreurs rattrapées (audit du 28/12/2026) : une action lancée dans une transition et qui
 * échoue (coupure réseau, refus du serveur) remplaçait toute la page par « Un problème est survenu ». Ici, un message bref
 * s'affiche et la page reste en place. À utiliser partout à la place de useTransition (contrôlé par tests/transitions.test.ts).
 */
export function useTransition(): [boolean, (fn: () => unknown) => void] {
  const [pending, start] = useReactTransition();
  const run = useCallback(
    (fn: () => unknown) =>
      start(async () => {
        try {
          await fn();
        } catch (e) {
          if (isNextInternal(e)) throw e;
          showToast(errorText(e, "L’action n’a pas abouti. Vérifiez la connexion et réessayez."));
        }
      }),
    [start],
  );
  return [pending, run];
}

/** Action de useActionState : une coupure réseau devient un message dans le formulaire, qui garde la saisie. */
export function guarded<S, P>(action: (state: S, payload: P) => Promise<S>, onError: (message: string) => S) {
  return async (state: S, payload: P): Promise<S> => {
    try {
      return await action(state, payload);
    } catch (e) {
      if (isNextInternal(e)) throw e;
      return onError(errorText(e, "Rien n’a été enregistré. Vérifiez la connexion et réessayez."));
    }
  };
}
