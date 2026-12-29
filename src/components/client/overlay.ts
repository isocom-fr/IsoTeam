"use client";

import { useEffect, useRef } from "react";

/**
 * Fenêtre ouverte par-dessus la page (audit du 28/12/2026) : Échap la ferme, et sur un écran tactile le bouton Retour du
 * téléphone la ferme au lieu de quitter la page (la saisie était perdue). Une entrée d'historique à la même adresse est
 * ajoutée à l'ouverture et retirée à la fermeture.
 */
type Entry = { byBack: boolean; close: () => void };
/** Fenêtres ouvertes, la dernière au-dessus : Échap et Retour ne ferment qu'elle. */
const stack: Entry[] = [];
/** Retours en arrière demandés par nous (fermeture au bouton) : ils ne doivent fermer aucune fenêtre. */
let ownBacks = 0;
let listening = false;

function onPop() {
  if (ownBacks > 0) {
    ownBacks--;
    return;
  }
  const top = stack.at(-1);
  if (!top) return;
  top.byBack = true;
  top.close();
}

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [contenteditable=true], [tabindex]:not([tabindex='-1'])";

/** Tab reste dans la fenêtre du dessus au lieu de passer sur la page cachée derrière. */
function keepFocusInside(e: KeyboardEvent) {
  const box = [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].at(-1);
  if (!box) return;
  const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
  if (!items.length) return;
  const active = document.activeElement;
  const inside = box.contains(active);
  const edge = e.shiftKey ? items[0] : items.at(-1);
  if (inside && active !== edge && active !== box) return;
  if (inside && active === box && !e.shiftKey) return;
  e.preventDefault();
  (e.shiftKey ? items.at(-1) : items[0])?.focus();
}

export function useOverlay(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const me: Entry = { byBack: false, close: () => close.current() };
    stack.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (stack.at(-1) !== me) return;
      if (e.key === "Tab" && !e.defaultPrevented) return keepFocusInside(e);
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      close.current();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.activeElement as HTMLElement | null;
    let pushed = false;
    const at = location.href;
    if (matchMedia("(pointer: coarse)").matches) {
      if (!listening) {
        listening = true;
        window.addEventListener("popstate", onPop);
      }
      history.pushState({ isoOverlay: true }, "");
      pushed = true;
    }
    return () => {
      document.removeEventListener("keydown", onKey);
      stack.splice(stack.indexOf(me), 1);
      // Fermée autrement que par Retour, et toujours sur la même page : on retire l'entrée ajoutée.
      if (pushed && !me.byBack && location.href === at && (history.state as { isoOverlay?: boolean } | null)?.isoOverlay) {
        ownBacks++;
        history.back();
      }
      // Le curseur revient où il était (clavier, lecteur d'écran).
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);
}
