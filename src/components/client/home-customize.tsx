"use client";

import { useEffect, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { Check, GripHorizontal, LayoutGrid } from "lucide-react";
import { MoreMenu } from "@/components/client/menu";
import { errorText } from "@/lib/user-error";
import { HOME_BLOCKS, type HomeBlockId, type HomeLayout } from "@/lib/home-layout";
import { resetHomeLayout, saveHomeLayout } from "@/lib/home-actions";

const LABEL = new Map<string, string>(HOME_BLOCKS.map((b) => [b.id, b.label]));

/**
 * « … » de l'Accueil et fenêtre « Personnaliser l'Accueil » (lot L2), comme « Personnaliser le tableau de bord »
 * de Teams mobile : une case pour afficher ou masquer chaque bloc, une poignée pour le déplacer, Annuler / Appliquer.
 * La poignée se tire au doigt ou à la souris, et se déplace au clavier avec les flèches haut et bas.
 */
export function HomeCustomize({ layout }: { layout: HomeLayout }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <MoreMenu label="Options de l’Accueil" items={[{ label: "Personnaliser l’Accueil", icon: LayoutGrid, onSelect: () => setOpen(true) }]} />
      {open && <CustomizeDialog layout={layout} onClose={() => setOpen(false)} />}
    </>
  );
}

function CustomizeDialog({ layout, onClose }: { layout: HomeLayout; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [order, setOrder] = useState<HomeBlockId[]>(() => layout.order);
  const [hidden, setHidden] = useState<Set<HomeBlockId>>(() => new Set(layout.hidden));
  const [dragging, setDragging] = useState<HomeBlockId | null>(null);
  const [pending, start] = useTransition();
  const [announce, setAnnounce] = useState("");
  // Affichée dans la fenêtre : un message bref resterait caché derrière elle (audit du 28/12/2026).
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const move = (id: HomeBlockId, to: number) => {
    const from = order.indexOf(id);
    const target = Math.max(0, Math.min(order.length - 1, to));
    if (from < 0 || from === target) return;
    const next = order.filter((x) => x !== id);
    next.splice(target, 0, id);
    setOrder(next);
    setAnnounce(`${LABEL.get(id)} : position ${target + 1} sur ${order.length}`);
  };

  // Glisser avec la poignée : la ligne prend la place de celle sous le doigt ou le pointeur.
  // Le geste est suivi par la liste, qui ne bouge pas : la poignée change de place dans la page et perdait le pointeur
  // après un seul rang vers le bas (audit du 28/12/2026).
  const onPointerDown = (id: HomeBlockId) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    listRef.current?.setPointerCapture(e.pointerId);
    setDragging(id);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLUListElement>) => {
    if (!dragging || !listRef.current) return;
    const id = dragging;
    const rows = [...listRef.current.querySelectorAll<HTMLLIElement>("li[data-id]")];
    const at = rows.findIndex((r) => {
      const box = r.getBoundingClientRect();
      return e.clientY >= box.top && e.clientY < box.bottom;
    });
    if (at >= 0) move(id, at);
  };
  const onPointerUp = () => setDragging(null);

  const toggle = (id: HomeBlockId) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const close = () => {
    ref.current?.close();
    onClose();
  };
  const apply = () =>
    start(async () => {
      setError(null);
      try {
        await saveHomeLayout(order, [...hidden]);
        close();
      } catch (e) {
        setError(errorText(e, "Rien n’a été enregistré. Vérifiez la connexion et réessayez."));
      }
    });
  const reset = () =>
    start(async () => {
      setError(null);
      try {
        await resetHomeLayout();
        close();
      } catch (e) {
        setError(errorText(e, "Rien n’a été enregistré. Vérifiez la connexion et réessayez."));
      }
    });

  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === ref.current) close(); }}
      aria-labelledby="home-customize-title"
      className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none rounded-t-2xl bg-white p-0 shadow-2xl backdrop:bg-black/40 sm:inset-0 sm:m-auto sm:h-fit sm:max-w-md sm:rounded-xl"
    >
      <div className="flex items-start gap-2 border-b border-line px-4 py-3">
        <button type="button" onClick={close} className="rounded px-1 py-1 text-sm text-navy hover:bg-black/5">Annuler</button>
        <div className="min-w-0 flex-1 text-center">
          <h2 id="home-customize-title" className="font-display text-base font-bold text-ink">Personnaliser l’Accueil</h2>
          <p className="text-xs text-muted">Afficher, masquer et réorganiser les blocs</p>
        </div>
        <button type="button" onClick={apply} disabled={pending} className="rounded px-1 py-1 text-sm font-semibold text-navy hover:bg-black/5 disabled:opacity-50">Appliquer</button>
      </div>
      {error && <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      <ul ref={listRef} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} className="max-h-[60vh] overflow-y-auto">
        {order.map((id, i) => {
          const shown = !hidden.has(id);
          return (
            <li key={id} data-id={id} className={`flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0 ${dragging === id ? "bg-navy-50" : ""}`}>
              <button
                type="button"
                role="checkbox"
                aria-checked={shown}
                onClick={() => toggle(id)}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${shown ? "border-navy bg-navy text-white" : "border-line bg-white text-transparent"}`}
                aria-label={`Afficher ${LABEL.get(id)}`}
              >
                <Check size={16} strokeWidth={3} aria-hidden />
              </button>
              <span className={`min-w-0 flex-1 text-[15px] ${shown ? "text-ink" : "text-muted"}`}>{LABEL.get(id)}</span>
              <button
                type="button"
                onPointerDown={onPointerDown(id)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp") { e.preventDefault(); move(id, i - 1); }
                  if (e.key === "ArrowDown") { e.preventDefault(); move(id, i + 1); }
                }}
                className="cursor-grab touch-none rounded p-1 text-muted hover:bg-black/5 active:cursor-grabbing"
                aria-label={`Déplacer ${LABEL.get(id)} (flèches haut et bas)`}
                title="Faire glisser pour déplacer"
              >
                <GripHorizontal size={22} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-line px-4 py-3 text-center">
        <button type="button" onClick={reset} disabled={pending} className="text-sm text-muted underline-offset-2 hover:text-text hover:underline disabled:opacity-50">Revenir aux blocs par défaut</button>
      </div>
      <p className="sr-only" aria-live="polite">{announce}</p>
    </dialog>
  );
}
