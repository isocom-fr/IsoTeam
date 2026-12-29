import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { PageSkeleton, TeamBadge } from "@/components/ui";
import { IconLock } from "@/components/icons";

async function Teams() {
  await requireAdmin();
  const teams = await db.team.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { memberships: true, channels: true } }, memberships: { where: { role: "OWNER" }, include: { user: { select: { name: true } } } } },
  });
  return (
    <div className="mx-auto max-w-5xl space-y-3 p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Toutes les équipes, y compris les équipes privées dont vous n’êtes pas membre. Seuls les administrateurs peuvent en créer.</p>
        <Link href="/teams/new" className="btn btn-primary">Créer une équipe</Link>
      </div>
      <ul className="card divide-y divide-line">
        {teams.map((t) => (
          <li key={t.id}>
            <Link href={`/admin/equipes/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper">
              <TeamBadge id={t.id} name={t.name} color={t.color} size={36} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 font-semibold text-navy">
                  <span className="truncate">{t.name}</span>
                  {t.visibility === "PRIVATE" && <IconLock width={13} height={13} className="shrink-0 text-muted" />}
                </span>
                <span className="block truncate text-xs text-muted">
                  {t._count.memberships} membre{t._count.memberships > 1 ? "s" : ""} · {t._count.channels} {t._count.channels > 1 ? "canaux" : "canal"} · {t.memberships.length > 1 ? "Propriétaires" : "Propriétaire"} : {t.memberships.map((m) => m.user.name).join(", ") || "aucun"}
                </span>
              </span>
              <span className="shrink-0 text-sm text-navy">Gérer ›</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Teams />
    </Suspense>
  );
}
