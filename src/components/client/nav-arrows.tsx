"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { FlArrowLeft, FlArrowRight } from "@/components/fluent-icons";

type NavApi = EventTarget & { canGoBack?: boolean; canGoForward?: boolean };
const nav = () => (typeof window === "undefined" ? undefined : (window as unknown as { navigation?: NavApi }).navigation);

/** API Navigation du navigateur (Chrome, Edge) lue comme une source externe : mise à jour à chaque changement de page. */
function subscribe(cb: () => void) {
  const n = nav();
  n?.addEventListener("currententrychange", cb);
  return () => n?.removeEventListener("currententrychange", cb);
}
// Sans l'API (Firefox, Safari), les deux flèches restent actives.
const snapshot = () => {
  const n = nav();
  return typeof n?.canGoBack === "boolean" ? `${n.canGoBack ? 1 : 0}${n.canGoForward ? 1 : 0}` : "11";
};

/**
 * Flèches « Précédent » et « Suivant » à gauche de la recherche, comme dans Teams (lot F) :
 * elles parcourent l'historique de navigation d'IsoTeams (Alt+← et Alt+→ font de même dans le navigateur).
 */
export function NavArrows() {
  const router = useRouter();
  const state = useSyncExternalStore(subscribe, snapshot, () => "11");
  const can = { back: state[0] === "1", forward: state[1] === "1" };
  const btn = "rounded p-1 text-white/85 hover:bg-white/10 hover:text-white disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <div className="hidden shrink-0 items-center gap-0.5 md:flex">
      <button type="button" className={btn} disabled={!can.back} onClick={() => router.back()} aria-label="Précédent" title="Précédent (Alt+←)">
        <FlArrowLeft size={20} />
      </button>
      <button type="button" className={btn} disabled={!can.forward} onClick={() => router.forward()} aria-label="Suivant" title="Suivant (Alt+→)">
        <FlArrowRight size={20} />
      </button>
    </div>
  );
}
