"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { emptyTrash, purgeCard, restoreCard } from "@/lib/task-actions";
import { Avatar } from "@/components/ui";
import { LabelChip } from "@/components/client/tasks/board";
import { Popover, useAction, type Person } from "@/components/client/tasks/bits";

export const VIEWS = [
  ["tableau", "Tableau"],
  ["grille", "Grille"],
  ["liste", "Liste"],
] as const;

export const DUE_FILTERS = [
  ["retard", "En retard"],
  ["aujourdhui", "Aujourd’hui"],
  ["semaine", "7 prochains jours"],
  ["sans", "Sans échéance"],
  ["terminee", "Terminée"],
] as const;

type Label = { id: string; name: string | null; color: string };

/** Lien qui garde les paramètres actuels de l'adresse en en changeant certains. */
function useHref() {
  const pathname = usePathname();
  const sp = useSearchParams();
  return (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    next.delete("carte");
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    const q = next.toString();
    return q ? `${pathname}?${q}` : pathname;
  };
}

function toggleIn(list: string, id: string) {
  const set = new Set(list.split(",").filter(Boolean));
  if (set.has(id)) set.delete(id);
  else set.add(id);
  return [...set].join(",");
}

/** Barre au-dessus du tableau : vue, filtres, archives, corbeille. */
export function BoardToolbar({ people, labels, meId, archived, trashed }: { people: Person[]; labels: Label[]; meId: string; archived: number; trashed: number }) {
  const sp = useSearchParams();
  const href = useHref();
  const router = useRouter();
  const vue = sp.get("vue") ?? "tableau";
  const membres = sp.get("membres") ?? "";
  const etiquettes = sp.get("etiquettes") ?? "";
  const echeance = sp.get("echeance") ?? "";
  const [q, setQ] = useState(sp.get("q") ?? "");
  const active = [membres, etiquettes, echeance, sp.get("q") ?? ""].filter(Boolean).length;
  const chip = (on: boolean) => `flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm ${on ? "bg-navy-50 font-semibold" : "hover:bg-paper"}`;
  return (
    <div className="relative z-20 flex shrink-0 flex-wrap items-center gap-2 bg-black/15 px-3 py-1.5 text-white sm:px-4" data-toolbar>
      <nav aria-label="Vue du tableau" className="flex rounded-md bg-black/20 p-0.5">
        {VIEWS.map(([v, l]) => (
          <Link key={v} href={href({ vue: v === "tableau" ? null : v })} aria-current={vue === v ? "page" : undefined} className={`rounded px-2.5 py-1 text-[13px] ${vue === v ? "bg-white font-semibold text-navy" : "text-white/90 hover:bg-white/15"}`}>
            {l}
          </Link>
        ))}
      </nav>
      <Popover
        label="Filtrer les cartes"
        className="w-72"
        buttonClassName={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[13px] ${active ? "bg-white font-semibold text-navy" : "bg-black/20 hover:bg-white/15"}`}
        button={<>⚲ Filtrer{active ? ` (${active})` : ""}</>}
      >
        {(close) => (
          <div className="max-h-[70vh] space-y-3 overflow-y-auto text-text">
            <form onSubmit={(e) => { e.preventDefault(); router.push(href({ q: q.trim() || null })); close(); }}>
              <label className="label" htmlFor="filter-q">Mot dans le titre ou la description</label>
              <input id="filter-q" value={q} onChange={(e) => setQ(e.target.value)} className="input w-full" placeholder="Rechercher…" />
            </form>
            <div>
              <p className="label">Membres</p>
              <Link href={href({ membres: toggleIn(membres, "moi") })} className={chip(membres.split(",").includes("moi"))} aria-pressed={membres.split(",").includes("moi")}>
                Mes cartes
              </Link>
              {people.filter((p) => p.id !== meId).map((p) => {
                const on = membres.split(",").includes(p.id);
                return (
                  <Link key={p.id} href={href({ membres: toggleIn(membres, p.id) })} className={chip(on)} aria-pressed={on}>
                    <Avatar id={p.id} name={p.name} color={p.color} size={20} /> {p.name}
                  </Link>
                );
              })}
              <Link href={href({ membres: toggleIn(membres, "aucun") })} className={chip(membres.split(",").includes("aucun"))} aria-pressed={membres.split(",").includes("aucun")}>
                Sans membre
              </Link>
            </div>
            {labels.length > 0 && (
              <div>
                <p className="label">Étiquettes</p>
                {labels.map((l) => {
                  const on = etiquettes.split(",").includes(l.id);
                  return (
                    <Link key={l.id} href={href({ etiquettes: toggleIn(etiquettes, l.id) })} className={chip(on)} aria-pressed={on}>
                      <LabelChip name={l.name} color={l.color} />
                    </Link>
                  );
                })}
              </div>
            )}
            <div>
              <p className="label">Échéance</p>
              {DUE_FILTERS.map(([v, l]) => (
                <Link key={v} href={href({ echeance: echeance === v ? null : v })} className={chip(echeance === v)} aria-pressed={echeance === v}>
                  {l}
                </Link>
              ))}
            </div>
            {active > 0 && (
              <Link href={href({ membres: null, etiquettes: null, echeance: null, q: null })} onClick={() => setQ("")} className="btn btn-ghost w-full">
                Effacer les filtres
              </Link>
            )}
          </div>
        )}
      </Popover>
      {active > 0 && (
        <Link href={href({ membres: null, etiquettes: null, echeance: null, q: null })} onClick={() => setQ("")} className="text-[13px] text-white/85 underline hover:text-white">
          Effacer
        </Link>
      )}
      <span className="ml-auto flex items-center gap-1">
        <Link href={href({ panneau: sp.get("panneau") === "archives" ? null : "archives" })} className={`rounded-md px-2.5 py-1 text-[13px] ${sp.get("panneau") === "archives" ? "bg-white font-semibold text-navy" : "hover:bg-white/15"}`}>
          Archives{archived ? ` (${archived})` : ""}
        </Link>
        <Link href={href({ panneau: sp.get("panneau") === "corbeille" ? null : "corbeille" })} className={`rounded-md px-2.5 py-1 text-[13px] ${sp.get("panneau") === "corbeille" ? "bg-white font-semibold text-navy" : "hover:bg-white/15"}`}>
          Corbeille{trashed ? ` (${trashed})` : ""}
        </Link>
      </span>
    </div>
  );
}

/** Boutons d'une carte archivée ou à la corbeille. */
export function ShelvedCardActions({ cardId, trashed, canEdit }: { cardId: string; trashed: boolean; canEdit: boolean }) {
  const { run, pending, error } = useAction();
  if (!canEdit) return null;
  return (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" disabled={pending} className="rounded px-2 py-1 text-xs font-semibold text-navy hover:bg-navy-50" onClick={() => run(() => restoreCard(cardId))}>
        Restaurer
      </button>
      {trashed && (
        <button type="button" disabled={pending} className="rounded px-2 py-1 text-xs text-red-700 hover:bg-red-50" onClick={() => confirm("Supprimer définitivement cette carte, ses commentaires et ses pièces jointes ?") && run(() => purgeCard(cardId))}>
          Supprimer définitivement
        </button>
      )}
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </span>
  );
}

export function EmptyTrashButton({ boardId, count, upTo }: { boardId: string; count: number; /** Carte affichée la plus récemment jetée (date ISO) */ upTo: string }) {
  const { run, pending, error } = useAction();
  if (count === 0) return null;
  return (
    <>
      <button type="button" disabled={pending} className="rounded px-2 py-1 text-xs text-red-700 hover:bg-red-50" onClick={() => confirm(`Supprimer définitivement les ${count} carte(s) de la corbeille ?`) && run(() => emptyTrash(boardId, upTo))}>
        Vider la corbeille
      </button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </>
  );
}
