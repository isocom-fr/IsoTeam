"use client";

import { useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui";

export type PickPerson = { id: string; name: string; email: string; color: string };

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Champ « Ajouter un membre » (lot G) : on tape un prénom, un nom ou une adresse, IsoTeams propose les comptes
 * actifs qui ne sont pas encore membres (sans tenir compte des accents : « anais » trouve Anaïs).
 * Le formulaire envoie l'adresse e-mail de la personne choisie.
 */
export function MemberPicker({ people, name = "email", placeholder = "Ajouter un membre : tapez un nom ou une adresse e-mail" }: { people: PickPerson[]; name?: string; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => {
    const n = norm(q.trim());
    if (!n) return [];
    return people.filter((p) => norm(p.name).split(/[\s-]+/).some((w) => w.startsWith(n)) || norm(p.name).startsWith(n) || norm(p.email).startsWith(n)).slice(0, 6);
  }, [q, people]);
  const pick = (p: PickPerson) => {
    setQ(p.email);
    setOpen(false);
    input.current?.focus();
  };
  return (
    <div className="relative min-w-0 flex-1">
      <input
        ref={input}
        className="input"
        id="email"
        name={name}
        type="text"
        autoComplete="off"
        required
        role="combobox"
        aria-expanded={open && hits.length > 0}
        aria-controls="member-picker-list"
        aria-autocomplete="list"
        value={q}
        placeholder={placeholder}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setIndex(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!open || hits.length === 0) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => (i + 1) % hits.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => (i - 1 + hits.length) % hits.length); }
          else if (e.key === "Enter" && !q.includes("@")) { e.preventDefault(); pick(hits[index]); }
          else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && q.trim() && !q.includes("@") && (
        <ul id="member-picker-list" role="listbox" className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-line bg-white py-1 shadow-lg">
          {hits.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted">Aucune personne à ajouter ne correspond.</li>
          ) : (
            hits.map((p, i) => (
              <li key={p.id} role="option" aria-selected={i === index}>
                <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(p); }} className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === index ? "bg-navy-50" : "hover:bg-paper"}`}>
                  <Avatar id={p.id} name={p.name} color={p.color} size={24} presence={false} />
                  <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                  <span className="shrink-0 truncate text-xs text-muted">{p.email}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
