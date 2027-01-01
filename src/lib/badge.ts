import "server-only";
import { db } from "@/lib/db";
import { unreadByConversation } from "@/lib/chat";
import { unreadActivity } from "@/lib/activity-unread";

/** Ce qui attend la personne : notifications non lues + conversations privées non lues. */
export async function badgeCount(user: { id: string; name: string; activityReadAt: Date }) {
  const [unread, items, quiet] = await Promise.all([
    unreadByConversation(user.id).then((m) => new Map(m)), // copie : des conversations en sont retirées ci-dessous
    unreadActivity(user),
    db.conversationMember.findMany({ where: { userId: user.id, OR: [{ mutedAt: { not: null } }, { hiddenAt: { not: null } }] }, select: { conversationId: true, hiddenAt: true, mutedAt: true, conversation: { select: { lastMessageAt: true } } } }),
  ]);
  // Conversation en sourdine, ou masquée sans nouveau message : ni pastille, ni son (audit du 28/12/2026).
  for (const m of quiet) if (m.mutedAt || (m.hiddenAt && m.conversation.lastMessageAt <= m.hiddenAt)) unread.delete(m.conversationId);
  const conversations = unread.size;
  // Une mention dans une conversation déjà comptée ne compte pas deux fois.
  const activity = items.filter((i) => !(i.kind === "mention" && i.conversationId && unread.has(i.conversationId))).length;
  return { conversations, activity, total: conversations + activity };
}
