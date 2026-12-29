"use client";

import { safely } from "@/components/client/toast";
import { Children, isValidElement, useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { reorderTeams } from "@/lib/channel-actions";

/**
 * Liste des équipes réordonnable par glisser-déposer, comme dans Teams (lot H) : on attrape une équipe par sa ligne
 * et on la lâche au-dessus ou au-dessous d'une autre. L'ordre est enregistré pour la personne seulement.
 * Les enfants sont les blocs d'équipe, avec l'identifiant de l'équipe comme clé React.
 */
export function SortableTeams({ children }: { children: React.ReactNode }) {
  const items = Children.toArray(children).filter(isValidElement);
  const ids = items.map((c) => String(c.key).replace(/^\.\$/, ""));
  // Ordre choisi pendant cette visite, en attendant la liste rechargée par le serveur ; null = ordre du serveur.
  // Dérivé pendant le rendu (audit du 23/12/2026) : plus d'effet qui recopie les props dans l'état.
  const [moved, setMoved] = useState<{ base: string; order: string[] } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const [, start] = useTransition();
  // L'événement « dragstart » vise le bloc entier : on retient où le bouton de la souris a été enfoncé.
  const fromHeader = useRef(false);
  const idsKey = ids.join("|");
  // Liste du serveur changée (déplacement enregistré, équipe ajoutée ou masquée) : son ordre fait foi.
  const order = moved && moved.base === idsKey ? moved.order : ids;
  const byId = new Map(items.map((c, i) => [ids[i], c]));
  const shown = [...order.filter((id) => byId.has(id)), ...ids.filter((id) => !order.includes(id))];

  const drop = (target: string, after: boolean) => {
    if (!dragging || dragging === target) return;
    const rest = shown.filter((id) => id !== dragging);
    const at = rest.indexOf(target) + (after ? 1 : 0);
    const next = [...rest.slice(0, at), dragging, ...rest.slice(at)];
    setMoved({ base: idsKey, order: next });
    start(async () => void (await safely(() => reorderTeams(next))));
  };

  return (
    <div>
      {shown.map((id) => (
        <div
          key={id}
          draggable
          onPointerDown={(e) => {
            fromHeader.current = !!(e.target as HTMLElement).closest("summary");
          }}
          onDragStart={(e) => {
            // Seule la ligne de l'équipe sert de poignée (pas les canaux en dessous).
            if (!fromHeader.current) return e.preventDefault();
            setDragging(id);
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", id);
          }}
          onDragOver={(e) => {
            if (!dragging) return;
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            setOver({ id, after: e.clientY > r.top + Math.min(r.height / 2, 20) });
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o?.id === id ? null : o));
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (over) drop(over.id, over.after);
            setDragging(null);
            setOver(null);
          }}
          onDragEnd={() => {
            setDragging(null);
            setOver(null);
          }}
          className={`relative ${dragging === id ? "opacity-40" : ""}`}
        >
          {over?.id === id && dragging !== id && (
            <span className={`pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full bg-navy ${over.after ? "-bottom-px" : "-top-px"}`} aria-hidden />
          )}
          {byId.get(id)}
        </div>
      ))}
    </div>
  );
}
