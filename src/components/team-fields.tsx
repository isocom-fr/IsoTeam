"use client";

import { useState } from "react";

export function TeamFields({ defaults }: { defaults?: { name?: string; description?: string | null; visibility?: string } }) {
  const [visibility, setVisibility] = useState(defaults?.visibility ?? "PUBLIC");
  return (
    <>
      <div>
        <label className="label" htmlFor="name">Nom de l’équipe</label>
        <input className="input" id="name" name="name" required maxLength={50} defaultValue={defaults?.name} placeholder="ex. Pôle Badges" />
      </div>
      <div>
        <label className="label" htmlFor="description">À quoi sert cette équipe ?</label>
        <textarea className="input min-h-20" id="description" name="description" maxLength={200} defaultValue={defaults?.description ?? ""} placeholder="Une phrase pour que chacun sache qu’il est au bon endroit." />
      </div>
      <fieldset>
        <legend className="label">Qui peut rejoindre l’équipe</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ["PUBLIC", "Publique", "Tout le monde chez Isocom peut la trouver, la rejoindre, et lire ses publications et ses fichiers sans la rejoindre."],
            ["PRIVATE", "Privée", "Seules les personnes ajoutées par un propriétaire."],
          ].map(([v, t, d]) => (
            <label key={v} className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft/50">
              <input type="radio" name="visibility" value={v} checked={visibility === v} onChange={() => setVisibility(v)} className="mt-1 accent-[#1e304f]" />
              <span>
                <span className="block text-sm font-semibold">{t}</span>
                <span className="block text-xs text-muted">{d}</span>
              </span>
            </label>
          ))}
        </div>
        {defaults?.visibility === "PRIVATE" && visibility === "PUBLIC" && (
          <label className="mt-2 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <input type="checkbox" name="confirmPublic" required className="mt-0.5 size-4" />
            <span>Je comprends que tout l’historique de cette équipe (publications, réponses et fichiers des canaux non privés) devient aussitôt lisible par tout le monde.</span>
          </label>
        )}
      </fieldset>
    </>
  );
}

