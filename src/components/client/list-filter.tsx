"use client";

import { useEffect, useRef } from "react";
import { IconSearch, IconX } from "@/components/icons";
import { normSearch } from "@/lib/search-norm";

/** Événement : Ctrl+Maj+F place le curseur dans le filtre de la liste affichée. */
export const LIST_SEARCH_ATTR = "data-list-search";

/**
 * Applique un filtre aux lignes d'une liste rendue par le serveur :
 * - lignes : éléments [data-row], texte cherché dans data-filter-text ;
 * - groupes : éléments [data-group], masqués s'ils ne contiennent plus aucune ligne visible (et ouverts s'ils sont repliés).
 * Les lignes ajoutées ensuite (pages suivantes) sont filtrées au fur et à mesure.
 */
export function useDomFilter(root: React.RefObject<HTMLElement | null>, query: string, keep: (row: HTMLElement) => boolean, mode: string | null = null) {
  const keepRef = useRef(keep);
  useEffect(() => {
    keepRef.current = keep;
  });
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const words = normSearch(query).split(/\s+/).filter(Boolean);
    const filtering = mode !== null || words.length > 0;
    const apply = () => {
      obs.disconnect();
      if (filtering) el.setAttribute("data-filtering", "");
      else el.removeAttribute("data-filtering");
      el.querySelectorAll<HTMLElement>("[data-row]").forEach((row) => {
        const text = normSearch(row.dataset.filterText ?? "");
        const show = !filtering || (words.every((w) => text.includes(w)) && keepRef.current(row));
        row.hidden = !show;
      });
      el.querySelectorAll<HTMLElement>("[data-group]").forEach((g) => {
        if (!filtering) {
          g.hidden = false;
          // Groupes ouverts pour le filtre : refermés comme avant.
          if (g.hasAttribute("data-forced-open") && g instanceof HTMLDetailsElement) g.open = false;
          g.removeAttribute("data-forced-open");
          return;
        }
        const any = [...g.querySelectorAll<HTMLElement>("[data-row]")].some((r) => !r.hidden);
        g.hidden = !any;
        if (any && g instanceof HTMLDetailsElement && !g.open) {
          g.open = true;
          g.setAttribute("data-forced-open", "");
        }
      });
      obs.observe(el, { childList: true, subtree: true });
    };
    const obs = new MutationObserver(apply);
    apply();
    return () => obs.disconnect();
  }, [root, query, mode]);
}

/** Champ « Filtrer » en tête de liste (Ctrl+Maj+F), insensible aux accents. */
export function ListSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f") {
        // Le filtre visible (une seule liste affichée à la fois).
        const el = [...document.querySelectorAll<HTMLInputElement>(`[${LIST_SEARCH_ATTR}]`)].find((i) => i.offsetParent !== null);
        if (el !== input.current) return;
        e.preventDefault();
        el?.focus();
        el?.select();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <label className="relative mx-3 mb-2 block">
      <span className="sr-only">{placeholder}</span>
      <IconSearch width={14} height={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
      <input
        ref={input}
        {...{ [LIST_SEARCH_ATTR]: "" }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            onChange("");
            e.currentTarget.blur();
          }
        }}
        placeholder={placeholder}
        title={`${placeholder} (Ctrl+Maj+F)`}
        className="h-8 w-full rounded-md border border-line bg-white pl-8 pr-7 text-[13px] outline-none placeholder:text-muted focus:border-navy"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Effacer le filtre" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-text">
          <IconX width={14} height={14} />
        </button>
      )}
    </label>
  );
}
