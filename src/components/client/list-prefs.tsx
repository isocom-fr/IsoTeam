"use client";

import { useState, useTransition } from "react";
import { setListPref } from "@/lib/list-actions";

/** Réglages personnels de la liste des conversations (Mon compte). */
export function ListPrefs({ mutedSection, preview }: { mutedSection: boolean; preview: boolean }) {
  const [v, setV] = useState({ listMutedSection: mutedSection, listPreview: preview });
  const [, start] = useTransition();
  const box = (field: keyof typeof v, label: string, help: string) => (
    <label className="flex items-start gap-2">
      <input
        type="checkbox"
        className="mt-0.5"
        checked={v[field]}
        onChange={(e) => {
          const on = e.target.checked;
          setV({ ...v, [field]: on });
          start(() => setListPref(field, on));
        }}
      />
      <span>
        {label} <span className="block text-xs text-muted">{help}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-3 text-sm">
      {box("listMutedSection", "Afficher les conversations en sourdine dans leur propre section", "Elles descendent dans une section repliable « En sourdine », en bas de la liste.")}
      {box("listPreview", "Afficher l’aperçu des messages dans la liste", "Désactivé, la liste n’affiche que les noms et l’heure du dernier message.")}
      <p className="text-xs text-muted">Raccourci : Ctrl+Maj+F filtre la liste affichée (conversations ou canaux).</p>
    </div>
  );
}
