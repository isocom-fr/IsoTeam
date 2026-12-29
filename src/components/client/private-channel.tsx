"use client";

import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { Lock } from "lucide-react";
import { removeChannelMember, setChannelMemberRole, leaveChannel } from "@/lib/actions";
import { errorText } from "@/lib/user-error";

type Person = { id: string; name: string; title: string | null };

/** Choix « Standard / Privé » et membres du canal privé, dans « Nouveau canal » (lot C6). */
export function ChannelVisibilityFields({ canPrivate, people, meId }: { canPrivate: boolean; people: Person[]; meId: string }) {
  const [priv, setPriv] = useState(false);
  const [q, setQ] = useState("");
  // Toutes les personnes restent dans le formulaire ; le filtre masque seulement (audit du 23/12/2026).
  const others = people.filter((p) => p.id !== meId);
  const matchQ = (name: string) => name.toLowerCase().includes(q.toLowerCase());
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  return (
    <fieldset className="space-y-2">
      <legend className="label">Confidentialité</legend>
      <label className="flex items-start gap-2 text-sm">
        <input type="radio" name="visibility" value="standard" checked={!priv} onChange={() => setPriv(false)} className="mt-1" />
        <span><span className="font-medium">Standard</span><span className="block text-xs text-muted">Tous les membres de l’équipe y ont accès.</span></span>
      </label>
      <label className={`flex items-start gap-2 text-sm ${canPrivate ? "" : "opacity-50"}`}>
        <input type="radio" name="visibility" value="private" checked={priv} disabled={!canPrivate} onChange={() => setPriv(true)} className="mt-1" />
        <span>
          <span className="flex items-center gap-1 font-medium"><Lock size={13} aria-hidden /> Privé</span>
          <span className="block text-xs text-muted">{canPrivate ? "Seules les personnes choisies le voient, dans la liste comme dans la recherche." : "Réservé aux propriétaires de l’équipe."}</span>
        </span>
      </label>
      {priv && (
        <div className="space-y-2 rounded-md border border-line p-3">
          <p className="text-xs font-semibold">Membres du canal (vous en êtes propriétaire)</p>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrer les membres de l’équipe" className="input h-8 text-sm" aria-label="Filtrer les membres de l’équipe" />
          <ul className="max-h-52 space-y-1 overflow-y-auto">
            {others.map((p) => (
              <li key={p.id} hidden={!matchQ(p.name)}>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="members"
                    value={p.id}
                    checked={picked.has(p.id)}
                    onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })}
                  />{" "}
                  {p.name}
                  {p.title && <span className="truncate text-xs text-muted">· {p.title}</span>}
                </label>
              </li>
            ))}
          </ul>
          {picked.size > 0 && <p className="text-xs text-muted">{picked.size} membre{picked.size > 1 ? "s" : ""} choisi{picked.size > 1 ? "s" : ""}, en plus de vous</p>}
        </div>
      )}
    </fieldset>
  );
}

/** Ligne d'un membre du canal privé : rôle et retrait (propriétaires du canal). */
export function ChannelMemberRow({ channelId, person, role, canManage, isMe }: { channelId: string; person: Person; role: string; canManage: boolean; isMe: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<unknown>) => start(async () => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e, "Action impossible."));
    }
  });
  return (
    <li className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
      <span className="min-w-0 flex-1 truncate">{person.name}{isMe ? " (vous)" : ""}{person.title ? <span className="text-xs text-muted"> · {person.title}</span> : null}</span>
      <span className="text-xs text-muted">{role === "owner" ? "Propriétaire" : "Membre"}</span>
      {canManage && !isMe && (
        <>
          <button type="button" disabled={pending} onClick={() => run(() => setChannelMemberRole(channelId, person.id, role === "owner" ? "member" : "owner"))} className="text-xs text-navy hover:underline">
            {role === "owner" ? "Rendre membre" : "Rendre propriétaire"}
          </button>
          <button type="button" disabled={pending} onClick={() => { if (window.confirm(`Retirer ${person.name} du canal ?`)) run(() => removeChannelMember(channelId, person.id)); }} className="text-xs text-red-700 hover:underline">
            Retirer
          </button>
        </>
      )}
      {isMe && (
        <button type="button" disabled={pending} onClick={() => { if (window.confirm("Quitter ce canal privé ?")) run(() => leaveChannel(channelId)); }} className="text-xs text-red-700 hover:underline">
          Quitter le canal
        </button>
      )}
      {error && <span role="alert" className="w-full text-xs text-red-700">{error}</span>}
    </li>
  );
}
