import { ScheduledList } from "@/components/client/schedule";
import { htmlToText, sanitizeRich } from "@/lib/rich";
import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { channelMentionItems } from "@/lib/channel-data";
import { plainText } from "@/lib/emojis";
import { getChannelForUser, requireUser } from "@/lib/session";
import { EmptyState, PageSkeleton } from "@/components/ui";
import { ChannelHeader, channelLabel } from "@/components/channel-header";
import { MessageItem, messageInclude, visibleTo } from "@/components/message";
import { PinnedBar } from "@/components/pinned-bar";
import { NewPostCard, ReplyBox } from "@/components/client/composer";
import { AutoRefresh } from "@/components/client/misc";
import { MarkChannelRead } from "@/components/client/channel-sidebar";

const SHOWN_REPLIES = 2;

async function ChannelPosts({ params, searchParams }: { params: Promise<{ team: string; channel: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { team: teamSlug, channel: channelSlug } = await params;
  const merged = (await searchParams).fusion;
  const user = await requireUser();
  const { team, channel, membership } = await getChannelForUser(teamSlug, channelSlug, user.id);
  const isOwner = membership?.role === "OWNER";
  const isMember = !!membership;
  const include = messageInclude(user.id);
  const [{ members, groups, items: mentions }, roots, pinned, follow, state, scheduled] = await Promise.all([
    channelMentionItems(team.id),
    db.message.findMany({
      where: { channelId: channel.id, parentId: null, ...visibleTo(user.id) },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: { ...include, replies: { where: visibleTo(user.id), orderBy: { createdAt: "asc" }, include } },
    }),
    db.message.findMany({
      where: { channelId: channel.id, pinnedAt: { not: null }, deletedAt: null },
      orderBy: { pinnedAt: "desc" },
      include: { author: { select: { name: true } } },
    }),
    db.channelFollow.findUnique({ where: { userId_channelId: { userId: user.id, channelId: channel.id } } }),
    db.channelState.findUnique({ where: { userId_channelId: { userId: user.id, channelId: channel.id } }, select: { muted: true } }),
    db.scheduledMessage.findMany({
      where: { channelId: channel.id, authorId: user.id, OR: [{ sentAt: null }, { error: { not: null } }] },
      orderBy: { sendAt: "asc" },
      take: 20,
    }),
  ]);
  const names = [...members.map((m) => m.name), "canal", "équipe", ...groups.map((g) => g.handle)];
  // Comme dans une messagerie d'équipe : la conversation la plus récemment active remonte en haut.
  const threads = roots
    .map((t) => ({ ...t, activity: (t.replies.at(-1)?.createdAt ?? t.createdAt).getTime() }))
    .sort((a, b) => b.activity - a.activity)
    .slice(0, 40);
  const base = `/t/${team.slug}/${channel.slug}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader team={team} channel={channel} isMember={isMember} following={!!follow} muted={!!state?.muted} />
      <PinnedBar
        items={pinned.map((p) => ({ id: p.id, href: `${base}/fil/${p.id}`, author: p.author.name, text: p.subject || plainText(p.body).slice(0, 140) }))}
      />
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-paper">
        <div className="mx-auto max-w-[920px] space-y-4 px-3 py-4 sm:px-6">
          {typeof merged === "string" && (
            <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              Le canal « {merged} » a été fusionné ici. Ses publications portent la mention « Déplacé depuis « {merged} » ».
            </p>
          )}
          <ScheduledList items={scheduled.map((x) => ({ id: x.id, sendAt: x.sendAt.toISOString(), text: x.subject || plainText(htmlToText(sanitizeRich(x.html))), error: x.error }))} />
          {isMember && <NewPostCard channelId={channel.id} channelName={channelLabel(channel)} mentions={mentions} me={{ name: user.name, color: user.avatarColor }} />}
          {threads.length === 0 ? (
            <EmptyState title={`Bienvenue dans ${channelLabel(channel)}`}>
              {channel.description || "C’est le début du canal."} Lancez la première publication.
            </EmptyState>
          ) : (
            threads.map((t) => {
              const hidden = t.replies.length > SHOWN_REPLIES ? t.replies.slice(0, -SHOWN_REPLIES) : [];
              const shown = t.replies.slice(-SHOWN_REPLIES);
              const hiddenAuthors = [...new Set(hidden.map((r) => r.author.name.split(" ")[0]))];
              return (
                <article key={t.id} className="overflow-hidden rounded-lg bg-white shadow-[0_1px_3px_rgba(0,0,0,0.1)]">
                  <MessageItem m={t} viewerId={user.id} isOwner={isOwner} isMember={isMember} names={names} mentions={mentions} variant="root" />
                  {t.replies.length > 0 && !t.deletedAt && (
                    <div className="border-t border-line">
                      {hidden.length > 0 && (
                        <Link href={`${base}/fil/${t.id}`} className="block px-4 pt-2.5 text-[13px] font-semibold text-navy-600 hover:underline sm:px-5">
                          Ouvrir {hidden.length} {hidden.length === 1 ? "réponse" : "réponses"} de {hiddenAuthors.slice(0, 3).join(", ")}
                          {hiddenAuthors.length > 3 ? " et d’autres" : ""}
                        </Link>
                      )}
                      {shown.map((r) => <MessageItem key={r.id} m={r} viewerId={user.id} isOwner={isOwner} isMember={isMember} names={names} mentions={mentions} />)}
                    </div>
                  )}
                  {isMember && !t.deletedAt && (
                    <div className="border-t border-line">
                      <ReplyBox channelId={channel.id} parentId={t.id} mentions={mentions} />
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
      <AutoRefresh ms={5000} />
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
