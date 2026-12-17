import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { plainText } from "@/lib/emojis";
import { pendingProposals } from "@/lib/mcp/proposals";
import { ProposalCards } from "@/components/client/proposals";

const excerpt = (s: string) => {
  const t = plainText(s).replace(/\s+/g, " ").trim();
  return t.length > 60 ? `${t.slice(0, 60)}…` : t;
};

/** Lot E3 : propositions de l'agent en attente, au-dessus de la zone de saisie (conversation, canal ou fil). */
export async function ProposalSlot({ userId, where }: { userId: string; where: Prisma.McpProposalWhereInput }) {
  const items = (await pendingProposals(userId, { kind: { in: ["message", "reaction"] }, ...where })).slice(0, 10);
  if (!items.length) return null;
  const chatIds = items.filter((p) => p.kind === "reaction" && p.conversationId && p.messageId).map((p) => p.messageId!);
  const postIds = items.flatMap((p) => (p.kind === "reaction" && p.channelId && p.messageId ? [p.messageId] : p.parentId ? [p.parentId] : []));
  const [chats, posts] = await Promise.all([
    chatIds.length ? db.chatMessage.findMany({ where: { id: { in: chatIds } }, select: { id: true, body: true, author: { select: { name: true } } } }) : [],
    postIds.length ? db.message.findMany({ where: { id: { in: postIds } }, select: { id: true, body: true, subject: true, author: { select: { name: true } } } }) : [],
  ]);
  const msg = new Map([...chats, ...posts].map((m) => [m.id, m]));
  return (
    <ProposalCards
      items={items.map((p) => {
        const target = p.messageId ? msg.get(p.messageId) : undefined;
        const parent = p.parentId ? msg.get(p.parentId) : undefined;
        const context =
          p.kind === "reaction" && target
            ? `au message de ${target.author.name} « ${excerpt(target.body)} »`
            : parent && !where.parentId
              ? `réponse au fil « ${excerpt(("subject" in parent && typeof parent.subject === "string" && parent.subject) || parent.body)} »`
              : null;
        return { id: p.id, tokenName: p.tokenName, kind: p.kind, content: p.content ?? "", context };
      })}
    />
  );
}
