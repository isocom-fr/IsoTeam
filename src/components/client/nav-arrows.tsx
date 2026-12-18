"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

type NavApi = { canGoBack?: boolean; canGoForward?: boolean };

/** Lit l'API Navigation du navigateur quand elle existe (Chrome, Edge) ; sinon les deux flèches restent actives. */
function readNav(): { back: boolean; forward: boolean } {
  const nav = (window as unknown as { navigation?: NavApi }).navigation;
  if (!nav || typeof nav.canGoBack !== "boolean") return { back: true, forward: true };
  return { back: nav.canGoBack, forward: !!nav.canGoForward };
}

/**
 * Flèches « Précédent » et « Suivant » à gauche de la recherche, comme dans Teams (lot F) :
 * elles parcourent l'historique de navigation d'IsoTeams (Alt+← et Alt+→ font de même dans le navigateur).
 */
export function NavArrows() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [can, setCan] = useState({ back: true, forward: true });
  // Relu à chaque changement de page (l'historique a pu bouger).
  useEffect(() => {
    const t = setTimeout(() => setCan(readNav()), 0);
    return () => clearTimeout(t);
  }, [path, params]);
  const btn = "rounded p-1 text-white/85 hover:bg-white/10 hover:text-white disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <div className="hidden shrink-0 items-center gap-0.5 md:flex">
      <button type="button" className={btn} disabled={!can.back} onClick={() => router.back()} aria-label="Précédent" title="Précédent (Alt+←)">
        <ChevronLeft size={20} aria-hidden />
      </button>
      <button type="button" className={btn} disabled={!can.forward} onClick={() => router.forward()} aria-label="Suivant" title="Suivant (Alt+→)">
        <ChevronRight size={20} aria-hidden />
      </button>
    </div>
  );
}
