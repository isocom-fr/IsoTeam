import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { Skeleton, TeamBadge } from "@/components/ui";
import { IconAt, IconCompass, IconLock, IconMore, IconPlus, IconThread } from "@/components/icons";
import { ChannelLink } from "@/components/client/nav";
import { LocalTime } from "@/components/client/misc";

async function TeamsPanel() {
  const user = await requireUser();
  const teams = await db.team.findMany({
    where: { memberships: { some: { userId: user.id } } },
    orderBy: { name: "asc" },
    include: { channels: { orderBy: [{ isDefault: "desc" }, { name: "asc" }] } },
  });
  const last = await db.message.groupBy({
    by: ["channelId"],
    where: { channel: { teamId: { in: teams.map((t) => t.id) } }, deletedAt: null },
    _max: { createdAt: true },
  });
  const lastBy = new Map(last.map((l) => [l.channelId, l._max.createdAt]));

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <h1 className="font-display text-lg font-bold text-navy">Équipes</h1>
        <div className="flex items-center gap-0.5">
          <Link href="/teams" className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text" title="Parcourir les équipes" aria-label="Parcourir les équipes">
            <IconCompass width={18} height={18} />
          </Link>
          {user.role === "ADMIN" && (
            <Link href="/teams/new" className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text" title="Créer une équipe" aria-label="Créer une équipe">
              <IconPlus width={18} height={18} />
            </Link>
          )}
        </div>
      </div>
      <nav className="scrollbar-thin flex-1 overflow-y-auto px-2 pb-4" aria-label="Équipes et canaux">
        <details open className="group/sec mb-2">
          <summary className="flex cursor-pointer list-none items-center gap-1 px-2 py-1.5 text-[13px] text-muted hover:text-text [&::-webkit-details-marker]:hidden">
            <span className="inline-block transition group-open/sec:rotate-90">›</span> Vues rapides
          </summary>
          <ChannelLink href="/activite?filtre=mentions"><IconAt width={17} height={17} className="text-muted" /> Mentions</ChannelLink>
          <ChannelLink href="/activite?filtre=reponses"><IconThread width={17} height={17} className="text-muted" /> Réponses à mes messages</ChannelLink>
        </details>

        <details open className="group/sec">
          <summary className="flex cursor-pointer list-none items-center gap-1 px-2 py-1.5 text-[13px] text-muted hover:text-text [&::-webkit-details-marker]:hidden">
            <span className="inline-block transition group-open/sec:rotate-90">›</span> Équipes et canaux
          </summary>
          {teams.length === 0 && (
            <p className="px-3 py-2 text-sm text-muted">
              Aucune équipe. <Link className="text-navy underline" href="/teams">Parcourir les équipes</Link>
            </p>
          )}
          {teams.map((t) => (
            <details key={t.id} open className="group/team mb-1">
              <summary className="group/sum flex cursor-pointer list-none items-center gap-2 rounded-md px-2 py-1.5 hover:bg-black/[0.04] [&::-webkit-details-marker]:hidden">
                <span className="w-2 text-[11px] text-muted transition group-open/team:rotate-90">›</span>
                <TeamBadge name={t.name} color={t.color} size={24} />
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold uppercase tracking-wide text-text/90">{t.name}</span>
                {t.visibility === "PRIVATE" && <IconLock width={13} height={13} className="shrink-0 text-muted" />}
                <Link
                  href={`/t/${t.slug}`}
                  className="rounded p-0.5 text-muted opacity-0 hover:bg-black/5 hover:text-text group-hover/sum:opacity-100 focus:opacity-100"
                  aria-label={`Ouvrir l’équipe ${t.name}`}
                  title="Vue d’ensemble, membres et fichiers"
                >
                  <IconMore width={16} height={16} />
                </Link>
              </summary>
              <div className="ml-[26px] space-y-px">
                {t.channels.map((c) => {
                  const at = lastBy.get(c.id);
                  return (
                    <ChannelLink key={c.id} href={`/t/${t.slug}/${c.slug}`}>
                      <span className="min-w-0 flex-1 truncate">{c.isDefault ? "Général" : c.name}</span>
                      {at && <span className="shrink-0 text-[11.5px] font-normal text-muted"><LocalTime iso={at.toISOString()} mode="list" /></span>}
                    </ChannelLink>
                  );
                })}
              </div>
            </details>
          ))}
        </details>
      </nav>
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div className="space-y-3 p-4">
      <Skeleton className="h-6 w-24" />
      {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-5 w-full" />)}
    </div>
  );
}

export default function EquipesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="hidden w-[300px] shrink-0 border-r border-line bg-panel md:block">
        <Suspense fallback={<PanelSkeleton />}>
          <TeamsPanel />
        </Suspense>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col overflow-y-auto">{children}</section>
    </div>
  );
}
