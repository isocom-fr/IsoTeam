"use client";

import { Avatar } from "@/components/ui";
import { useMemo, useState } from "react";
import { IconX } from "@/components/icons";

export type Person = { id: string; name: string; color: string; title: string | null };

function Chip({ p, onRemove }: { p: Person; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 py-0.5 pl-0.5 pr-2 text-sm text-navy">
      <Avatar id={p.id} name={p.name} color={p.color} size={24} />
      {p.name}
      <button type="button" onClick={onRemove} aria-label={`Retirer ${p.name}`} className="text-navy/60 hover:text-navy"><IconX width={13} height={13} /></button>
    </span>
  );
}

/** Sélecteur de personnes avec recherche ; envoie des champs cachés userIds. */
export function PeoplePicker({ people, selected, setSelected, autoFocus }: { people: Person[]; selected: Person[]; setSelected: (p: Person[]) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return people.filter((p) => !selected.some((x) => x.id === p.id) && p.name.toLowerCase().split(" ").some((w) => w.startsWith(s) || p.name.toLowerCase().startsWith(s))).slice(0, 6);
  }, [q, people, selected]);
  const add = (p: Person) => { setSelected([...selected, p]); setQ(""); setActive(0); };

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-white px-2 py-1.5 focus-within:border-navy">
        <span className="pl-1 text-sm text-muted">À :</span>
        {selected.map((p) => <Chip key={p.id} p={p} onRemove={() => setSelected(selected.filter((x) => x.id !== p.id))} />)}
        <input
          value={q}
          autoFocus={autoFocus}
          onChange={(e) => { setQ(e.target.value); setActive(0); }}
          onKeyDown={(e) => {
            if (matches.length && e.key === "ArrowDown") { e.preventDefault(); setActive((active + 1) % matches.length); }
            else if (matches.length && e.key === "ArrowUp") { e.preventDefault(); setActive((active - 1 + matches.length) % matches.length); }
            else if (matches.length && e.key === "Enter") { e.preventDefault(); add(matches[active]); }
            else if (e.key === "Backspace" && !q && selected.length) setSelected(selected.slice(0, -1));
          }}
          placeholder={selected.length ? "" : "Saisissez un nom"}
          aria-label="Rechercher une personne"
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-sm outline-none"
        />
      </div>
      {selected.map((p) => <input key={p.id} type="hidden" name="userIds" value={p.id} />)}
      {matches.length > 0 && (
        <ul role="listbox" className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg">
          {matches.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); add(p); }} className={`flex w-full items-center gap-3 px-3 py-2 text-left ${i === active ? "bg-navy-50" : "hover:bg-paper"}`}>
                <Avatar id={p.id} name={p.name} color={p.color} size={32} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  {p.title && <span className="block truncate text-xs text-muted">{p.title}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
