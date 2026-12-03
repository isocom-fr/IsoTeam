import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { joinTeam } from "@/lib/actions";
import { requireUser } from "@/lib/session";
import { timeAgo } from "@/lib/utils";
import { EmptyState, PageSkeleton, TeamBadge } from "@/components/ui";
import { IconLock, IconPlus } from "@/components/icons";
import { SubmitButton } from "@/components/client/forms";

export const metadata = { title: "Teams" };

async function TeamsContent() {
  const user = await requireUser();
  const [mine, discover] = await Promise.all([
    db.team.findMany({
      where: { memberships: { some: { userId: user.id } } },
      orderBy: { name: "asc" },
      include: {
        _count: { select: { memberships: true, channels: true, files: true } },
        memberships: { take: 5, orderBy: { joinedAt: "asc" }, include: { user: true } },
        channels: { select: { messages: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } } },
      },
    }),
    db.team.findMany({
      where: { visibility: "PUBLIC", memberships: { none: { userId: user.id } } },
      orderBy: { name: "asc" },
      include: { _count: { select: { memberships: true } } },
    }),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink">Your teams</h1>
          <p className="mt-1 text-sm text-muted">Hi {user.name.split(" ")[0]}, here&apos;s everywhere you belong.</p>
        </div>
        <Link href="/teams/new" className="btn btn-primary"><IconPlus width={16} height={16} /> New team</Link>
      </div>

      {mine.length === 0 ? (
        <EmptyState title="You're not in a team yet" action={<Link href="/teams/new" className="btn btn-primary">Create a team</Link>}>
          Start one for your group, or join a public team below.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {mine.map((t) => {
            const last = t.channels.flatMap((c) => c.messages).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
            return (
              <li key={t.id}>
                <Link href={`/t/${t.slug}`} className="card group flex h-full flex-col p-5 transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-md">
                  <div className="flex items-start gap-3">
                    <TeamBadge name={t.name} color={t.color} size={44} />
                    <div className="min-w-0 flex-1">
                      <h2 className="flex items-center gap-1.5 truncate font-display text-lg font-semibold text-ink group-hover:text-brand">
                        {t.name}
                        {t.visibility === "PRIVATE" && <IconLock width={14} height={14} className="text-muted" />}
                      </h2>
                      <p className="line-clamp-2 text-sm text-muted">{t.description || "No description yet."}</p>
                    </div>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-5 text-xs text-muted">
                    <div className="flex -space-x-1.5">
                      {t.memberships.map((m) => (
                        <span key={m.id} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-white" style={{ background: m.user.avatarColor }} title={m.user.name}>
                          {m.user.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
                        </span>
                      ))}
                    </div>
                    <span className="text-right">
                      {t._count.channels} channels · {t._count.files} files
                      {last && <span className="block">Active {timeAgo(last.createdAt)}</span>}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {discover.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-xl font-bold text-ink">Discover public teams</h2>
          <p className="mb-4 text-sm text-muted">Anyone in IsoTeams can join these.</p>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
            {discover.map((t) => (
              <li key={t.id} className="flex items-center gap-3 p-4">
                <TeamBadge name={t.name} color={t.color} size={38} />
                <Link href={`/t/${t.slug}`} className="min-w-0 flex-1">
                  <p className="truncate font-semibold hover:text-brand">{t.name}</p>
                  <p className="truncate text-sm text-muted">{t.description} · {t._count.memberships} {t._count.memberships === 1 ? "member" : "members"}</p>
                </Link>
                <form action={joinTeam.bind(null, t.id)}>
                  <SubmitButton className="btn btn-outline" pendingText="Joining…">Join</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function TeamsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TeamsContent />
    </Suspense>
  );
}
