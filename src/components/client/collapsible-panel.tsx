"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import { FlPanelLeft } from "@/components/fluent-icons";

/** Clé du stockage local ; relue aussi par le script de démarrage (src/lib/theme.ts). */
export const KEY = "isoteams:panneau-replie:";
const Ctx = createContext<{ collapsed: boolean; toggle: () => void; label: string } | null>(null);

function ToggleButton({ collapsed, toggle, label }: { collapsed: boolean; toggle: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={!collapsed}
      aria-label={collapsed ? `Afficher ${label}` : `Masquer ${label}`}
      title={collapsed ? `Afficher ${label}` : `Masquer ${label}`}
      className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text"
    >
      <FlPanelLeft size={20} />
    </button>
  );
}

/** Bouton « Masquer le volet », à placer dans l'en-tête de la colonne (à droite du « + »). */
export function PanelToggle() {
  const c = useContext(Ctx);
  return c ? <ToggleButton {...c} /> : null;
}

const subscribe = (fn: () => void) => {
  window.addEventListener(TOGGLE_EVENT, fn);
  return () => window.removeEventListener(TOGGLE_EVENT, fn);
};
const TOGGLE_EVENT = "isoteams:panneau";

/**
 * Colonne de gauche repliable (lot H), comme le bouton « Masquer le volet » de Teams : un clic sur l'icône
 * replie la colonne en une fine bande, un second clic la rouvre. Le choix est gardé sur cet appareil.
 *
 * Sans saut au chargement (audit React du 23/12/2026) : le script de démarrage de la page (src/lib/theme.ts) pose
 * la classe panel-collapsed-<id> sur <html> avant le premier affichage, et la feuille de style choisit entre la
 * colonne et la bande. React ne fait que lire et basculer cette classe.
 */
export function CollapsiblePanel({ id, label, panel, children }: { id: string; label: string; panel: React.ReactNode; children: React.ReactNode }) {
  const cls = `panel-collapsed-${id}`;
  const collapsed = useSyncExternalStore(subscribe, () => document.documentElement.classList.contains(cls), () => false);
  const toggle = () => {
    const next = !document.documentElement.classList.contains(cls);
    document.documentElement.classList.toggle(cls, next);
    try {
      localStorage.setItem(KEY + id, next ? "1" : "0");
    } catch {
      /* stockage indisponible */
    }
    window.dispatchEvent(new Event(TOGGLE_EVENT));
  };
  return (
    <Ctx.Provider value={{ collapsed, toggle, label }}>
      <div className="flex min-h-0 flex-1" data-panel={id}>
        <div className="panel-strip hidden w-11 shrink-0 flex-col items-center border-r border-line bg-panel pt-3">
          <ToggleButton collapsed toggle={toggle} label={label} />
        </div>
        <aside className="panel-aside hidden w-[260px] shrink-0 border-r border-line bg-panel lg:block">{panel}</aside>
        <section className="flex min-w-0 flex-1 flex-col">{children}</section>
      </div>
    </Ctx.Provider>
  );
}
