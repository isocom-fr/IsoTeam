"use client";

import { safely } from "@/components/client/toast";
import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { setListPref } from "@/lib/list-actions";
import { Switch } from "@/components/client/switch";

/** Réglages personnels de la liste des conversations (Mon compte). */
export function ListPrefs({ mutedSection, preview, oldestFirst = false }: { mutedSection: boolean; preview: boolean; oldestFirst?: boolean }) {
  const [v, setV] = useState({ listMutedSection: mutedSection, listPreview: preview, channelOldestFirst: oldestFirst });
  const [, start] = useTransition();
  const box = (field: keyof typeof v, label: string, help: string) => (
    <Switch
      checked={v[field]}
      label={label}
      description={help}
      onChange={(on) => {
        setV({ ...v, [field]: on });
        start(async () => void (await safely(() => setListPref(field, on))));
      }}
    />
  );
  return (
    <div className="space-y-3 text-sm">
      {box("listMutedSection", "Afficher les conversations en sourdine dans leur propre section", "Elles descendent dans une section repliable « En sourdine », en bas de la liste.")}
      {box("listPreview", "Afficher l’aperçu des messages dans la liste", "Désactivé, la liste n’affiche que les noms et l’heure du dernier message.")}
      <fieldset className="space-y-1.5">
        <legend className="mb-1">Publications des canaux</legend>
        {(
          [
            [false, "Plus récentes d’abord", "La dernière publication parue est en haut ; une réponse ne la fait pas remonter."],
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
                start(async () => void (await safely(() => setListPref("channelOldestFirst", val))));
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
