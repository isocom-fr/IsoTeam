import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { getTeamForUser, requireUser } from "@/lib/session";
import { formatBytes, timeAgo } from "@/lib/utils";
import { Avatar, FileIcon, PageSkeleton, TeamBadge } from "@/components/ui";
import { IconBack, IconHash, IconLock, IconPlus, IconSettings } from "@/components/icons";
import { JoinBanner } from "@/components/team-bits";

async function Overview({ params }: { params: Promise<{ team: string }> }) {
  const { team: slug } = await params;
  const user = await requireUser();
  const { team, membership } = await getTeamForUser(slug, user.id);
  const [channels, members, files] = await Promise.all([
    db.channel.findMany({
      where: { teamId: team.id },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      include: {
        _count: { select: { messages: true, files: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, include: { author: true } },
      },
    }),
    db.membership.findMany({ where: { teamId: team.id }, include: { user: true }, orderBy: [{ role: "asc" }, { joinedAt: "asc" }] }),
    db.file.findMany({ where: { teamId: team.id }, orderBy: { createdAt: "desc" }, take: 6, include: { uploader: true, channel: true } }),
  ]);
  const base = `/t/${team.slug}`;

  return (
    <>
      {!membership && <JoinBanner teamId={team.id} teamName={team.name} />}
      <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
        <Link href="/teams" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text md:hidden"><IconBack width={16} height={16} /> All teams</Link>
        <div className="flex flex-wrap items-start gap-4">
          <TeamBadge name={team.name} color={team.color} size={56} />
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-ink sm:text-3xl">
              {team.name} {team.visibility === "PRIVATE" && <IconLock width={18} height={18} className="text-muted" />}
            </h1>
            <p className="mt-1 max-w-2xl text-muted">{team.description || "No description yet."}</p>
          </div>
          {membership && (
            <Link href={`${base}/settings`} className="btn btn-outline"><IconSettings width={16} height={16} /> {membership.role === "OWNER" ? "Manage" : "Members"}</Link>
          )}
        </div>

        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-ink">Channels</h2>
              {membership && <Link href={`${base}/new-channel`} className="btn btn-ghost py-1 text-brand"><IconPlus width={16} height={16} /> Add</Link>}
            </div>
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
              {channels.map((c) => {
                const last = c.messages[0];
                return (
                  <li key={c.id}>
                    <Link href={`${base}/${c.slug}`} className="flex items-start gap-3 p-4 transition hover:bg-paper">
                      <span className="mt-0.5 rounded-md bg-brand-soft p-1.5 text-brand"><IconHash width={16} height={16} /></span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate font-semibold">{c.name}</p>
                          {last && <span className="shrink-0 text-xs text-muted">{timeAgo(last.createdAt)}</span>}
                        </div>
                        <p className="truncate text-sm text-muted">
                          {last ? <><span className="font-medium text-text/80">{last.author.name.split(" ")[0]}:</span> {last.body || "shared a file"}</> : c.description || "No posts yet."}
                        </p>
                        <p className="mt-1 text-xs text-muted">{c._count.messages} messages · {c._count.files} files</p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="space-y-6">
            <section>
              <h2 className="mb-3 font-display text-lg font-bold text-ink">Members <span className="text-sm font-normal text-muted">({members.length})</span></h2>
              <ul className="card divide-y divide-line">
                {members.slice(0, 8).map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar name={m.user.name} color={m.user.avatarColor} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{m.user.name}{m.userId === user.id && <span className="text-muted"> (you)</span>}</p>
                      <p className="truncate text-xs text-muted">{m.user.title}</p>
                    </div>
                    {m.role === "OWNER" && <span className="rounded-full bg-ember-soft px-2 py-0.5 text-[11px] font-semibold text-ember">Owner</span>}
                  </li>
                ))}
                {members.length > 8 && (
                  <li className="px-4 py-2.5 text-sm"><Link href={`${base}/settings`} className="text-brand hover:underline">See all {members.length} members</Link></li>
                )}
              </ul>
            </section>

            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-ink">Recent files</h2>
                <Link href={`${base}/files`} className="text-sm text-brand hover:underline">All files</Link>
              </div>
              {files.length === 0 ? (
                <p className="card p-4 text-sm text-muted">No files shared yet.</p>
              ) : (
                <ul className="card divide-y divide-line">
                  {files.map((f) => (
                    <li key={f.id}>
                      <Link href={`/files/${f.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-paper">
                        <FileIcon mime={f.mimeType} name={f.name} size={32} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{f.name}</p>
                          <p className="truncate text-xs text-muted">#{f.channel.name} · {f.uploader.name.split(" ")[0]} · {timeAgo(f.createdAt)} · {formatBytes(f.size)}</p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

export default function TeamPage({ params }: PageProps<"/t/[team]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview params={params} />
    </Suspense>
  );
}
