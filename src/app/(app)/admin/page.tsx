import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { Avatar, PageSkeleton } from "@/components/ui";
import { IconPlus, IconSearch } from "@/components/icons";

async function Users({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const statut = typeof sp.statut === "string" ? sp.statut : "tous";
  const users = await db.user.findMany({
    where: {
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { title: { contains: q, mode: "insensitive" } }] } : {}),
      ...(statut === "supprimes" ? { deletedAt: { not: null } } : { deletedAt: null }),
      ...(statut === "actifs" ? { active: true } : statut === "desactives" ? { active: false } : statut === "admins" ? { role: "ADMIN" } : {}),
    },
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: { memberships: { include: { team: { select: { name: true } } } } },
  });
  const filters = [["tous", "Tous"], ["actifs", "Actifs"], ["desactives", "Désactivés"], ["admins", "Administrateurs"], ["supprimes", "Supprimés"]] as const;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-8">
      <div className="flex flex-wrap items-center gap-2">
        <form className="relative min-w-0 flex-1 sm:max-w-sm" role="search">
          <IconSearch width={16} height={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input name="q" defaultValue={q} placeholder="Nom, e-mail ou fonction" aria-label="Rechercher un utilisateur" className="input !pl-9" />
          {statut !== "tous" && <input type="hidden" name="statut" value={statut} />}
        </form>
        <Link href="/admin/utilisateurs/nouveau" className="btn btn-primary ml-auto"><IconPlus width={16} height={16} /> Créer un utilisateur</Link>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {filters.map(([v, l]) => (
          <Link key={v} href={`/admin?statut=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`rounded-full border px-3 py-1 text-xs ${statut === v ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}>{l}</Link>
        ))}
      </div>
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-panel text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Utilisateur</th>
              <th className="hidden px-4 py-2.5 font-semibold md:table-cell">Fonction</th>
              <th className="hidden px-4 py-2.5 font-semibold lg:table-cell">Équipes</th>
              <th className="px-4 py-2.5 font-semibold">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.map((u) => (
              <tr key={u.id} className={`hover:bg-paper ${u.active ? "" : "opacity-60"}`}>
                <td className="px-4 py-2.5">
                  <Link href={`/admin/utilisateurs/${u.id}`} className="flex items-center gap-3">
                    <Avatar id={u.id} name={u.name} color={u.avatarColor} size={32} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-navy hover:underline">{u.name}</span>
                      <span className="block truncate text-xs text-muted">{u.deletedAt ? "Compte supprimé" : u.email}</span>
                    </span>
                  </Link>
                </td>
                <td className="hidden px-4 py-2.5 text-muted md:table-cell">{u.title ?? "-"}</td>
                <td className="hidden max-w-[22rem] px-4 py-2.5 text-xs text-muted lg:table-cell">
                  <span className="line-clamp-2">{u.memberships.length === 0 ? "Aucune" : u.memberships.map((m) => m.team.name).join(" · ")}</span>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {u.role === "ADMIN" && <span className="rounded-full bg-ember-soft px-2 py-0.5 text-xs font-semibold text-ember">Admin</span>}
                    {u.active ? <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">Actif</span> : <span className="rounded-full bg-paper px-2 py-0.5 text-xs text-muted">{u.deletedAt ? "Supprimé" : "Désactivé"}</span>}
                  </div>
                </td>
              </tr>
            ))}
            {users.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-muted">Aucun utilisateur ne correspond.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">{users.length} utilisateur(s)</p>
    </div>
  );
}

export default function Page(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Users {...props} />
    </Suspense>
  );
}
