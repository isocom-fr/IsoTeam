"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { anchorStyle } from "@/lib/anchor";

/**
 * Menus et fenêtres flottantes partagés (un seul comportement partout, comme dans Teams) :
 * placés contre leur bouton d'après leur taille réelle, fermés par Échap, clic extérieur ou défilement,
 * navigables au clavier (flèches, Début, Fin, Tab ferme).
 */

/** Défilement juste après l'ouverture (le navigateur amène le bouton à l'écran) : on replace au lieu de fermer. */
const SCROLL_GRACE_MS = 400;

/** Ferme au clic extérieur, sur Échap et au défilement de la page. */
export function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>, onScrollEarly?: () => void) {
  const closeRef = useRef(close);
  const earlyRef = useRef(onScrollEarly);
  useEffect(() => {
    closeRef.current = close;
    earlyRef.current = onScrollEarly;
  });
  useEffect(() => {
    if (!open) return;
    const openedAt = Date.now();
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    const onScroll = (e: Event) => {
      if (ref.current?.contains(e.target as Node)) return;
      if (Date.now() - openedAt < SCROLL_GRACE_MS && earlyRef.current) earlyRef.current();
      else closeRef.current();
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", closeRef.current);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", closeRef.current);
    };
  }, [open, ref]);
}

/**
 * Position fixe d'une fenêtre contre son bouton, calculée après rendu avec la hauteur réelle de la fenêtre
 * (en dessous si elle tient, sinon au-dessus, jamais hors de l'écran). place() la recalcule.
 */
export function usePlacement(open: boolean, anchor: React.RefObject<HTMLElement | null>, panel: React.RefObject<HTMLElement | null>, width: number, align: "left" | "right" = "left") {
  const [style, setStyle] = useState<React.CSSProperties>({ position: "fixed", visibility: "hidden", top: 0, left: 0 });
  const place = () => {
    const h = panel.current?.scrollHeight ?? 0;
    if (anchor.current) setStyle(anchorStyle(anchor.current, width, h, align));
  };
  useLayoutEffect(() => {
    // Mesure du rendu puis placement avant l'affichage : cas prévu pour useLayoutEffect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, width, align]);
  return { style, place };
}

export type MenuItem = {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  hidden?: boolean;
  icon?: LucideIcon;
  sep?: boolean;
  /** Raccourci clavier actif quand le menu est ouvert, comme dans Teams. */
  kbd?: string;
};

/** Déplacement au clavier entre les éléments [role=menuitem] d'un menu. */
function onMenuKeys(e: React.KeyboardEvent<HTMLElement>, close: () => void) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
  const i = items.indexOf(document.activeElement as HTMLElement);
  const go = (j: number) => {
    e.preventDefault();
    items[(j + items.length) % items.length]?.focus();
  };
  if (e.key === "ArrowDown") go(i + 1);
  else if (e.key === "ArrowUp") go(i < 0 ? items.length - 1 : i - 1);
  else if (e.key === "Home") go(0);
  else if (e.key === "End") go(items.length - 1);
  else if (e.key === "Tab") close();
}

/** Menu « … » : liste d'actions avec icône et raccourci. */
export function MoreMenu({ items, align = "right", label = "Autres options" }: { items: MenuItem[]; align?: "left" | "right"; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const { style, place } = usePlacement(open, btn, list, 288, align);
  const close = (focusBack = false) => {
    setOpen(false);
    if (focusBack) btn.current?.focus();
  };
  useDismiss(open, () => close(), ref, place);
  const shown = items.filter((i) => !i.hidden);
  const shownRef = useRef(shown);
  useEffect(() => {
    shownRef.current = shown;
  });
  useEffect(() => {
    if (!open) return;
    // Premier élément sélectionné au clavier, sans faire défiler la page.
    list.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") btn.current?.focus({ preventScroll: true });
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key === "Delete" ? "Suppr" : e.key.toUpperCase();
      const hit = shownRef.current.find((i) => i.kbd === key);
      if (!hit) return;
      e.preventDefault();
      setOpen(false);
      hit.onSelect();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  if (shown.length === 0) return null;
  return (
    <div ref={ref} className="relative">
      <button
        ref={btn}
        type="button"
        // Ouverture au pointeur enfoncé : un seul clic suffit même si la barre de survol se redessine entre-temps.
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label}
        title={label}
        className="rounded p-1 text-muted hover:bg-black/5 hover:text-text"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
      {open && (
        <ul ref={list} role="menu" aria-label={label} style={style} onKeyDown={(e) => onMenuKeys(e, () => close())} className="z-50 overflow-y-auto rounded-lg border border-line bg-white py-1 text-sm shadow-xl">
          {shown.map((i, n) => (
            <li key={`${n}-${i.label}`} role="none" className={i.sep ? "mt-1 border-t border-line pt-1" : ""}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  i.onSelect();
                }}
                className={`flex w-full items-center gap-3 px-3 py-2 text-left outline-none focus-visible:bg-paper ${i.danger ? "text-red-700 hover:bg-red-50" : "hover:bg-paper"}`}
              >
                {i.icon ? <i.icon size={16} strokeWidth={2} className={i.danger ? "" : "text-muted"} aria-hidden /> : <span className="w-4" />}
                <span className="flex-1">{i.label}</span>
                {i.kbd && <kbd className="font-sans text-xs text-muted">{i.kbd}</kbd>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Fenêtre flottante générale (menu de l'avatar…) : bouton fourni, contenu libre, mêmes règles de fermeture.
 * Le contenu est fermé quand on suit un lien ou qu'on valide un formulaire qui navigue.
 */
export function Popover({ button, label, width = 288, align = "right", children }: { button: React.ReactNode; label: string; width?: number; align?: "left" | "right"; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const { style, place } = usePlacement(open, btn, panel, width, align);
  useDismiss(open, () => setOpen(false), ref, place);
  return (
    <div ref={ref} className="relative">
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={label}
        className="flex items-center rounded-full outline-none ring-white/60 focus-visible:ring-2"
      >
        {button}
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={label}
          style={style}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a[href]")) setOpen(false);
          }}
          className="z-50 overflow-y-auto rounded-lg border border-line bg-white p-3 text-text shadow-xl"
        >
          {children}
        </div>
      )}
    </div>
  );
}
