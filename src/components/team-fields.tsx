export function TeamFields({ defaults }: { defaults?: { name?: string; description?: string | null; visibility?: string } }) {
  return (
    <>
      <div>
        <label className="label" htmlFor="name">Team name</label>
        <input className="input" id="name" name="name" required maxLength={50} defaultValue={defaults?.name} placeholder="e.g. Northwind Studio" />
      </div>
      <div>
        <label className="label" htmlFor="description">What is this team for?</label>
        <textarea className="input min-h-20" id="description" name="description" maxLength={200} defaultValue={defaults?.description ?? ""} placeholder="A sentence so people know they're in the right place." />
      </div>
      <fieldset>
        <legend className="label">Who can join</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ["PUBLIC", "Public", "Anyone in IsoTeams can find and join."],
            ["PRIVATE", "Private", "Only people an owner adds."],
          ].map(([v, t, d]) => (
            <label key={v} className="flex cursor-pointer gap-3 rounded-lg border border-line p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft/50">
              <input type="radio" name="visibility" value={v} defaultChecked={(defaults?.visibility ?? "PUBLIC") === v} className="mt-1 accent-[#0e5e5a]" />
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

