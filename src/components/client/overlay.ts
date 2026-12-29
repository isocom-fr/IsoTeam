"use client";

import { useEffect, useRef } from "react";

/**
 * Fenêtre ouverte par-dessus la page (audit du 28/12/2026) : Échap la ferme, et sur un écran tactile le bouton Retour du
 * téléphone la ferme au lieu de quitter la page (la saisie était perdue). Une entrée d'historique à la même adresse est
 * ajoutée à l'ouverture et retirée à la fermeture.
 */
export function useOverlay(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      close.current();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.activeElement as HTMLElement | null;
    let byBack = false;
    let pushed = false;
    const at = location.href;
    const onPop = () => {
      byBack = true;
      close.current();
    };
    if (matchMedia("(pointer: coarse)").matches) {
      history.pushState({ isoOverlay: true }, "");
      pushed = true;
      window.addEventListener("popstate", onPop);
    }
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
      // Fermée autrement que par Retour, et toujours sur la même page : on retire l'entrée ajoutée.
      if (pushed && !byBack && location.href === at && (history.state as { isoOverlay?: boolean } | null)?.isoOverlay) history.back();
      // Le curseur revient où il était (clavier, lecteur d'écran).
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);
}
