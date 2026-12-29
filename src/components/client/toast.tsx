"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { errorText, isNextInternal, OUTDATED } from "@/lib/user-error";

/**
 * Message bref en bas de l'écran (audit du 23/12/2026) : erreurs des actions lancées depuis un menu,
 * qui n'ont pas de place où afficher un message (quitter une équipe, épingler, sourdine…).
 */
const EVENT = "isoteams:toast";

type Toast = { text: string; /** Bouton du message (« Annuler ») */ action?: { label: string; run: () => void } };

export function showToast(text: string, action?: Toast["action"]) {
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: { text, action } }));
}

/** Exécute une action ; une erreur est affichée en message bref au lieu d'ouvrir la page d'erreur. */
export async function safely(fn: () => Promise<unknown>, fallback?: string) {
  try {
    await fn();
    return true;
  } catch (e) {
    if (isNextInternal(e)) throw e;
    showToast(errorText(e, fallback));
    return false;
  }
}

export function Toasts() {
  const [items, setItems] = useState<(Toast & { id: number })[]>([]);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const id = ++n;
      setItems((l) => [...l.slice(-2), { id, ...(e as CustomEvent<Toast>).detail }]);
      setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), (e as CustomEvent<Toast>).detail.text.includes(OUTDATED) ? 60_000 : 7000);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  if (!items.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[120] flex flex-col items-center gap-2 px-3 md:bottom-6" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="pointer-events-auto flex max-w-md items-start gap-3 rounded-lg bg-[#242424] px-4 py-2.5 text-sm text-white shadow-xl">
          <span className="flex-1">{t.text}</span>
          {t.action && <button type="button" onClick={() => { t.action!.run(); setItems((l) => l.filter((x) => x.id !== t.id)); }} className="shrink-0 font-semibold underline">{t.action.label}</button>}
          {t.text.includes(OUTDATED) && <button type="button" onClick={() => location.reload()} className="shrink-0 font-semibold underline">Recharger</button>}
          <button type="button" onClick={() => setItems((l) => l.filter((x) => x.id !== t.id))} className="rounded p-0.5 text-white/70 hover:text-white" aria-label="Fermer">
            <X size={14} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
