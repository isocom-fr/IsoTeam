"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { FlPanelLeft } from "@/components/fluent-icons";

const KEY = "isoteams:panneau-replie:";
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

/**
 * Colonne de gauche repliable (lot H), comme le bouton « Masquer le volet » de Teams : un clic sur l'icône
 * replie la colonne en une fine bande, un second clic la rouvre. Le choix est gardé sur cet appareil.
 */
export function CollapsiblePanel({ id, label, panel, children }: { id: string; label: string; panel: React.ReactNode; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      const v = localStorage.getItem(KEY + id) === "1";
      // Lecture du stockage du navigateur après l'affichage (absent côté serveur).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v) setCollapsed(true);
    } catch {
      /* stockage indisponible : colonne ouverte */
    }
  }, [id]);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(KEY + id, next ? "1" : "0");
    } catch {
      /* stockage indisponible */
    }
  };
  return (
    <Ctx.Provider value={{ collapsed, toggle, label }}>
      <div className="flex min-h-0 flex-1">
        {collapsed ? (
          <div className="hidden w-11 shrink-0 flex-col items-center border-r border-line bg-panel pt-3 lg:flex">
            <ToggleButton collapsed toggle={toggle} label={label} />
          </div>
        ) : (
          <aside className="hidden w-[260px] shrink-0 border-r border-line bg-panel lg:block">{panel}</aside>
        )}
        <section className="flex min-w-0 flex-1 flex-col">{children}</section>
      </div>
    </Ctx.Provider>
  );
}
