import Link from "next/link";
import { Fragment, Suspense } from "react";
import { requireUser } from "@/lib/session";
import { conversationTitle, listConversations, otherMembers } from "@/lib/chat";
import { Skeleton } from "@/components/ui";
import { ConvAvatar } from "@/components/conv-avatar";
import { DraftPreview } from "@/components/client/conversation-tools";
import { ConversationListTools, ConversationRowMenu, ConversationShell, NewChatLink } from "@/components/client/chat";
import { ChannelLink } from "@/components/client/nav";
import { LocalTime } from "@/components/client/misc";
import { plainText } from "@/lib/emojis";

async function ConversationList() {
  const user = await requireUser();
  const convs = await listConversations(user.id);
  if (convs.length === 0)
    return (
      <p className="px-4 py-6 text-sm text-muted">
        Aucune conversation pour l’instant. <Link href="/conversations/new" className="text-navy underline">Démarrer une conversation</Link>
      </p>
    );
  return (
    <ConversationListTools hasUnread={convs.some((c) => c.unread > 0)}>
    <ul className="space-y-px px-2 pb-4">
      {convs.map((c, i) => {
        const others = otherMembers(c, user.id);
        const preview = c.last ? `${c.last.author.id === user.id ? "Vous : " : c.isGroup ? `${c.last.author.name.split(" ")[0]} : ` : ""}${plainText(c.last.body)}` : "Aucun message";
        const unread = c.unread > 0;
        return (
          <Fragment key={c.id}>
          {c.pinnedAt && i === 0 && <li aria-hidden className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Épinglées</li>}
          {!c.pinnedAt && i > 0 && convs[i - 1].pinnedAt && <li aria-hidden className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted">Conversations</li>}
          <li data-unread={unread || undefined} className="group/row relative">
            <ChannelLink href={`/conversations/${c.id}`} className="!items-start !gap-3 !py-2 pr-8">
              <ConvAvatar isGroup={c.isGroup} others={others} photoId={c.photoAt ? `${c.id}?v=${c.photoAt.getTime()}` : null} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className={`min-w-0 flex-1 truncate ${unread ? "font-bold" : ""}`}>{conversationTitle(c, user.id)}</span>
                  <span className="shrink-0 text-[11.5px] font-normal text-muted"><LocalTime iso={c.lastMessageAt.toISOString()} mode="list" /></span>
                </span>
                <span className="flex items-center gap-2">
                  <DraftPreview conversationId={c.id}>
                    <span className={`min-w-0 flex-1 truncate text-[12.5px] ${unread ? "font-semibold text-text" : "font-normal text-muted"}`}>{preview}</span>
                  </DraftPreview>
                  {unread && <span className="shrink-0 rounded-full bg-coral px-1.5 text-[11px] font-bold text-white" aria-label={`${c.unread} non lus`}>{c.unread}</span>}
                </span>
              </span>
            </ChannelLink>
            <div className="absolute right-1 top-1.5 opacity-100 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-within:opacity-100 [&:has([aria-expanded=true])]:opacity-100">
              <ConversationRowMenu conversationId={c.id} unread={unread} pinned={!!c.pinnedAt} muted={!!c.mutedAt} />
            </div>
          </li>
          </Fragment>
        );
      })}
    </ul>
    </ConversationListTools>
  );
}

function Panel() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <h1 className="font-display text-lg font-bold text-navy">Message</h1>
        <NewChatLink className="rounded p-1.5 text-muted hover:bg-black/5 hover:text-text" />
      </div>
      <nav className="scrollbar-thin min-h-0 flex-1 overflow-y-auto" aria-label="Messages">
        <Suspense fallback={<div className="space-y-3 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>}>
          <ConversationList />
        </Suspense>
      </nav>
    </div>
  );
}

export default function ConversationsLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <ConversationShell panel={<Panel />}>{children}</ConversationShell>
    </Suspense>
  );
}
