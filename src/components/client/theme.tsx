"use client";

import { useEffect, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { saveTheme } from "@/lib/theme-actions";
import { DENSITY_KEY, THEME_KEY, normalizeTheme, type ThemeChoice } from "@/lib/theme";
import { saveDensity, saveShowAppNames } from "@/lib/theme-actions";
import { Switch } from "@/components/client/switch";

function apply(choice: ThemeChoice) {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {}
  const dark = choice === "dark" || (choice === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.classList.toggle("contrast", choice === "contrast");
}

/** Recopie sur l'appareil l'apparence enregistrée dans le compte (nouvel appareil, choix fait ailleurs). */
function applyDensity(d: "compact" | "confortable") {
  try {
    localStorage.setItem(DENSITY_KEY, d);
  } catch {}
  document.documentElement.classList.toggle("compact", d === "compact");
}

export function ThemeSync({ theme, density }: { theme: string | null; density?: string | null }) {
  useEffect(() => {
    applyDensity(density === "compact" ? "compact" : "confortable");
  }, [density]);
  useEffect(() => {
    const choice = normalizeTheme(theme);
    let current: string | null = null;
    try {
      current = localStorage.getItem(THEME_KEY);
    } catch {}
    if (current !== choice) apply(choice);
  }, [theme]);
  return null;
}

const OPTIONS: { value: ThemeChoice; label: string; preview: string }[] = [
  { value: "light", label: "Clair", preview: "bg-[#f5f5f5] border border-[#e1e1e1]" },
  { value: "dark", label: "Sombre", preview: "bg-[#1b1b1e] border border-[#36363c]" },
  { value: "auto", label: "Automatique", preview: "bg-[linear-gradient(90deg,#f5f5f5_50%,#1b1b1e_50%)] border border-[#a1a1aa]" },
  { value: "contrast", label: "Contraste élevé", preview: "bg-white border-2 border-black" },
];

/** Choix de l'apparence dans Mon compte : appliqué tout de suite, puis enregistré dans le compte. */
export function ThemePicker({ initial }: { initial: string | null }) {
  const [value, setValue] = useState<ThemeChoice>(normalizeTheme(initial));
  const [pending, start] = useTransition();
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Apparence">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            disabled={pending}
            onClick={() => {
              setValue(o.value);
              apply(o.value);
              start(() => saveTheme(o.value));
            }}
            className={`rounded-lg border p-2 text-center text-sm transition ${value === o.value ? "border-2 border-navy font-semibold" : "border-line hover:bg-black/5"}`}
          >
            <span className={`mb-1.5 block h-8 rounded ${o.preview}`} aria-hidden="true" />
            {o.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Automatique suit le réglage de l’ordinateur ou du téléphone (sombre le soir si l’appareil le fait). Contraste élevé : texte noir sur blanc, liens soulignés, bordures et focus bien visibles.</p>
    </div>
  );
}

/** Densité de l'affichage (lot C4) : Confortable (défaut) ou Compacte (avatars plus petits, espacements réduits). */
export function DensityPicker({ initial }: { initial: string | null }) {
  const [value, setValue] = useState<"compact" | "confortable">(initial === "compact" ? "compact" : "confortable");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="Densité">
      {([["confortable", "Confortable"], ["compact", "Compacte (plus de messages à l’écran)"]] as const).map(([v, l]) => (
        <label key={v} className="flex items-center gap-1.5">
          <input
            type="radio"
            name="density"
            checked={value === v}
            disabled={pending}
            onChange={() => {
              setValue(v);
              applyDensity(v);
              start(() => saveDensity(v));
            }}
          />
          {l}
        </label>
      ))}
    </div>
  );
}

/** Interrupteur « Afficher les noms d'application » (lot D5). */
export function AppNamesToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [, start] = useTransition();
  return (
    <Switch
      checked={on}
      label="Afficher les noms d’application dans la barre de gauche"
      onChange={(v) => {
        setOn(v);
        start(() => saveShowAppNames(v));
      }}
    />
  );
}
