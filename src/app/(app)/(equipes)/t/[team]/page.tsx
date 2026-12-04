import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { getTeamForUser, requireUser } from "@/lib/session";
import { formatBytes } from "@/lib/utils";
import { Avatar, FileIcon, PageSkeleton, TeamBadge } from "@/components/ui";
import { IconBack, IconChat, IconFiles, IconLock, IconPlus, IconSettings } from "@/components/icons";
import { JoinBanner } from "@/components/team-bits";
import { channelLabel } from "@/components/channel-header";
import { LocalTime } from "@/components/client/misc";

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
        messages: { where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 1, include: { author: true } },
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
        <Link href="/teams" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-text md:hidden"><IconBack width={16} height={16} /> Équipes</Link>
        <div className="flex flex-wrap items-start gap-4">
          <TeamBadge name={team.name} color={team.color} size={56} />
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-2 font-display text-xl font-bold text-navy sm:text-2xl">
              {team.name} {team.visibility === "PRIVATE" && <IconLock width={16} height={16} className="text-muted" />}
            </h1>
            <p className="mt-1 max-w-2xl text-muted">{team.description || "Pas encore de description."}</p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <Link href={`${base}/files`} className="btn btn-outline"><IconFiles width={16} height={16} /> Fichiers</Link>
            {membership && (
              <Link href={`${base}/settings`} className="btn btn-outline"><IconSettings width={16} height={16} /> {membership.role === "OWNER" ? "Gérer" : "Membres"}</Link>
            )}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-navy">Canaux</h2>
              {membership && <Link href={`${base}/new-channel`} className="btn btn-ghost py-1 text-navy"><IconPlus width={16} height={16} /> Ajouter un canal</Link>}
            </div>
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
              {channels.map((c) => {
                const last = c.messages[0];
                return (
                  <li key={c.id}>
                    <Link href={`${base}/${c.slug}`} className="flex items-start gap-3 p-3.5 transition hover:bg-paper">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate font-semibold">{channelLabel(c)}</p>
                          {last && <span className="shrink-0 text-xs text-muted"><LocalTime iso={last.createdAt.toISOString()} mode="list" /></span>}
                        </div>
                        <p className="truncate text-[13px] text-muted">
                          {last ? <><span className="font-medium text-text/80">{last.author.name.split(" ")[0]} :</span> {last.subject || last.body || "a partagé un fichier"}</> : c.description || "Aucune publication."}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">{c._count.messages} messages · {c._count.files} fichiers</p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="space-y-6">
            <section>
              <h2 className="mb-2 font-display text-base font-semibold text-navy">Membres <span className="text-sm font-normal text-muted">({members.length})</span></h2>
              <ul className="card divide-y divide-line">
                {members.slice(0, 8).map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar name={m.user.name} color={m.user.avatarColor} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{m.user.name}{m.userId === user.id && <span className="text-muted"> (vous)</span>}</p>
                      <p className="truncate text-xs text-muted">{m.user.title}</p>
                    </div>
                    {m.role === "OWNER" && <span className="rounded-full bg-coral-50 px-2 py-0.5 text-[11px] font-semibold text-coral-700">Propriétaire</span>}
                    {m.userId !== user.id && (
                      <Link href={`/conversations/new?avec=${m.userId}`} className="rounded p-1 text-muted hover:bg-black/5 hover:text-navy" aria-label={`Envoyer un message à ${m.user.name}`} title="Envoyer un message">
                        <IconChat width={17} height={17} />
                      </Link>
                    )}
                  </li>
                ))}
                {members.length > 8 && (
                  <li className="px-4 py-2.5 text-sm"><Link href={`${base}/settings`} className="text-navy hover:underline">Voir les {members.length} membres</Link></li>
                )}
              </ul>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-navy">Fichiers récents</h2>
                <Link href={`${base}/files`} className="text-sm text-navy hover:underline">Tous les fichiers</Link>
              </div>
              {files.length === 0 ? (
                <p className="card p-4 text-sm text-muted">Aucun fichier partagé pour l’instant.</p>
              ) : (
                <ul className="card divide-y divide-line">
                  {files.map((f) => (
                    <li key={f.id}>
                      <Link href={`/files/${f.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-paper">
                        <FileIcon mime={f.mimeType} name={f.name} size={32} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{f.name}</p>
                          <p className="truncate text-xs text-muted">{channelLabel(f.channel)} · {f.uploader.name.split(" ")[0]} · <LocalTime iso={f.createdAt.toISOString()} mode="list" /> · {formatBytes(f.size)}</p>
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
