"use client";

import { useState } from "react";
import { APP_ICONS, AppIcon } from "@/components/app-icons";

/** Choix de l'icône (liste prédéfinie ou image) avec aperçu tel qu'il apparaîtra dans la barre. */
export function LinkFields({ id, defaults }: { id: string; defaults?: { label: string; url: string; icon: string; iconUrl: string | null; enabled: boolean } }) {
  const [label, setLabel] = useState(defaults?.label ?? "");
  const [icon, setIcon] = useState(defaults?.icon ?? "link");
  const [iconUrl, setIconUrl] = useState(defaults?.iconUrl ?? "");
  const validImg = /^https?:\/\/\S+$/i.test(iconUrl);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="flex w-[72px] shrink-0 flex-col items-center gap-0.5 self-center rounded-md bg-[#ebebeb] py-2 text-[10px] text-muted sm:self-start" aria-label="Aperçu">
        <AppIcon icon={icon} iconUrl={validImg ? iconUrl : null} />
        <span className="max-w-full truncate px-1">{label || "Nom"}</span>
      </div>
      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${id}-label`}>Nom</label>
          <input className="input" id={`${id}-label`} name="label" maxLength={20} required value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-url`}>Adresse (ouverte dans un nouvel onglet)</label>
          <input className="input" id={`${id}-url`} name="url" type="url" required defaultValue={defaults?.url} placeholder="https://" />
        </div>
        <div>
          <label className="label" htmlFor={`${id}-icon`}>Icône</label>
          <select className="input" id={`${id}-icon`} name="icon" value={icon} onChange={(e) => setIcon(e.target.value)}>
            {Object.entries(APP_ICONS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`${id}-iconUrl`}>ou image (URL d’un PNG/SVG, facultatif)</label>
          <input className="input" id={`${id}-iconUrl`} name="iconUrl" type="url" value={iconUrl} onChange={(e) => setIconUrl(e.target.value)} placeholder="https://…/icone.svg" />
        </div>
        {defaults && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="enabled" defaultChecked={defaults.enabled} className="h-4 w-4 accent-[#1e3151]" />
            Afficher dans la barre latérale
          </label>
        )}
      </div>
    </div>
  );
}
