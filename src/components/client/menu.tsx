"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
      // Défilement d'une autre zone (les messages se recalent pendant un clic droit dans la liste) : ce menu ne bouge pas, il reste ouvert.
      if (ref.current && !(e.target as Node).contains(ref.current)) return;
      if (Date.now() - openedAt < SCROLL_GRACE_MS && earlyRef.current) earlyRef.current();
      else closeRef.current();
    };
    // Fonction gardée localement (audit du 23/12/2026) : closeRef change à chaque rendu, l'écouteur n'était jamais retiré.
    const onResize = () => closeRef.current();
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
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
  /** Action de l'élément ; facultative pour un élément qui ouvre un sous-menu. */
  onSelect?: () => void;
  /** Sous-menu (flèche à droite) : survol, flèche droite ou Entrée pour l'ouvrir, flèche gauche pour revenir. */
  children?: MenuItem[];
  /** Texte grisé à droite (heure calculée d'un rappel…). */
  hint?: string;
  /** Coche devant l'élément (choix en cours). */
  checked?: boolean;
  danger?: boolean;
  hidden?: boolean;
  icon?: LucideIcon;
  sep?: boolean;
  /** Raccourci clavier actif quand le menu est ouvert, comme dans Teams. */
  kbd?: string;
};

/** Déplacement au clavier entre les éléments [role=menuitem] d'un menu. */
function onMenuKeys(e: React.KeyboardEvent<HTMLElement>, close: () => void) {
  // Seulement les éléments de ce niveau (les sous-menus gèrent leurs propres touches).
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[role^=menuitem]")].filter((el) => el.closest("[data-menu-level]") === e.currentTarget);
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
export function MoreMenu({
  items,
  align = "right",
  label = "Autres options",
  header,
  className = "rounded p-1 text-muted hover:bg-black/5 hover:text-text",
  icon,
}: {
  items: MenuItem[];
  align?: "left" | "right";
  label?: string;
  /** En-tête du menu (rangée de réactions rapides d'un message), reçoit close(). */
  header?: (close: () => void) => React.ReactNode;
  className?: string;
  icon?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const { style, place } = usePlacement(open, btn, list, 300, align);
  const close = (focusBack = false) => {
    setOpen(false);
    if (focusBack) btn.current?.focus();
  };
  useDismiss(open, () => close(), ref, place);
  const hideMenu = useCallback(() => setOpen(false), []);
  const shown = items.filter((i) => !i.hidden);
  const shownRef = useRef(shown);
  useEffect(() => {
    shownRef.current = shown;
  });
  // Premier élément sélectionné au clavier, sans faire défiler la page, une fois le menu placé (invisible avant : le
  // navigateur refusait de le sélectionner à la première ouverture).
  const placed = open && style.visibility !== "hidden";
  useEffect(() => {
    if (placed) list.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus({ preventScroll: true });
  }, [placed]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") btn.current?.focus({ preventScroll: true });
      if ((e.target as HTMLElement).closest?.("input, textarea, [contenteditable=true]")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key === "Delete" ? "Suppr" : e.key.toUpperCase();
      const hit = shownRef.current.find((i) => i.kbd === key && i.onSelect);
      if (!hit) return;
      e.preventDefault();
      setOpen(false);
      hit.onSelect?.();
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
        // Clic sans pointeur (lecteur d'écran, commande vocale).
        onClick={(e) => {
          if (e.detail === 0) setOpen((o) => !o);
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
        className={className}
      >
        {icon ?? <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>}
      </button>
      {open && (
        <div ref={list} role="menu" aria-label={label} data-menu-level style={style} onKeyDown={(e) => onMenuKeys(e, () => close())} className="z-50 overflow-y-auto rounded-lg border border-line bg-white py-1 text-sm text-text shadow-xl">
          {header?.(hideMenu)}
          <ul role="none">
            <MenuItems items={shown} onPicked={(i) => { setOpen(false); i.onSelect?.(); }} />
          </ul>
        </div>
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

/** Écran étroit (téléphone) : sous-menus dépliés sur place, menu du clic droit en feuille du bas. */
function narrow() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
}

/** Une ligne de menu : bouton d'action, ou bouton qui ouvre un sous-menu. */
function MenuRow({ item, onPicked }: { item: MenuItem; onPicked: (i: MenuItem) => void }) {
  const [sub, setSub] = useState(false);
  const li = useRef<HTMLLIElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [pos, setPos] = useState<React.CSSProperties>({ position: "fixed", visibility: "hidden", top: 0, left: 0 });
  const [inline, setInline] = useState(false);
  const has = !!item.children?.some((c) => !c.hidden);
  useLayoutEffect(() => {
    if (!sub || !li.current || !panel.current) return;
    if (narrow()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInline(true);
      return;
    }
    const r = li.current.getBoundingClientRect();
    const w = panel.current.offsetWidth;
    const h = panel.current.scrollHeight;
    const left = r.right + w - 4 > window.innerWidth - 8 ? Math.max(8, r.left - w + 4) : r.right - 4;
    const top = Math.max(8, Math.min(r.top - 4, window.innerHeight - h - 8));
    setPos({ position: "fixed", left, top, maxHeight: window.innerHeight - 16 });
  }, [sub]);
  const openSub = (focus: boolean) => {
    window.clearTimeout(timer.current);
    setSub(true);
    if (focus) requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true }));
  };
  const rowCls = `flex w-full items-center gap-3 px-3 py-2 text-left outline-none focus-visible:bg-paper ${item.danger ? "text-red-700 hover:bg-red-50" : "hover:bg-paper"} ${sub ? "bg-paper" : ""}`;
  const icon = item.checked ? <span className="w-4 text-center text-navy" aria-hidden>✓</span> : item.icon ? <item.icon size={16} strokeWidth={2} className={item.danger ? "" : "text-muted"} aria-hidden /> : <span className="w-4" />;
  return (
    <li
      ref={li}
      role="none"
      className={item.sep ? "mt-1 border-t border-line pt-1" : ""}
      onMouseEnter={has && !narrow() ? () => openSub(false) : undefined}
      onMouseLeave={has && !narrow() ? () => { timer.current = window.setTimeout(() => setSub(false), 180); } : undefined}
    >
      <button
        type="button"
        role={item.checked !== undefined ? "menuitemradio" : "menuitem"}
        aria-haspopup={has ? "menu" : undefined}
        aria-expanded={has ? sub : undefined}
        aria-checked={item.checked}
        onClick={() => (has ? (sub ? setSub(false) : openSub(true)) : onPicked(item))}
        onKeyDown={(e) => {
          if (has && (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            e.stopPropagation();
            openSub(true);
          }
        }}
        className={rowCls}
      >
        {icon}
        <span className="flex-1">{item.label}</span>
        {item.hint && <span className="text-xs text-muted">{item.hint}</span>}
        {item.kbd && <kbd className="font-sans text-xs text-muted">{item.kbd}</kbd>}
        {has && <span className={`text-muted transition ${inline && sub ? "rotate-90" : ""}`} aria-hidden>›</span>}
      </button>
      {has && sub && (
        <div
          ref={panel}
          role="menu"
          aria-label={item.label}
          data-submenu
          data-menu-level
          style={inline ? undefined : pos}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "ArrowLeft" || e.key === "Escape") {
              e.preventDefault();
              setSub(false);
              li.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
              return;
            }
            onMenuKeys(e, () => setSub(false));
          }}
          className={inline ? "border-l-2 border-line bg-paper/60 py-1 pl-3" : "z-[60] w-64 overflow-y-auto rounded-lg border border-line bg-white py-1 text-text shadow-xl"}
        >
          <ul role="none">
            <MenuItems items={item.children!.filter((c) => !c.hidden)} onPicked={onPicked} />
          </ul>
        </div>
      )}
    </li>
  );
}

/** Liste d'actions d'un menu (partagée par « … », le clic droit et les sous-menus). */
function MenuItems({ items, onPicked }: { items: MenuItem[]; onPicked: (i: MenuItem) => void }) {
  return (
    <>
      {items.map((i, n) => (
        <MenuRow key={`${n}-${i.label}`} item={i} onPicked={onPicked} />
      ))}
    </>
  );
}

/**
 * Menu ouvert au clic droit, à la position du pointeur (dans l'écran), avec un en-tête facultatif
 * (rangée de réactions rapides). Mêmes règles que « … » : Échap, clic extérieur, défilement, clavier, raccourcis.
 */
export function ContextMenu({ at, items, header, onClose, label = "Actions" }: { at: { x: number; y: number }; items: MenuItem[]; header?: React.ReactNode; onClose: () => void; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [sheet] = useState(narrow);
  const [style, setStyle] = useState<React.CSSProperties>({ position: "fixed", left: at.x, top: at.y, visibility: "hidden" });
  useDismiss(true, onClose, ref);
  const shown = items.filter((i) => !i.hidden);
  const shownRef = useRef(shown);
  useEffect(() => {
    shownRef.current = shown;
  });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (sheet) {
      // Téléphone : feuille du bas, pleine largeur.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStyle({ position: "fixed", left: 0, right: 0, bottom: 0, maxHeight: "75vh" });
      return;
    }
    const w = el.offsetWidth;
    const h = el.scrollHeight;
    const left = Math.max(8, Math.min(at.x, window.innerWidth - w - 8));
    const top = at.y + h + 8 > window.innerHeight ? Math.max(8, at.y - h) : at.y;
    // Mesure puis placement avant l'affichage.
    setStyle({ position: "fixed", left, top, maxHeight: window.innerHeight - 16 });
    el.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
  }, [at.x, at.y, sheet]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea, [contenteditable=true]")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key === "Delete" ? "Suppr" : e.key.toUpperCase();
      const hit = shownRef.current.find((i) => i.kbd === key && i.onSelect);
      if (!hit) return;
      e.preventDefault();
      onClose();
      hit.onSelect?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      {sheet && <div className="fixed inset-0 z-50 bg-black/30" aria-hidden onClick={(e) => e.preventDefault()} onPointerDown={(e) => { e.preventDefault(); onClose(); }} />}
      <div
        ref={ref}
        role="menu"
        aria-label={label}
        data-menu-level
        style={style}
        onKeyDown={(e) => onMenuKeys(e, onClose)}
        onContextMenu={(e) => e.preventDefault()}
        // Menu ouvert dans un résumé repliable : un clic ne doit pas replier le groupe.
        onClick={(e) => e.preventDefault()}
        className={`z-50 overflow-y-auto border border-line bg-white py-1 text-sm text-text shadow-xl ${sheet ? "rounded-t-2xl pb-[max(0.5rem,env(safe-area-inset-bottom))] text-[15px]" : "w-72 rounded-lg"}`}
      >
        {sheet && <div className="mx-auto mb-1 mt-1 h-1 w-10 rounded-full bg-line" aria-hidden />}
        {header}
        <ul role="none">
          <MenuItems items={shown} onPicked={(i) => { onClose(); i.onSelect?.(); }} />
        </ul>
      </div>
    </>
  );
}

/**
 * Appui long au doigt (500 ms sans bouger) : ouvre le menu comme un clic droit. Le clic qui suit est ignoré.
 * Android déclenche aussi « contextmenu » à l'appui long : la zone ignore le second déclenchement.
 */
export function useLongPress(onLong: (at: { x: number; y: number }) => void) {
  const t = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    window.clearTimeout(t.current);
    start.current = null;
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType !== "touch") return;
      // Appui long sur « … » ou dans un menu déjà ouvert : pas de second menu par-dessus.
      if ((e.target as HTMLElement).closest("[aria-haspopup=menu], [role=menu]")) return;
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      t.current = window.setTimeout(() => {
        if (!start.current) return;
        fired.current = true;
        navigator.vibrate?.(10);
        onLong(start.current);
      }, 500);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onClickCapture: (e: React.MouseEvent) => {
      if (fired.current) {
        fired.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}

/**
 * Zone qui ouvre un menu au clic droit (ordinateur) et à l'appui long (téléphone), avec les mêmes actions que son « … ».
 * nativeOn : éléments qui gardent le menu du navigateur (liens d'un message, images…). Une sélection de texte aussi.
 */
export function ContextArea({
  items,
  header,
  label,
  nativeOn = "input, textarea, [contenteditable=true]",
  className = "contents",
  as: Tag = "div",
  children,
}: {
  items: MenuItem[] | (() => MenuItem[]);
  header?: (close: () => void) => React.ReactNode;
  label?: string;
  nativeOn?: string;
  className?: string;
  /** span dans un élément qui n'accepte pas de div (résumé d'un groupe repliable). */
  as?: "div" | "span";
  children: React.ReactNode;
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const openedAt = useRef(0);
  const open = (p: { x: number; y: number }) => {
    if (Date.now() - openedAt.current < 800) return;
    openedAt.current = Date.now();
    setAt(p);
  };
  const lp = useLongPress(open);
  const close = () => setAt(null);
  return (
    <Tag
      className={className}
      {...lp}
      onContextMenu={(e) => {
        const target = e.target as HTMLElement;
        // Menu imbriqué (message dans une zone qui a déjà son menu) : le plus proche gagne.
        if (e.defaultPrevented) return;
        if (target.closest("[aria-haspopup=menu], [role=menu]")) return e.preventDefault();
        if (target.closest(nativeOn) || window.getSelection()?.toString()) return;
        e.preventDefault();
        open({ x: e.clientX, y: e.clientY });
      }}
    >
      {children}
      {at && <ContextMenu at={at} items={typeof items === "function" ? items() : items} header={header?.(close)} onClose={close} label={label} />}
    </Tag>
  );
}
