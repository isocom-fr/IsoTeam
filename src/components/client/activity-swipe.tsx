"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { Check, Eye, X } from "lucide-react";
import { safely, showToast } from "@/components/client/toast";
import { dismissActivity, restoreActivity, setActivityRead } from "@/lib/actions";

/**
 * Balayage des notifications d'Activité au doigt (lot L2), comme Teams mobile : vers la gauche et vers la droite,
 * chacun choisit l'action (« Options de balayage » dans le « … » d'Activité). Le choix est gardé sur cet appareil,
 * comme dans Teams. Par défaut : gauche = lu / non lu, droite = supprimer.
 */
export type SwipeAction = "lu" | "supprimer" | "aucune";
type SwipePrefs = { left: SwipeAction; right: SwipeAction };

const KEY = "isoteams:balayage";
const EVENT = "isoteams:balayage";
const DEFAULT: SwipePrefs = { left: "lu", right: "supprimer" };
const ACTIONS: { id: SwipeAction; label: string }[] = [
  { id: "lu", label: "Marquer comme lu / non lu" },
  { id: "supprimer", label: "Supprimer" },
  { id: "aucune", label: "Aucune action" },
];
const isAction = (v: unknown): v is SwipeAction => v === "lu" || v === "supprimer" || v === "aucune";

let cache: { raw: string | null; prefs: SwipePrefs } | null = null;
function readPrefs(): SwipePrefs {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    /* stockage indisponible : valeurs par défaut */
  }
  // Même objet tant que le texte enregistré ne change pas (exigé par useSyncExternalStore).
  if (cache && cache.raw === raw) return cache.prefs;
  let prefs = DEFAULT;
  try {
    const v = raw ? (JSON.parse(raw) as { left?: unknown; right?: unknown }) : null;
    if (v) prefs = { left: isAction(v.left) ? v.left : DEFAULT.left, right: isAction(v.right) ? v.right : DEFAULT.right };
  } catch {
    /* valeur illisible : valeurs par défaut */
  }
  cache = { raw, prefs };
  return prefs;
}
function writePrefs(p: SwipePrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* stockage indisponible */
  }
  window.dispatchEvent(new Event(EVENT));
}
const subscribe = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
};
const useSwipePrefs = () => useSyncExternalStore(subscribe, readPrefs, () => DEFAULT);

/** Retire des notifications de la liste, avec « Annuler » pendant quelques secondes. */
export async function dismissWithUndo(keys: string[]) {
  if (await safely(() => dismissActivity(keys))) showToast("Notification supprimée.", { label: "Annuler", run: () => void safely(() => restoreActivity(keys)) });
}

/** Distance (px) à partir de laquelle le geste déclenche l'action au relâchement. */
const TRIGGER = 80;

/** Habillage d'une ligne d'Activité : la ligne suit le doigt et découvre l'action, déclenchée au-delà de 80 px. */
export function SwipeRow({ activityKey, read, children }: { activityKey: string; read: boolean; children: React.ReactNode }) {
  const prefs = useSwipePrefs();
  const [dx, setDx] = useState(0);
  const [tracking, setTracking] = useState(false);
  const [, start] = useTransition();
  const from = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);
  const moved = useRef(false);

  // Balayer vers la gauche (dx < 0) découvre l'action de droite de l'écran, réglée par « Balayer vers la gauche ».
  const actionFor = (d: number): SwipeAction => (d < 0 ? prefs.left : d > 0 ? prefs.right : "aucune");
  const run = (a: SwipeAction) => {
    if (a === "lu") start(async () => void (await safely(() => setActivityRead([activityKey], !read))));
    if (a === "supprimer") start(() => dismissWithUndo([activityKey]));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch") return;
    from.current = { x: e.clientX, y: e.clientY, horizontal: null };
    moved.current = false;
    setTracking(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const f = from.current;
    if (!f) return;
    const x = e.clientX - f.x;
    const y = e.clientY - f.y;
    // Le sens se décide sur les 10 premiers pixels : vertical = défilement normal de la liste.
    if (f.horizontal === null) {
      if (Math.hypot(x, y) < 10) return;
      f.horizontal = Math.abs(x) > Math.abs(y);
      if (!f.horizontal) {
        from.current = null;
        setTracking(false);
        return;
      }
    }
    if (!f.horizontal) return;
    moved.current = true;
    const a = actionFor(x);
    setDx(a === "aucune" ? 0 : Math.max(-160, Math.min(160, x)));
  };
  /** Geste interrompu par le téléphone (appel, défilement repris par le système) : la ligne revient, rien n'est exécuté. */
  const cancel = () => {
    from.current = null;
    setTracking(false);
    setDx(0);
  };
  const end = () => {
    if (from.current?.horizontal && Math.abs(dx) >= TRIGGER) {
      navigator.vibrate?.(10);
      run(actionFor(dx));
    }
    from.current = null;
    setTracking(false);
    setDx(0);
  };

  const a = actionFor(dx);
  const armed = Math.abs(dx) >= TRIGGER;
  return (
    <div
      className="relative touch-pan-y overflow-hidden"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={cancel}
      // Un balayage n'ouvre pas la notification.
      onClickCapture={(e) => {
        if (moved.current) {
          moved.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {dx !== 0 && (
        <div
          aria-hidden
          className={`absolute inset-0 flex items-center px-6 ${dx < 0 ? "justify-end" : "justify-start"} ${a === "supprimer" ? "bg-red-50 text-red-700" : "bg-navy-50 text-navy"}`}
        >
          <span className={`transition-transform ${armed ? "scale-125" : "scale-100"}`}>
            {a === "supprimer" ? <X size={22} /> : <Eye size={22} />}
          </span>
        </div>
      )}
      <div className={`relative bg-panel ${tracking ? "" : "transition-transform duration-200"}`} style={dx ? { transform: `translateX(${dx}px)` } : undefined}>
        {children}
      </div>
    </div>
  );
}

/** Fenêtre « Options de balayage » : action de chaque sens, enregistrée sur cet appareil. */
export function SwipeOptionsDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const prefs = useSwipePrefs();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const close = () => {
    ref.current?.close();
    onClose();
  };
  const row = (side: "left" | "right", title: string) => (
    <fieldset className="px-4 py-3">
      <legend className="mb-2 text-[15px] font-semibold text-ink">{title}</legend>
      <div className="space-y-1">
        {ACTIONS.map((o) => (
          <label key={o.id} className="flex cursor-pointer items-center gap-3 rounded px-1 py-1.5 hover:bg-black/5">
            <input type="radio" name={side} className="sr-only" checked={prefs[side] === o.id} onChange={() => writePrefs({ ...prefs, [side]: o.id })} />
            <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${prefs[side] === o.id ? "border-navy bg-navy text-white" : "border-line"}`} aria-hidden>
              {prefs[side] === o.id && <Check size={12} strokeWidth={3} />}
            </span>
            <span className="text-sm">{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === ref.current) close(); }}
      aria-labelledby="swipe-options-title"
      className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none rounded-t-2xl bg-white p-0 shadow-2xl backdrop:bg-black/40 sm:inset-0 sm:m-auto sm:h-fit sm:max-w-md sm:rounded-xl"
    >
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <button type="button" onClick={close} className="rounded p-1 text-muted hover:bg-black/5" aria-label="Fermer"><X size={20} aria-hidden /></button>
        <h2 id="swipe-options-title" className="flex-1 pr-8 text-center font-display text-base font-bold text-ink">Options de balayage</h2>
      </div>
      <p className="px-4 pt-3 text-sm text-muted">Choisissez ce qui se passe lorsque vous balayez une notification vers la gauche ou vers la droite, sur téléphone ou tablette.</p>
      {row("left", "Balayer vers la gauche")}
      {row("right", "Balayer vers la droite")}
      <p className="px-4 pb-4 text-xs text-muted">Réglage enregistré sur cet appareil.</p>
    </dialog>
  );
}
