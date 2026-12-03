import { Suspense } from "react";
import { db } from "@/lib/db";
import { getChannelForUser, requireUser } from "@/lib/session";
import { dayLabel, timeAgo } from "@/lib/utils";
import { Avatar, EmptyState, FileChip, MessageBody, PageSkeleton } from "@/components/ui";
import { ChannelHeader } from "@/components/channel-header";
import { Composer, ReplyBox } from "@/components/client/composer";
import { EditableMessage } from "@/components/client/message-actions";
import { AutoRefresh, LocalTime, ScrollToBottom } from "@/components/client/misc";

type Msg = {
  id: string;
  body: string;
  createdAt: Date;
  editedAt: Date | null;
  authorId: string;
  author: { name: string; avatarColor: string };
  files: { id: string; name: string; mimeType: string; size: number }[];
};

function MessageItem({ m, viewerId, isOwner, reply = false }: { m: Msg; viewerId: string; isOwner: boolean; reply?: boolean }) {
  return (
    <div className={`group/msg flex gap-3 ${reply ? "px-4 py-2.5" : "p-4"}`}>
      <Avatar name={m.author.name} color={m.author.avatarColor} size={reply ? 28 : 36} />
      <EditableMessage
        id={m.id}
        body={m.body}
        canEdit={m.authorId === viewerId}
        canDelete={m.authorId === viewerId || isOwner}
        meta={
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-semibold">{m.author.name}</span>
            <span className="text-xs text-muted">
              {reply ? timeAgo(m.createdAt) : <LocalTime iso={m.createdAt.toISOString()} />}
            </span>
            {m.editedAt && <span className="text-xs text-muted">(edited)</span>}
          </p>
        }
      >
        {m.body && <MessageBody text={m.body} />}
        {m.files.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {m.files.map((f) => <FileChip key={f.id} file={f} />)}
          </div>
        )}
      </EditableMessage>
    </div>
  );
}

async function ChannelPosts({ params }: { params: Promise<{ team: string; channel: string }> }) {
  const { team: teamSlug, channel: channelSlug } = await params;
  const user = await requireUser();
  const { team, channel, membership } = await getChannelForUser(teamSlug, channelSlug, user.id);
  const isOwner = membership?.role === "OWNER";

  const threads = (
    await db.message.findMany({
      where: { channelId: channel.id, parentId: null },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        author: true,
        files: true,
        replies: { orderBy: { createdAt: "asc" }, include: { author: true, files: true } },
      },
    })
  ).reverse();

  const lastId = threads.at(-1)?.id ?? "none";
  const replyCount = threads.reduce((n, t) => n + t.replies.length, 0);
  let lastDay = "";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChannelHeader team={team} channel={channel} isMember={!!membership} />
      <div data-scroll className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-paper">
        <div className="mx-auto max-w-3xl space-y-4 px-3 py-5 sm:px-6">
          {threads.length === 0 ? (
            <EmptyState title={`Welcome to #${channel.name}`}>
              {channel.description || "This is the start of the channel."} Post the first message below.
            </EmptyState>
          ) : (
            threads.map((t) => {
              const label = dayLabel(t.createdAt);
              const showDay = label !== lastDay;
              lastDay = label;
              const hidden = t.replies.length > 3 ? t.replies.slice(0, -2) : [];
              const shown = t.replies.length > 3 ? t.replies.slice(-2) : t.replies;
              return (
                <div key={t.id}>
                  {showDay && (
                    <div className="my-4 flex items-center gap-3 text-xs font-semibold text-muted">
                      <span className="h-px flex-1 bg-line" />
                      {label}
                      <span className="h-px flex-1 bg-line" />
                    </div>
                  )}
                  <article className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_1px_0_rgba(0,0,0,0.02)]">
                    <div className="border-l-[3px] border-brand/70">
                      <MessageItem m={t} viewerId={user.id} isOwner={isOwner} />
                    </div>
                    {t.replies.length > 0 && (
                      <div className="border-t border-line bg-[#fbfaf7]">
                        {hidden.length > 0 && (
                          <details className="group/more border-b border-line">
                            <summary className="cursor-pointer list-none px-4 py-2 text-xs font-semibold text-brand hover:underline [&::-webkit-details-marker]:hidden">
                              <span className="group-open/more:hidden">Show {hidden.length} earlier {hidden.length === 1 ? "reply" : "replies"}</span>
                              <span className="hidden group-open/more:inline">Hide earlier replies</span>
                            </summary>
                            {hidden.map((r) => <MessageItem key={r.id} m={r} viewerId={user.id} isOwner={isOwner} reply />)}
                          </details>
                        )}
                        {shown.map((r) => <MessageItem key={r.id} m={r} viewerId={user.id} isOwner={isOwner} reply />)}
                      </div>
                    )}
                    {membership && (
                      <div className="border-t border-line">
                        <ReplyBox channelId={channel.id} parentId={t.id} />
                      </div>
                    )}
                  </article>
                </div>
              );
            })
          )}
          <ScrollToBottom dep={`${lastId}-${replyCount}`} />
        </div>
      </div>
      {membership && (
        <div className="shrink-0 border-t border-line bg-white px-3 py-3 sm:px-6">
          <div className="mx-auto max-w-3xl">
            <Composer channelId={channel.id} placeholder={`Start a new conversation in #${channel.name}`} />
          </div>
        </div>
      )}
      <AutoRefresh ms={10000} />
    </div>
  );
}

export default function ChannelPage({ params }: PageProps<"/t/[team]/[channel]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ChannelPosts params={params} />
    </Suspense>
  );
}
