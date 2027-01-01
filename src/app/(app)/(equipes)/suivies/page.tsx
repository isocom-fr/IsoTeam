import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { requireUser } from "@/lib/session";
import { plainText } from "@/lib/emojis";
import { EmptyState, PageSkeleton, TeamBadge } from "@/components/ui";
import { LocalTime } from "@/components/client/misc";
import { ThreadView } from "@/components/thread-view";

export const metadata = { title: "Discussions suivies" };

const DAYS = 60;

/**
 * Discussions suivies (lot D4) : fils de canal que je suis d'après mes réglages (démarrés, auxquels j'ai répondu,
 * où l'on m'a mentionné), sauf ceux que j'ai cessé de suivre. Filtre « Non lus » ; le fil choisi s'ouvre à droite.
 */
async function Followed({ searchParams }: PageProps<"/suivies">) {
  const sp = await searchParams;
  const user = await requireUser();
  const unreadOnly = sp.filtre === "non-lus";
  const fil = typeof sp.fil === "string" && /^[a-z0-9]{6,40}$/.test(sp.fil) ? sp.fil : null;
  const now = new Date();
  const since = new Date(now.getTime() - DAYS * 86400_000);
  const teamIds = (await db.membership.findMany({ where: { userId: user.id }, select: { teamId: true } })).map((m) => m.teamId);
  const mention = { body: { contains: `@${user.name}`, mode: "insensitive" as const } };
  const or = [
    // « Suivre la conversation » demandé explicitement (lot F).
    { threadFollows: { some: { userId: user.id } } },
    ...(user.followStarted ? [{ authorId: user.id }] : []),
    ...(user.followReplied ? [{ replies: { some: { authorId: user.id, deletedAt: null } } }] : []),
    ...(user.followMentioned ? [mention, { replies: { some: { ...mention, deletedAt: null } } }] : []),
  ];
  const [roots, states] = await Promise.all([
    or.length
      ? db.message.findMany({
          where: {
            parentId: null,
            deletedAt: null,
            channel: { teamId: { in: teamIds }, ...channelVisibleWhere(user.id) },
            lastActivityAt: { gte: since },
            replies: { some: { deletedAt: null } },
            threadMutes: { none: { userId: user.id } },
            OR: or,
          },
          orderBy: { lastActivityAt: "desc" },
          take: 60,
          select: {
            id: true,
            subject: true,
            headline: true,
            body: true,
            lastActivityAt: true,
            channelId: true,
            channel: { select: { name: true, isDefault: true, slug: true, team: { select: { id: true, name: true, color: true, slug: true } } } },
            replies: { where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { body: true, createdAt: true, authorId: true, author: { select: { name: true } } } },
          },
        })
      : Promise.resolve([]),
    db.channelState.findMany({ where: { userId: user.id }, select: { channelId: true, lastReadAt: true } }),
  ]);
  // Nombre de réponses des fils affichés seulement (un `_count` dans la requête comptait celles de tout l'historique).
  const replyCounts = roots.length ? await db.message.groupBy({ by: ["parentId"], where: { parentId: { in: roots.map((r) => r.id) }, deletedAt: null }, _count: { _all: true } }) : [];
  const repliesOf = new Map(replyCounts.map((c) => [c.parentId, c._count._all]));
  const readAt = new Map(states.map((s) => [s.channelId, s.lastReadAt]));
  const rows = roots.map((r) => {
    const last = r.replies[0];
    const read = readAt.get(r.channelId);
    return { ...r, _count: { replies: repliesOf.get(r.id) ?? 0 }, last, unread: !!last && last.authorId !== user.id && (!read || last.createdAt > read) };
  });
  const shown = unreadOnly ? rows.filter((r) => r.unread) : rows;
  const href = (p: { filtre?: string | null; fil?: string | null }) => {
    const f = p.filtre === undefined ? (unreadOnly ? "non-lus" : null) : p.filtre;
    const t = p.fil === undefined ? fil : p.fil;
    return `/suivies?${new URLSearchParams({ ...(f ? { filtre: f } : {}), ...(t ? { fil: t } : {}) })}`;
  };
  return (
    <div className="flex min-h-0 flex-1">
      <aside className={`${fil ? "hidden lg:flex" : "flex"} w-full shrink-0 flex-col border-r border-line bg-panel lg:w-[400px]`}>
        <div className="px-4 pb-2 pt-4">
          <h1 className="screen-title">Discussions suivies</h1>
          <div className="mt-3 flex gap-1.5">
            <Link href={href({ filtre: null })} className={`rounded-full border px-3 py-1 text-xs ${!unreadOnly ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}>Toutes</Link>
            <Link href={href({ filtre: "non-lus" })} className={`rounded-full border px-3 py-1 text-xs ${unreadOnly ? "border-navy bg-navy text-white" : "border-line bg-white hover:bg-paper"}`}>Non lus</Link>
          </div>
        </div>
        <ul className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {shown.length === 0 && (
            <li className="p-4">
              <EmptyState title={unreadOnly ? "Tout est lu" : "Aucune discussion suivie"}>
                Les fils que vous avez démarrés, auxquels vous avez répondu ou où l’on vous a mentionné ({DAYS} derniers jours) apparaissent ici. Réglage dans Mon compte › Conversations et canaux.
              </EmptyState>
            </li>
          )}
          {shown.map((r) => (
            <li key={r.id}>
              <Link href={href({ fil: r.id })} className={`mb-1 flex gap-3 rounded-md px-3 py-2.5 ${fil === r.id ? "bg-white" : "hover:bg-white"}`}>
                <TeamBadge id={r.channel.team.id} name={r.channel.team.name} color={r.channel.team.color} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2 text-[11.5px] text-muted">
                    <span className="truncate uppercase tracking-wide">{r.channel.team.name} › <span className="normal-case">{r.channel.isDefault ? "Général" : r.channel.name}</span></span>
                    <span className="shrink-0"><LocalTime iso={r.lastActivityAt.toISOString()} mode="list" /></span>
                  </span>
                  <span className={`block truncate text-[13.5px] ${r.unread ? "font-bold" : "font-semibold"}`}>
                    {r.unread && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-coral align-middle" aria-label="Non lu" />}
                    {r.headline ?? r.subject ?? plainText(r.body).slice(0, 80)}
                  </span>
                  {r.last && <span className="block truncate text-[12.5px] text-muted">{r.last.author.name} : {plainText(r.last.body)}</span>}
                  <span className="text-[11.5px] text-muted">{r._count.replies} réponse{r._count.replies > 1 ? "s" : ""}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>
      <section className={`${fil ? "flex" : "hidden lg:flex"} min-w-0 flex-1 flex-col`}>
        {fil ? (
          <ThreadView threadId={fil} viewerId={user.id} backHref={href({ fil: null })} backLabel="Retour aux discussions suivies" />
        ) : (
          <div className="m-auto p-6 text-center text-sm text-muted">Choisissez une discussion pour l’afficher ici.</div>
        )}
      </section>
    </div>
  );
}

export default function Page(props: PageProps<"/suivies">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Followed {...props} />
    </Suspense>
  );
}
