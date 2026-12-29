"use client";

import { useEffect, type RefObject } from "react";

const MAX_AGE = 5 * 60_000;
type Saved = { at: number; fields: [string, string | boolean][] };

/**
 * Saisie gardée si la page se recharge toute seule (audit du 28/12/2026) : après une mise en ligne d'IsoTeams, un onglet
 * ouvert se recharge et perdait le formulaire en cours. Gardée dans l'onglet, 5 minutes, jamais les mots de passe.
 */
export function useFormMemory(ref: RefObject<HTMLFormElement | null>, id: string | undefined) {
  useEffect(() => {
    const form = ref.current;
    if (!form || !id) return;
    const key = `isoteams:form:${id}`;
    const fields = () => [...form.elements].filter((el): el is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement => (el instanceof HTMLInputElement && !["password", "file", "hidden", "submit"].includes(el.type)) || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement);
    const name = (el: Element) => `${(el as HTMLInputElement).name || el.id}|${el instanceof HTMLInputElement && /radio|checkbox/.test(el.type) ? el.value : ""}`;
    const restore = () => {
      try {
        const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as Saved | null;
        sessionStorage.removeItem(key);
        if (!saved || Date.now() - saved.at > MAX_AGE) return;
        const apply = () => {
          for (const [n, v] of saved.fields) {
            const el = fields().find((x) => name(x) === n);
            if (!el) continue;
            if (typeof v === "boolean") {
              if ((el as HTMLInputElement).checked !== v) (el as HTMLInputElement).click();
            } else if (el.value !== v) {
              // Valeur posée par le navigateur puis signalée : fonctionne aussi pour les champs gérés par React.
              const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
              Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(el, v);
              el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
            }
          }
        };
        apply();
        setTimeout(apply, 100); // champs apparus après le premier passage (motif « Autre »)
      } catch {
        /* stockage indisponible */
      }
    };
    let dirty = false;
    const onInput = () => (dirty = true);
    const onSubmit = () => (dirty = false);
    const save = () => {
      if (!dirty) return;
      try {
        sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), fields: fields().map((el) => [name(el), el instanceof HTMLInputElement && /radio|checkbox/.test(el.type) ? el.checked : el.value]) } satisfies Saved));
      } catch {
        /* stockage plein ou indisponible */
      }
    };
    restore();
    form.addEventListener("input", onInput);
    form.addEventListener("submit", onSubmit);
    window.addEventListener("pagehide", save);
    return () => {
      form.removeEventListener("input", onInput);
      form.removeEventListener("submit", onSubmit);
      window.removeEventListener("pagehide", save);
    };
  }, [ref, id]);
}
