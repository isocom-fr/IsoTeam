import Link from "next/link";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { conversationTitle, getConversationForUser, otherMembers } from "@/lib/chat";
import { dayLabel } from "@/lib/utils";
import { Avatar, MessageBody, PageSkeleton } from "@/components/ui";
import { IconBack } from "@/components/icons";
import { ConvAvatar } from "@/components/conv-avatar";
import { ChatBubble, ChatComposer, MarkRead, ParticipantsMenu } from "@/components/client/chat";
import { Reactions } from "@/components/client/reactions";
import { AutoRefresh, LocalTime, ScrollToBottom } from "@/components/client/misc";

const GROUP_MS = 5 * 60 * 1000;

async function Conversation({ params }: { params: PageProps<"/conversations/[id]">["params"] }) {
  const { id } = await params;
  const user = await requireUser();
  const conv = await getConversationForUser(id, user.id);
  const [messages, users] = await Promise.all([
    db.chatMessage.findMany({
      where: { conversationId: id },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { author: true, reactions: { include: { user: { select: { id: true, name: true } } } } },
    }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  messages.reverse();
  const others = otherMembers(conv, user.id);
  const title = conversationTitle(conv, user.id);
  const subtitle = conv.isGroup ? `${conv.members.length} participants` : others[0]?.title ?? "";
  const toPerson = (u: { id: string; name: string; avatarColor: string; title: string | null }) => ({ id: u.id, name: u.name, color: u.avatarColor, title: u.title });
  const members = conv.members.map((m) => toPerson(m.user));
  const names = conv.members.map((m) => m.user.name);
  const days = messages.map((m) => dayLabel(m.createdAt));
  const last = messages.at(-1) ?? null;

  return (
    <div data-conv-detail className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-white px-3 sm:px-5">
        <Link href="/conversations" className="rounded p-1 text-muted hover:bg-black/5 md:hidden" aria-label="Retour aux conversations"><IconBack width={20} height={20} /></Link>
        <ConvAvatar isGroup={conv.isGroup} others={others} size={32} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{title}</h2>
          {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
        </div>
        <ParticipantsMenu conversationId={conv.id} isGroup={conv.isGroup} title={conv.title} members={members} people={users.filter((u) => u.id !== user.id).map(toPerson)} />
      </div>

      <div data-scroll className="scrollbar-thin min-h-0 flex-1 overflow-y-auto bg-paper">
        <div className="mx-auto flex max-w-[920px] flex-col px-3 py-4 sm:px-6">
          {messages.length === 0 && <p className="py-10 text-center text-sm text-muted">Aucun message. Écrivez le premier !</p>}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const newDay = i === 0 || days[i] !== days[i - 1];
            const grouped = !newDay && prev && prev.authorId === m.authorId && m.createdAt.getTime() - prev.createdAt.getTime() < GROUP_MS;
            const mine = m.authorId === user.id;
            const byEmoji = new Map<string, { count: number; mine: boolean; names: string[] }>();
            for (const r of m.reactions) {
              const e = byEmoji.get(r.emoji) ?? { count: 0, mine: false, names: [] };
              e.count++;
              e.mine ||= r.user.id === user.id;
              e.names.push(r.user.id === user.id ? "Vous" : r.user.name);
              byEmoji.set(r.emoji, e);
            }
            const reactions = [...byEmoji].map(([emoji, v]) => ({ emoji, ...v }));
            return (
              <div key={m.id} className={grouped ? "mt-0.5" : "mt-3"}>
                {newDay && (
                  <div className="my-3 flex items-center gap-3 text-xs text-muted">
                    <span className="h-px flex-1 bg-line" />{days[i]}<span className="h-px flex-1 bg-line" />
                  </div>
                )}
                <div className={`flex gap-2 ${mine ? "justify-end" : ""}`}>
                  {!mine && <div className="w-8 shrink-0">{!grouped && <Avatar name={m.author.name} color={m.author.avatarColor} size={32} />}</div>}
                  <div className={`flex min-w-0 max-w-[85%] flex-col sm:max-w-[75%] ${mine ? "items-end" : "items-start"}`}>
                    {!grouped && (
                      <p className="mb-0.5 px-1 text-xs text-muted">
                        {!mine && <span className="mr-2 font-semibold text-text">{m.author.name}</span>}
                        <LocalTime iso={m.createdAt.toISOString()} />
                      </p>
                    )}
                    <ChatBubble id={m.id} body={m.body} mine={mine}>
                      <div className={`min-w-0 rounded-lg px-3 py-2 text-[14px] shadow-[0_1px_2px_rgba(0,0,0,0.08)] ${mine ? "bg-navy-50" : "bg-white"}`}>
                        <MessageBody text={m.body} names={names} />
                        {m.editedAt && <span className="ml-1 text-[11px] text-muted">(modifié)</span>}
                      </div>
                    </ChatBubble>
                    <Reactions messageId={m.id} reactions={reactions} canReact kind="chat" align={mine ? "right" : "left"} />
                  </div>
                </div>
              </div>
            );
          })}
          <ScrollToBottom dep={last?.id ?? "empty"} />
        </div>
      </div>

      <div className="shrink-0 border-t border-line bg-paper px-3 py-3 sm:px-6">
        <div className="mx-auto max-w-[920px]">
          <ChatComposer conversationId={conv.id} members={conv.members.filter((x) => x.userId !== user.id).map((x) => ({ id: x.user.id, name: x.user.name, color: x.user.avatarColor }))} placeholder="Tapez un message" />
        </div>
      </div>
      <MarkRead conversationId={conv.id} lastId={last?.id ?? null} />
      <AutoRefresh ms={5000} />
    </div>
  );
}

export default function Page(props: PageProps<"/conversations/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Conversation {...props} />
    </Suspense>
  );
}
