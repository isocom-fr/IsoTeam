import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { teamMembers } from "@/lib/channel-data";
import { getChannelForUser, requireUser } from "@/lib/session";
import { EmptyState, PageSkeleton } from "@/components/ui";
import { ChannelHeader, channelLabel } from "@/components/channel-header";
import { MessageItem, messageInclude } from "@/components/message";
import { NewPostCard, ReplyBox } from "@/components/client/composer";
import { AutoRefresh } from "@/components/client/misc";

const SHOWN_REPLIES = 2;

async function ChannelPosts({ params, searchParams }: { params: Promise<{ team: string; channel: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { team: teamSlug, channel: channelSlug } = await params;
  const merged = (await searchParams).fusion;
  const user = await requireUser();
  const { team, channel, membership } = await getChannelForUser(teamSlug, channelSlug, user.id);
  const isOwner = membership?.role === "OWNER";
  const isMember = !!membership;
  const [members, roots] = await Promise.all([
    teamMembers(team.id),
    db.message.findMany({
      where: { channelId: channel.id, parentId: null },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: { ...messageInclude, replies: { orderBy: { createdAt: "asc" }, include: messageInclude } },
    }),
  ]);
  const names = members.map((m) => m.name);
  // Comme dans une messagerie d'équipe : la conversation la plus récemment active remonte en haut.
  const threads = roots
    .map((t) => ({ ...t, activity: (t.replies.at(-1)?.createdAt ?? t.createdAt).getTime() }))
    .sort((a, b) => b.activity - a.activity)
    .slice(0, 40);
  const base = `/t/${team.slug}/${channel.slug}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader team={team} channel={channel} isMember={isMember} />
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-paper">
        <div className="mx-auto max-w-[920px] space-y-4 px-3 py-4 sm:px-6">
          {typeof merged === "string" && (
            <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              Le canal « {merged} » a été fusionné ici. Ses publications portent la mention « Déplacé depuis « {merged} » ».
            </p>
          )}
          {isMember && <NewPostCard channelId={channel.id} channelName={channelLabel(channel)} members={members} me={{ name: user.name, color: user.avatarColor }} />}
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
                  <MessageItem m={t} viewerId={user.id} isOwner={isOwner} isMember={isMember} names={names} variant="root" />
                  {t.replies.length > 0 && (
                    <div className="border-t border-line">
                      {hidden.length > 0 && (
                        <Link href={`${base}/fil/${t.id}`} className="block px-4 pt-2.5 text-[13px] font-semibold text-navy-600 hover:underline sm:px-5">
                          Ouvrir {hidden.length} {hidden.length === 1 ? "réponse" : "réponses"} de {hiddenAuthors.slice(0, 3).join(", ")}
                          {hiddenAuthors.length > 3 ? " et d’autres" : ""}
                        </Link>
                      )}
                      {shown.map((r) => <MessageItem key={r.id} m={r} viewerId={user.id} isOwner={isOwner} isMember={isMember} names={names} />)}
                    </div>
                  )}
                  {isMember && (
                    <div className="border-t border-line">
                      <ReplyBox channelId={channel.id} parentId={t.id} members={members} />
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
      <AutoRefresh ms={10000} />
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
