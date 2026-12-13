"use client";

import { useEffect, useState, useTransition } from "react";
import { saveTheme } from "@/lib/theme-actions";
import { THEME_KEY, normalizeTheme, type ThemeChoice } from "@/lib/theme";

function apply(choice: ThemeChoice) {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {}
  const dark = choice === "dark" || (choice === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/** Recopie sur l'appareil l'apparence enregistrée dans le compte (nouvel appareil, choix fait ailleurs). */
export function ThemeSync({ theme }: { theme: string | null }) {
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
];

/** Choix de l'apparence dans Mon compte : appliqué tout de suite, puis enregistré dans le compte. */
export function ThemePicker({ initial }: { initial: string | null }) {
  const [value, setValue] = useState<ThemeChoice>(normalizeTheme(initial));
  const [pending, start] = useTransition();
  return (
    <div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Apparence">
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
      <p className="mt-2 text-xs text-muted">Automatique suit le réglage de l’ordinateur ou du téléphone (sombre le soir si l’appareil le fait).</p>
    </div>
  );
}
