"use client";

import { useActionState, useState } from "react";
import { adminAddTeamMembers } from "@/lib/admin-actions";
import { PeoplePicker, type Person } from "@/components/client/chat";

/** Champ mot de passe provisoire avec génération aléatoire et affichage en clair. */
export function PasswordField({ name = "password", id = "password", required = true }: { name?: string; id?: string; required?: boolean }) {
  const [value, setValue] = useState("");
  function generate() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    const bytes = crypto.getRandomValues(new Uint32Array(12));
    setValue(Array.from(bytes, (b) => chars[b % chars.length]).join(""));
  }
  return (
    <div className="flex gap-2">
      <input className="input font-mono" id={id} name={name} type="text" autoComplete="new-password" minLength={8} required={required} value={value} onChange={(e) => setValue(e.target.value)} />
      <button type="button" onClick={generate} className="btn btn-outline shrink-0">Générer</button>
    </div>
  );
}

export function AddTeamMembersForm({ teamId, people }: { teamId: string; people: Person[] }) {
  const [selected, setSelected] = useState<Person[]>([]);
  const [state, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof adminAddTeamMembers>>, fd: FormData) => {
    const res = await adminAddTeamMembers(teamId, prev, fd);
    if (res?.ok) setSelected([]);
    return res;
  }, undefined);
  return (
    <form action={action} className="space-y-2">
      <PeoplePicker people={people} selected={selected} setSelected={setSelected} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-muted" htmlFor="add-role">Rôle</label>
        <select id="add-role" name="role" className="input !w-auto py-1.5">
          <option value="MEMBER">Membre</option>
          <option value="OWNER">Propriétaire</option>
        </select>
        <button className="btn btn-primary ml-auto" disabled={pending || selected.length === 0}>Ajouter à l’équipe</button>
      </div>
      {state?.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-md bg-brand-soft px-3 py-2 text-sm text-brand">{state.ok}</p>}
    </form>
  );
}

/** Sélecteur de rôle d'équipe qui s'enregistre dès qu'on change la valeur. */
export function RoleSelect({ action, value, label }: { action: (role: "OWNER" | "MEMBER" | "NONE") => Promise<void>; value: "OWNER" | "MEMBER"; label: string }) {
  const [pending, setPending] = useState(false);
  return (
    <select
      aria-label={label}
      defaultValue={value}
      disabled={pending}
      className="input !w-auto shrink-0 py-1 text-sm"
      onChange={async (e) => {
        const v = e.target.value as "OWNER" | "MEMBER" | "NONE";
        if (v === "NONE" && !confirm("Retirer l’accès à cette équipe ?")) { e.target.value = value; return; }
        setPending(true);
        try { await action(v); } catch (err) { alert(err instanceof Error ? err.message : "Erreur"); e.target.value = value; }
        setPending(false);
      }}
    >
      <option value="MEMBER">Membre</option>
      <option value="OWNER">Propriétaire</option>
      <option value="NONE">Retirer l’accès</option>
    </select>
  );
}
