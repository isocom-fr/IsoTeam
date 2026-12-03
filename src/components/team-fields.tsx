export function TeamFields({ defaults }: { defaults?: { name?: string; description?: string | null; visibility?: string } }) {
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
            ["PUBLIC", "Publique", "Tout le monde chez Isocom peut la trouver et la rejoindre."],
            ["PRIVATE", "Privée", "Seules les personnes ajoutées par un propriétaire."],
          ].map(([v, t, d]) => (
            <label key={v} className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft/50">
              <input type="radio" name="visibility" value={v} defaultChecked={(defaults?.visibility ?? "PUBLIC") === v} className="mt-1 accent-[#1e3151]" />
              <span>
                <span className="block text-sm font-semibold">{t}</span>
                <span className="block text-xs text-muted">{d}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

