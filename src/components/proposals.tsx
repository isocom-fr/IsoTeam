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
export async function ProposalSlot({ userId, where, cards = false }: { userId: string; where: Prisma.McpProposalWhereInput; cards?: boolean }) {
  const items = (await pendingProposals(userId, { kind: { in: cards ? ["card_members", "comment"] : ["message", "reaction"] }, ...where })).slice(0, 10);
  if (!items.length) return null;
  const chatIds = items.filter((p) => p.kind === "reaction" && p.conversationId && p.messageId).map((p) => p.messageId!);
  const postIds = items.flatMap((p) => (p.kind === "reaction" && p.channelId && p.messageId ? [p.messageId] : p.parentId ? [p.parentId] : []));
  const [chats, posts] = await Promise.all([
    chatIds.length ? db.chatMessage.findMany({ where: { id: { in: chatIds } }, select: { id: true, body: true, author: { select: { name: true } } } }) : [],
    postIds.length ? db.message.findMany({ where: { id: { in: postIds } }, select: { id: true, body: true, subject: true, author: { select: { name: true } } } }) : [],
  ]);
  const msg = new Map([...chats, ...posts].map((m) => [m.id, m]));
  // Propositions de cartes vues hors de la carte (Activité) : nom de la carte et lien.
  const cardIds = cards && typeof where.cardId !== "string" ? [...new Set(items.map((p) => p.cardId).filter((x): x is string => !!x))] : [];
  const cardRows = cardIds.length ? await db.taskCard.findMany({ where: { id: { in: cardIds } }, select: { id: true, name: true, boardId: true } }) : [];
  const cardOf = new Map(cardRows.map((c) => [c.id, c]));
  return (
    <ProposalCards
      items={items.map((p) => {
        const target = p.messageId ? msg.get(p.messageId) : undefined;
        const parent = p.parentId ? msg.get(p.parentId) : undefined;
        const card = p.cardId ? cardOf.get(p.cardId) : undefined;
        const context =
          card
            ? `sur la carte « ${card.name} »`
            : p.kind === "card_members"
              ? "affecter à cette carte"
              : p.kind === "comment"
                ? "commentaire sur cette carte"
                : p.kind === "reaction" && target
            ? `au message de ${target.author.name} « ${excerpt(target.body)} »`
            : parent && !where.parentId
              ? `réponse au fil « ${excerpt(("subject" in parent && typeof parent.subject === "string" && parent.subject) || parent.body)} »`
              : null;
        return { id: p.id, tokenName: p.tokenName, kind: p.kind, content: p.content ?? "", post: p.kind === "message" && !!p.channelId && !p.parentId, context, href: card ? `/taches/b/${card.boardId}?carte=${card.id}` : null };
      })}
    />
  );
}
