import { TeamBadge } from "@/components/ui";
import { IconLock } from "@/components/icons";

/** Tableau équipe → niveau d'accès (Aucun / Membre / Propriétaire), champs access_<teamId>. */
export function TeamAccessFields({ teams, current = {} }: { teams: { id: string; name: string; color: string; visibility: string }[]; current?: Record<string, "OWNER" | "MEMBER"> }) {
  return (
    <ul className="divide-y divide-line rounded-md border border-line">
      {teams.map((t) => (
        <li key={t.id} className="flex items-center gap-3 px-3 py-2">
          <TeamBadge id={t.id} name={t.name} color={t.color} size={28} />
          <label htmlFor={`access_${t.id}`} className="min-w-0 flex-1 truncate text-sm">
            {t.name} {t.visibility === "PRIVATE" && <IconLock width={12} height={12} className="inline text-muted" />}
          </label>
          <select id={`access_${t.id}`} name={`access_${t.id}`} defaultValue={current[t.id] ?? ""} className="input !w-auto shrink-0 py-1 text-sm">
            <option value="">Aucun accès</option>
            <option value="MEMBER">Membre</option>
            <option value="OWNER">Propriétaire</option>
          </select>
        </li>
      ))}
    </ul>
  );
}
