"use client";

import { useEffect, useRef, useState } from "react";
import { normSearch } from "@/lib/search-norm";

export type SettingsGroup = { id: string; label: string };

/**
 * Mon compte (lot C4) : menu des rubriques (à gauche sur ordinateur, en haut sur téléphone)
 * et « Rechercher dans les paramètres » qui masque les blocs sans le texte cherché.
 */
export function SettingsShell({ groups, children }: { groups: SettingsGroup[]; children: React.ReactNode }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(groups[0]?.id ?? "");
  const [empty, setEmpty] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // Filtre : un bloc (section avec un titre) reste visible si son texte contient tous les mots cherchés.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const words = normSearch(q).split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const g of el.querySelectorAll<HTMLElement>("[data-settings-group]")) {
      let groupShown = 0;
      for (const b of g.querySelectorAll<HTMLElement>("[data-settings-block]")) {
        const text = normSearch(b.textContent ?? "");
        const ok = words.every((w) => text.includes(w));
        b.hidden = !ok;
        if (ok) groupShown++;
      }
      g.hidden = groupShown === 0;
      shown += groupShown;
    }
    setEmpty(words.length > 0 && shown === 0);
  }, [q]);

  // Lien venu d'un e-mail (« Gérer mes notifications ») : la page arrive en plusieurs morceaux, le navigateur ne trouvait
  // pas l'ancre et restait en haut (audit du 28/12/2026).
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("section") ?? decodeURIComponent(location.hash.slice(1));
    const el = id ? document.getElementById(id) : null;
    if (!el) return;
    const t = setTimeout(() => el.scrollIntoView({ block: "start" }), 50);
    return () => clearTimeout(t);
  }, []);

  // Rubrique en cours de lecture (surlignée dans le menu).
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: "0px 0px -70% 0px" },
    );
    for (const g of el.querySelectorAll("[data-settings-group]")) io.observe(g);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={root} className="mx-auto w-full max-w-4xl p-4 sm:p-8 md:flex md:gap-8">
      <nav aria-label="Rubriques des paramètres" className="z-10 -mx-4 mb-4 bg-paper px-4 pb-2 md:sticky md:top-0 md:mx-0 md:mb-0 md:w-52 md:shrink-0 md:self-start md:px-0 md:pt-1">
        <h1 className="screen-title mb-3">Paramètres</h1>
        <label className="sr-only" htmlFor="settings-search">Rechercher dans les paramètres</label>
        <input
          id="settings-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher dans les paramètres"
          className="input mb-3 h-9 text-sm"
        />
        <ul className="flex gap-1 overflow-x-auto text-sm md:flex-col md:overflow-visible">
          {groups.map((g) => (
            <li key={g.id} className="shrink-0">
              <a
                href={`#${g.id}`}
                aria-current={active === g.id ? "true" : undefined}
                className="block whitespace-nowrap rounded-md px-3 py-1.5 hover:bg-black/5 aria-[current]:bg-navy-50 aria-[current]:font-semibold aria-[current]:text-navy"
              >
                {g.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 flex-1 space-y-8">
        {empty && <p className="rounded-md border border-line bg-card px-4 py-3 text-sm text-muted">Aucun paramètre ne correspond à « {q} ».</p>}
        {children}
      </div>
    </div>
  );
}

/** Rubrique de Mon compte. */
export function SettingsGroupSection({ id, label, icon, children }: { id: string; label: string; /** Icône de la rubrique (lot D5) */ icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} data-settings-group className="scroll-mt-4 space-y-4">
      <h2 className="flex items-center gap-2 text-[18px] font-bold text-text">
        {icon && <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-50 text-navy" aria-hidden>{icon}</span>}
        {label}
      </h2>
      {children}
    </section>
  );
}
