"use client";

import { useState, useTransition } from "react";
import { setListPref } from "@/lib/list-actions";

/** Réglages personnels de la liste des conversations (Mon compte). */
export function ListPrefs({ mutedSection, preview, oldestFirst = false }: { mutedSection: boolean; preview: boolean; oldestFirst?: boolean }) {
  const [v, setV] = useState({ listMutedSection: mutedSection, listPreview: preview, channelOldestFirst: oldestFirst });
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
      <fieldset className="space-y-1.5">
        <legend className="mb-1">Publications des canaux</legend>
        {(
          [
            [false, "Activité la plus récente d’abord", "La publication qui vient de recevoir une réponse remonte en haut."],
            [true, "Plus anciennes d’abord", "Fil chronologique : la nouvelle publication arrive en bas, comme une conversation."],
          ] as const
        ).map(([val, label, help]) => (
          <label key={label} className="flex items-start gap-2">
            <input
              type="radio"
              name="channel-order"
              className="mt-0.5"
              checked={v.channelOldestFirst === val}
              onChange={() => {
                setV({ ...v, channelOldestFirst: val });
                start(() => setListPref("channelOldestFirst", val));
              }}
            />
            <span>
              {label} <span className="block text-xs text-muted">{help}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted">Raccourci : Ctrl+Maj+F filtre la liste affichée (conversations ou canaux).</p>
    </div>
  );
}
