import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { conversationRowData, listConversations } from "@/lib/chat";
import { Skeleton } from "@/components/ui";
import { ConversationListTools, ConversationShell, ListGroup, NewChatLink, SectionHeader } from "@/components/client/chat";
import { db } from "@/lib/db";
import { ConversationRow } from "@/components/conversation-row";
import { MoreConversations } from "@/components/client/more-conversations";
import { pendingByConversation } from "@/lib/mcp/proposals";

async function ConversationList() {
  const user = await requireUser();
  const [{ rows, next }, sections] = await Promise.all([
    listConversations(user),
    db.conversationSection.findMany({ where: { userId: user.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } }),
  ]);
  if (rows.length === 0 && sections.length === 0)
    return (
      <p className="px-4 py-6 text-sm text-muted">
        Aucune conversation pour l’instant. <Link href="/conversations/new" className="text-navy underline">Démarrer une conversation</Link>
      </p>
    );
  // Propositions d'agent IA en attente (lot E3), de moins de 24 h.
  const pendingBy = await pendingByConversation(user.id, rows.map((r) => r.id));
  const data = rows.map((c) => ({ ...conversationRowData(c, user.id), proposals: pendingBy.get(c.id) ?? 0 }));
  const known = new Set(sections.map((s) => s.id));
  const sectionOf = (c: (typeof data)[number]) => (c.sectionId && known.has(c.sectionId) ? c.sectionId : null);
  // Les épinglées restent au-dessus de tout ; une conversation rangée dans une section y reste même en sourdine.
  const pinned = data.filter((c) => c.pinned);
  const inSection = (id: string) => data.filter((c) => !c.pinned && sectionOf(c) === id);
  const mutedApart = (c: (typeof data)[number]) => user.listMutedSection && c.muted;
  const general = data.filter((c) => !c.pinned && !sectionOf(c) && !mutedApart(c));
  const muted = data.filter((c) => !c.pinned && !sectionOf(c) && mutedApart(c));
  const row = (c: (typeof data)[number]) => <ConversationRow key={c.id} c={c} preview={user.listPreview} />;
  const unreadIn = (list: typeof data) => list.filter((c) => c.unread > 0).length;
  return (
    <ConversationListTools hasUnread={data.some((c) => c.unread > 0)} sections={sections}>
      <div className="px-2 pb-4">
        {pinned.length > 0 && <ListGroup storageKey="pinned" title="Épinglées">{pinned.map(row)}</ListGroup>}
        {sections.map((s, i) => {
          const list = inSection(s.id);
          return (
            <ListGroup key={s.id} storageKey={`s:${s.id}`} dropSection={s.id} title={<SectionHeader id={s.id} name={s.name} count={unreadIn(list)} first={i === 0} last={i === sections.length - 1} />}>
              {list.map(row)}
              {list.length === 0 && <li className="px-3 py-1.5 text-xs text-muted">Glissez une conversation ici, ou utilisez « Déplacer vers » dans son menu.</li>}
            </ListGroup>
          );
        })}
        <ListGroup storageKey="general" dropSection="" title="Conversations">
          {general.map(row)}
          <MoreConversations next={next?.toISOString() ?? null} shown={data.map((c) => c.id)} preview={user.listPreview} mutedApart={user.listMutedSection} />
        </ListGroup>
        {muted.length > 0 && (
          <ListGroup storageKey="muted" title={`En sourdine (${muted.length})`} defaultOpen={false}>
            {muted.map(row)}
          </ListGroup>
        )}
      </div>
    </ConversationListTools>
  );
}

function Panel() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <h1 className="screen-title">Conversation</h1>
        <NewChatLink className="hidden rounded p-1.5 text-muted hover:bg-black/5 hover:text-text md:block" />
      </div>
      <nav className="scrollbar-thin min-h-0 flex-1 overflow-y-auto" aria-label="Conversations">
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
