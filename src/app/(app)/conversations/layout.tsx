import Link from "next/link";
import { Fragment, Suspense } from "react";
import { requireUser } from "@/lib/session";
import { conversationRowData, listConversations } from "@/lib/chat";
import { Skeleton } from "@/components/ui";
import { ConversationListTools, ConversationShell, NewChatLink } from "@/components/client/chat";
import { ConversationRow, SectionTitle } from "@/components/conversation-row";
import { MoreConversations } from "@/components/client/more-conversations";

async function ConversationList() {
  const user = await requireUser();
  const { rows, next } = await listConversations(user.id);
  if (rows.length === 0)
    return (
      <p className="px-4 py-6 text-sm text-muted">
        Aucune conversation pour l’instant. <Link href="/conversations/new" className="text-navy underline">Démarrer une conversation</Link>
      </p>
    );
  const data = rows.map((c) => conversationRowData(c, user.id));
  const pinnedCount = data.filter((c) => c.pinned).length;
  return (
    <ConversationListTools hasUnread={data.some((c) => c.unread > 0)}>
      <ul className="space-y-px px-2 pb-4">
        {data.map((c, i) => (
          <Fragment key={c.id}>
            {c.pinned && i === 0 && <SectionTitle first>Épinglées</SectionTitle>}
            {!c.pinned && i === pinnedCount && pinnedCount > 0 && <SectionTitle>Conversations</SectionTitle>}
            <ConversationRow c={c} />
          </Fragment>
        ))}
        <MoreConversations next={next?.toISOString() ?? null} shown={data.map((c) => c.id)} />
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
