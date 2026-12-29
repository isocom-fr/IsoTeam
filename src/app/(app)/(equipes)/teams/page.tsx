import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { joinTeam } from "@/lib/actions";
import { requireUser } from "@/lib/session";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { channelTotals, lastPosts } from "@/lib/channel-overview";
import { EmptyState, PageSkeleton, TeamBadge } from "@/components/ui";
import { IconLock, IconPlus } from "@/components/icons";
import { SubmitButton, SafeForm } from "@/components/client/forms";
import { LocalTime } from "@/components/client/misc";
import { PanelSkeleton, TeamsPanel } from "@/components/teams-panel";

export const metadata = { title: "Équipes" };

async function TeamsContent() {
  const user = await requireUser();
  const [mine, discover] = await Promise.all([
    db.team.findMany({
      where: { memberships: { some: { userId: user.id } } },
      orderBy: { name: "asc" },
      include: {
        memberships: { where: { user: { active: true } }, take: 5, orderBy: { joinedAt: "asc" }, include: { user: true } },
        // Seulement les canaux visibles : compteurs et heure d'activité ne trahissent pas un canal privé.
        channels: { where: channelVisibleWhere(user.id), select: { id: true } },
      },
    }),
    db.team.findMany({
      where: { visibility: "PUBLIC", memberships: { none: { userId: user.id } } },
      orderBy: { name: "asc" },
      include: { _count: { select: { memberships: true } } },
    }),
  ]);
  const channelIds = mine.flatMap((t) => t.channels.map((c) => c.id));
  const [lastBy, totals] = await Promise.all([lastPosts(channelIds), channelTotals(channelIds)]);

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy">Vos équipes</h1>
          <p className="mt-1 text-sm text-muted">Bonjour {user.name.split(" ")[0]}, voici les équipes dont vous faites partie.</p>
        </div>
        {user.role === "ADMIN" && <Link href="/teams/new" className="btn btn-primary"><IconPlus width={16} height={16} /> Créer une équipe</Link>}
      </div>

      {mine.length === 0 ? (
        <EmptyState title="Vous n’êtes dans aucune équipe" action={user.role === "ADMIN" ? <Link href="/teams/new" className="btn btn-primary">Créer une équipe</Link> : undefined}>
          {user.role === "ADMIN" ? "Créez-en une pour votre pôle, ou rejoignez une équipe publique ci-dessous." : "Rejoignez une équipe publique ci-dessous, ou demandez à un administrateur de vous donner accès à celle de votre pôle."}
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {mine.map((t) => {
            const last = t.channels.flatMap((c) => lastBy.get(c.id) ?? []).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
            const files = t.channels.reduce((n, c) => n + (totals.files.get(c.id) ?? 0), 0);
            return (
              <li key={t.id}>
                <Link href={`/t/${t.slug}`} className="card group flex h-full flex-col p-4 transition hover:border-navy/30 hover:shadow-md">
                  <div className="flex items-start gap-3">
                    <TeamBadge id={t.id} name={t.name} color={t.color} size={44} />
                    <div className="min-w-0 flex-1">
                      <h2 className="flex items-center gap-1.5 truncate font-display text-[15px] font-semibold text-text group-hover:text-navy">
                        <span className="truncate">{t.name}</span>
                        {t.visibility === "PRIVATE" && <IconLock width={13} height={13} className="shrink-0 text-muted" />}
                      </h2>
                      <p className="line-clamp-2 text-[13px] text-muted">{t.description || "Pas encore de description."}</p>
                    </div>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-xs text-muted">
                    <div className="flex -space-x-1.5">
                      {t.memberships.map((m) => (
                        <span key={m.id} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-white" style={{ background: m.user.avatarColor }} title={m.user.name}>
                          {m.user.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
                        </span>
                      ))}
                    </div>
                    <span className="text-right">
                      {t.channels.length} {t.channels.length > 1 ? "canaux" : "canal"} · {files} fichier{files > 1 ? "s" : ""}
                      {last && <span className="block">Activité : <LocalTime iso={last.createdAt.toISOString()} mode="list" /></span>}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {discover.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-lg font-bold text-navy">Équipes publiques à rejoindre</h2>
          <p className="mb-3 text-sm text-muted">Tout le monde chez Isocom peut les rejoindre.</p>
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
            {discover.map((t) => (
              <li key={t.id} className="flex items-center gap-3 p-3.5">
                <TeamBadge id={t.id} name={t.name} color={t.color} size={36} />
                <Link href={`/t/${t.slug}`} className="min-w-0 flex-1">
                  <p className="truncate font-semibold hover:text-navy">{t.name}</p>
                  <p className="truncate text-[13px] text-muted">{t.description} · {t._count.memberships} {t._count.memberships > 1 ? "membres" : "membre"}</p>
                </Link>
                <SafeForm action={joinTeam.bind(null, t.id)}>
                  <SubmitButton className="btn btn-outline" pendingText="…">Rejoindre</SubmitButton>
                </SafeForm>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * Téléphone : équipes dépliées avec leurs canaux (comme Teams mobile) ; la boussole (« Parcourir ») affiche les
 * cartes et les équipes publiques à rejoindre. Ordinateur : les cartes (l'arborescence est dans la colonne de gauche).
 */
export default async function TeamsPage({ searchParams }: { searchParams: Promise<{ parcourir?: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TeamsSwitch searchParams={searchParams} />
    </Suspense>
  );
}

async function TeamsSwitch({ searchParams }: { searchParams: Promise<{ parcourir?: string }> }) {
  const browse = (await searchParams).parcourir === "1";
  return (
    <>
      {!browse && (
        <div className="flex min-h-0 flex-1 flex-col bg-panel md:hidden">
          <Suspense fallback={<PanelSkeleton />}>
            <TeamsPanel />
          </Suspense>
        </div>
      )}
      <div className={browse ? "" : "hidden md:block"}>
        <TeamsContent />
      </div>
    </>
  );
}
