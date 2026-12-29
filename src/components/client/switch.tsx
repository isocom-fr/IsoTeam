"use client";

import { useId, useState } from "react";

/**
 * Interrupteur des réglages, comme dans Teams (lot D5) : piste arrondie et état écrit (« Activé » / « Désactivé »).
 * Remplace la case à cocher ; accessible comme un switch (role="switch", Espace ou Entrée).
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  description,
  name,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
  disabled?: boolean;
  description?: React.ReactNode;
  /** Dans un formulaire : champ envoyé avec la valeur « on » quand l'interrupteur est activé (comme une case cochée). */
  name?: string;
}) {
  // Nom de l'interrupteur pour un lecteur d'écran : le libellé du réglage (il lisait « Activé », douze fois).
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <span className="min-w-0 text-sm">
        <span id={id}>{label}</span>
        {description && <span id={`${id}-aide`} className="mt-0.5 block text-xs text-muted">{description}</span>}
      </span>
      {name && checked && <input type="hidden" name={name} value="on" />}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        aria-describedby={description ? `${id}-aide` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="flex shrink-0 items-center gap-2 text-xs text-muted disabled:opacity-50"
      >
        <span>{checked ? "Activé" : "Désactivé"}</span>
        <span className={`relative h-5 w-9 rounded-full border transition ${checked ? "border-navy bg-navy" : "border-muted/60 bg-transparent"}`}>
          <span className={`absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full transition-all ${checked ? "left-[19px] bg-white" : "left-[3px] bg-muted"}`} />
        </span>
      </button>
    </div>
  );
}

/** Interrupteur non contrôlé pour un formulaire envoyé d'un bloc (valeur initiale, état gardé ici). */
export function FormSwitch({ name, defaultChecked, label, description }: { name: string; defaultChecked: boolean; label: React.ReactNode; description?: React.ReactNode }) {
  const [on, setOn] = useState(defaultChecked);
  return <Switch name={name} checked={on} onChange={setOn} label={label} description={description} />;
}
