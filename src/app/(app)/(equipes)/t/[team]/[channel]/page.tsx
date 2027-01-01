import { ScheduledList } from "@/components/client/schedule";
import { ProposalSlot } from "@/components/proposals";
import { htmlToText, sanitizeRich } from "@/lib/rich";
import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { channelMentionItems } from "@/lib/channel-data";
import { liveFile } from "@/lib/channel-overview";
import { plainText } from "@/lib/emojis";
import { getChannelForUser, requireUser } from "@/lib/session";
import { channelVisibleWhere } from "@/lib/channel-access";
import { canWrite } from "@/lib/channel-policy";
import { scopeStamp } from "@/lib/changes";
import { EmptyState, PageSkeleton } from "@/components/ui";
import { ChannelHeader, channelLabel } from "@/components/channel-header";
import { ackView, MessageItem, messageInclude, visibleTo } from "@/components/message";
import { ackSummaries } from "@/lib/acks";
import { PinnedBar } from "@/components/pinned-bar";
import { DetailsButton, DetailsPanel } from "@/components/details-panel";
import { NewPostCard, ReplyBox } from "@/components/client/composer";
import { AutoRefresh } from "@/components/client/misc";
import { MarkChannelRead } from "@/components/client/channel-sidebar";
import { ConversationScroller, LoadMore, UnreadMarks } from "@/components/client/history";

const SHOWN_REPLIES = 2;
/** Publications chargées à la fois ; les suivantes arrivent avec « Afficher les publications plus anciennes ». */
const PAGE = 30;
/** Plafond d'une fenêtre (sécurité) : au-delà, il faut passer par la recherche. */
const MAX_WINDOW = 1500;

function parseDate(v: unknown) {
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

async function ChannelPosts({ params, searchParams }: { params: Promise<{ team: string; channel: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { team: teamSlug, channel: channelSlug } = await params;
  const sp = await searchParams;
  const merged = sp.fusion;
  // Fenêtre d'historique : les publications parues depuis « depuis » (sinon les PAGE plus récentes).
  const since = parseDate(sp.depuis);
  const details = sp.details === "1";
  const user = await requireUser();
  const { team, channel, membership } = await getChannelForUser(teamSlug, channelSlug, user.id);
  const stamp = await scopeStamp(user.id, `ch:${channel.id}`); // avant les messages
  const isOwner = membership?.role === "OWNER";
  const isMember = !!membership;
  const include = messageInclude(user.id);
  const [{ members, groups, items: mentions }, roots, pinned, state, scheduled] = await Promise.all([
    channelMentionItems(team.id, channel),
    // Triées par date de publication, comme dans Teams : une réponse ne fait pas remonter la publication (lot F).
    db.message.findMany({
      where: { channelId: channel.id, parentId: null, ...visibleTo(user.id), ...(since ? { createdAt: { gte: since } } : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: since ? MAX_WINDOW : PAGE,
      include: {
        ...include,
        replies: { where: visibleTo(user.id), orderBy: { createdAt: "desc" }, take: SHOWN_REPLIES, include },
      },
    }),
    db.message.findMany({
      where: { channelId: channel.id, pinnedAt: { not: null }, deletedAt: null },
      orderBy: { pinnedAt: "desc" },
      include: { author: { select: { name: true } } },
    }),
    db.channelState.findUnique({ where: { userId_channelId: { userId: user.id, channelId: channel.id } }, select: { notifLevel: true, lastReadAt: true, favoriteAt: true, hidden: true } }),
    db.scheduledMessage.findMany({
      where: { channelId: channel.id, authorId: user.id, OR: [{ sentAt: null }, { error: { not: null } }] },
      orderBy: { sendAt: "asc" },
      take: 20,
    }),
  ]);
  const names = [...members.map((m) => m.name), "canal", "équipe", ...groups.map((g) => g.handle)];
  // Nombre de réponses des publications affichées seulement (un `_count` dans la requête comptait celles de tout l'historique).
  const replyCounts = roots.length ? await db.message.groupBy({ by: ["parentId"], where: { parentId: { in: roots.map((t) => t.id) }, ...visibleTo(user.id) }, _count: { _all: true } }) : [];
  const repliesOf = new Map(replyCounts.map((c) => [c.parentId, c._count._all]));
  const threads = roots.map((t) => ({ ...t, replies: [...t.replies].reverse(), _count: { replies: repliesOf.get(t.id) ?? 0 }, activity: t.lastActivityAt.getTime() }));
  const base = `/t/${team.slug}/${channel.slug}`;
  // Auteurs des réponses repliées (« Ouvrir 5 réponses de … ») : paires distinctes publication / auteur.
  const folded = threads.filter((t) => t._count.replies > SHOWN_REPLIES).map((t) => t.id);
  const crossIds = [...new Set(threads.map((t) => t.crossPostId).filter((x): x is string => !!x))];
  const oldest = threads.at(-1);
  // Requêtes indépendantes les unes des autres : lancées en même temps (un seul aller-retour d'attente).
  const [authorPairs, [teamPeople, recentFiles], copies, older, acks, myReplies] = await Promise.all([
    // Auteurs des réponses repliées (« Ouvrir 5 réponses de … ») : paires distinctes publication / auteur.
    folded.length ? db.message.groupBy({ by: ["parentId", "authorId"], where: { parentId: { in: folded }, ...visibleTo(user.id) } }) : Promise.resolve([]),
    // Panneau Détails : membres de l'équipe, 5 derniers fichiers.
    details
      ? Promise.all([
          // Canal privé (audit du 23/12/2026) : seulement ses membres, pas toute l'équipe.
          db.membership.findMany({
            where: { teamId: team.id, user: { active: true, ...(channel.visibility === "private" ? { channelMemberships: { some: { channelId: channel.id } } } : {}) } },
            include: { user: true },
            orderBy: [{ role: "asc" }, { user: { name: "asc" } }],
          }),
          db.file.findMany({ where: { channelId: channel.id, ...liveFile }, orderBy: { createdAt: "desc" }, take: 5 }),
        ])
      : Promise.resolve([[], []] as const),
    // Publications dans plusieurs canaux : « Publié aussi dans … ».
    crossIds.length
      ? db.message.findMany({
          // Seulement les canaux que cette personne peut voir : le nom d'un canal privé ou d'une équipe privée ne sort pas d'ici.
          where: { crossPostId: { in: crossIds }, deletedAt: null, channel: { AND: [channelVisibleWhere(user.id), { team: { OR: [{ visibility: "PUBLIC" }, { memberships: { some: { userId: user.id } } }] } }] } }, select: { id: true, crossPostId: true, channel: { select: { name: true, isDefault: true, team: { select: { name: true } } } } } })
      : Promise.resolve([]),
    // Page suivante : l'ancre est l'activité de la PAGE-ième publication plus ancienne que la dernière affichée.
    oldest
      ? db.message.findMany({
          where: { channelId: channel.id, parentId: null, ...visibleTo(user.id), createdAt: { lt: oldest.createdAt } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: PAGE,
          select: { createdAt: true },
        })
      : Promise.resolve([]),
    // Publications « À lire et confirmer » : compteurs, et détail pour l'auteur et les propriétaires.
    ackSummaries(threads, channel, { id: user.id, canSeeDetail: (authorId) => authorId === user.id || isOwner }),
    // Publications où j'ai répondu : suivies automatiquement (menu « Suivre / Ne plus suivre la conversation »).
    threads.length
      ? db.message.groupBy({ by: ["parentId"], where: { parentId: { in: threads.map((t) => t.id) }, authorId: user.id, deletedAt: null } })
      : Promise.resolve([]),
  ]);
  const replied = new Set(myReplies.map((r) => r.parentId));
  const authorNames = new Map(members.map((m) => [m.id, m.name.split(" ")[0]]));
  const unknown = [...new Set(authorPairs.map((a) => a.authorId))].filter((id) => !authorNames.has(id));
  if (unknown.length) for (const u of await db.user.findMany({ where: { id: { in: unknown } }, select: { id: true, name: true } })) authorNames.set(u.id, u.name.split(" ")[0]);
  const alsoIn = (t: { id: string; crossPostId: string | null }) =>
    t.crossPostId ? copies.filter((c) => c.crossPostId === t.crossPostId && c.id !== t.id).map((c) => `${c.channel.team.name} › ${channelLabel(c.channel)}`) : [];
  // Au plafond, la suite serait sans effet : la recherche prend le relais.
  const full = threads.length >= MAX_WINDOW;
  const moreHref = older.length && !full ? `${base}?${new URLSearchParams({ depuis: older.at(-1)!.createdAt.toISOString() })}` : null;
  // Réglage « plus anciennes d'abord » : même fenêtre (pagination du lot A), affichée du plus ancien au plus récent.
  const oldestFirst = user.channelOldestFirst;
  const ordered = oldestFirst ? [...threads].reverse() : threads;
  const canPost = canWrite(channel, membership?.role, false);
  const canReply = canWrite(channel, membership?.role, true);
  const newPost = isMember && !canPost ? (
    <p className="rounded-lg border border-dashed border-line bg-white px-4 py-3 text-sm text-muted">Canal modéré : seuls les propriétaires de l’équipe peuvent y publier. Vous pouvez {canReply ? "répondre aux publications et " : ""}réagir.</p>
  ) : isMember && <NewPostCard channelId={channel.id} channelName={channelLabel(channel)} mentions={mentions} me={{ id: user.id, name: user.name, color: user.avatarColor }} />;
  const older_ = moreHref ? (
    <LoadMore key={moreHref} href={moreHref} label="Afficher les publications plus anciennes" />
  ) : (
    threads.length > 0 && <p className="py-2 text-center text-xs text-muted">{full ? "Pour remonter plus loin, utilisez la recherche dans ce canal." : "Début du canal"}</p>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader
        team={team}
        channel={channel}
        isMember={isMember}
        notifLevel={state?.notifLevel ?? "mentions"}
        tab="publications"
        menu={
          isMember
            ? {
                channelId: channel.id,
                name: channelLabel(channel),
                href: base,
                teamHref: `/t/${team.slug}`,
                favorite: !!state?.favoriteAt,
                hidden: !!state?.hidden,
                unread: false,
                notifLevel: state?.notifLevel ?? "mentions",
                isOwner: membership?.role === "OWNER",
                isDefault: channel.isDefault,
                oldestFirst,
              }
            : undefined
        }
        actions={<DetailsButton href={details ? base : `${base}?details=1`} open={details} />} />
      <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
      <PinnedBar
        canUnpin={isMember}
        items={pinned.map((p) => ({ id: p.id, href: `${base}/fil/${p.id}`, author: p.author.name, text: p.subject || plainText(p.body).slice(0, 140), at: p.createdAt.toISOString(), kind: "message" as const }))}
      />
      <div data-scroll className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-paper">
        <div className="mx-auto max-w-[920px] space-y-4 px-3 py-4 sm:px-6">
          {typeof merged === "string" && (
            <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              Le canal « {merged} » a été fusionné ici. Ses publications portent la mention « Déplacé depuis « {merged} » ».
            </p>
          )}
          <ScheduledList items={scheduled.map((x) => ({ id: x.id, sendAt: x.sendAt.toISOString(), text: x.subject || plainText(htmlToText(sanitizeRich(x.html))), error: x.error, html: sanitizeRich(x.html), important: x.important, subject: x.subject, conversationId: null, channelId: channel.id }))} />
          <ProposalSlot userId={user.id} where={{ channelId: channel.id }} />
          {oldestFirst ? older_ : newPost}
          {threads.length === 0 ? (
            <EmptyState title={`Bienvenue dans ${channelLabel(channel)}`}>
              {channel.description || "C’est le début du canal."} Lancez la première publication.
            </EmptyState>
          ) : (
            ordered.map((t) => {
              const hiddenCount = Math.max(0, t._count.replies - SHOWN_REPLIES);
              const shown = t.replies;
              const hiddenAuthors = [...new Set(authorPairs.filter((a) => a.parentId === t.id).map((a) => authorNames.get(a.authorId) ?? "?"))];
              return (
                <article key={t.id} data-at={t.activity} className="rounded-lg bg-white shadow-[0_1px_3px_rgba(0,0,0,0.1)]">
                  <MessageItem m={{ ...t, viewerReplied: replied.has(t.id) }} viewerId={user.id} isOwner={isOwner} isMember={isMember} names={names} mentions={mentions} variant="root" alsoIn={alsoIn(t)} viewerName={user.name} ack={ackView(acks.get(t.id), t.authorId, user.id)} />
                  {t.replies.length > 0 && !t.deletedAt && (
                    <div className="border-t border-line">
                      {hiddenCount > 0 && (
                        <Link prefetch={false} href={`${base}/fil/${t.id}`} className="block px-4 pt-2.5 text-[13px] font-semibold text-navy-600 hover:underline sm:px-5">
                          Ouvrir {hiddenCount} {hiddenCount === 1 ? "réponse" : "réponses"} de {hiddenAuthors.slice(0, 3).join(", ")}
                          {hiddenAuthors.length > 3 ? " et d’autres" : ""}
                        </Link>
                      )}
                      {shown.map((r) => <MessageItem key={r.id} m={r} viewerId={user.id} isOwner={isOwner} isMember={isMember} names={names} mentions={mentions} />)}
                    </div>
                  )}
                  {isMember && !t.deletedAt && (
                    <div className="border-t border-line">
                      {canReply ? (
                        <ReplyBox channelId={channel.id} parentId={t.id} mentions={mentions} me={{ id: user.id, name: user.name, color: user.avatarColor }} />
                      ) : (
                        <p className="px-4 py-2.5 text-xs text-muted">Seuls les propriétaires de l’équipe peuvent répondre dans ce canal.</p>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
          {oldestFirst ? newPost : older_}
          <UnreadMarks key={channel.id} readAt={state?.lastReadAt?.toISOString() ?? null} mode="all" />
          {oldestFirst && <ConversationScroller key={channel.id} firstId={ordered[0]?.id ?? "vide"} lastId={ordered.at(-1)?.id ?? "vide"} />}
        </div>
      </div>
      </div>
      {details && (
        <DetailsPanel
          closeHref={base}
          people={teamPeople.map((m) => ({ id: m.user.id, name: m.user.name, color: m.user.avatarColor, title: m.user.title, role: m.role === "OWNER" ? "Propriétaire" : undefined }))}
          pinned={pinned.map((p) => ({ id: p.id, href: `${base}/fil/${p.id}`, author: p.author.name, text: p.subject || plainText(p.body).slice(0, 140) }))}
          files={recentFiles.map((f) => ({ ...f, href: `/files/${f.id}` }))}
          allFilesHref={`${base}/files`}
        />
      )}
      </div>
      <AutoRefresh scope={`ch:${channel.id}`} stamp={stamp} />
      {isMember && <MarkChannelRead channelId={channel.id} stamp={String(threads[0]?.activity ?? 0)} />}
    </div>
  );
}

export default function ChannelPage({ params, searchParams }: PageProps<"/t/[team]/[channel]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ChannelPosts params={params} searchParams={searchParams} />
    </Suspense>
  );
}
