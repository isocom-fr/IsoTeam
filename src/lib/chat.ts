import "server-only";
import { notFound } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

type MemberLite = { id: string; name: string; avatarColor: string; title?: string | null };

/** Titre affiché : nom du groupe, sinon les autres participants. */
export function conversationTitle(c: { title: string | null; isGroup: boolean; members: { user: MemberLite }[] }, viewerId: string) {
  if (c.title) return c.title;
  const others = c.members.map((m) => m.user).filter((u) => u.id !== viewerId);
  if (others.length === 0) {
    const me = c.members.find((m) => m.user.id === viewerId)?.user;
    return me ? `${me.name} (vous)` : "Vous seul";
  }
  if (!c.isGroup) return others[0].name;
  return others.map((u) => u.name.split(" ")[0]).join(", ");
}

/** Les autres membres ; pour une conversation avec soi-même, la personne elle-même (avatar, en-tête). */
export function otherMembers(c: { members: { user: MemberLite }[] }, viewerId: string) {
  const all = c.members.map((m) => m.user);
  const others = all.filter((u) => u.id !== viewerId);
  return others.length > 0 ? others : all;
}

/** Nombre de messages non lus par conversation pour un utilisateur. */
export async function unreadByConversation(userId: string) {
  const rows = await db.$queryRaw<{ conversationId: string; n: bigint }[]>(Prisma.sql`
    SELECT m."conversationId", COUNT(*)::bigint AS n
    FROM "ChatMessage" m
    JOIN "ConversationMember" cm ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId}
    WHERE m."authorId" <> ${userId} AND m."createdAt" > cm."lastReadAt" AND m."deletedAt" IS NULL
    GROUP BY m."conversationId"`);
  const map = new Map(rows.map((r) => [r.conversationId, Number(r.n)]));
  // « Marquer comme non lu » sans message reçu : la conversation compte comme 1 non lu.
  const marked = await db.conversationMember.findMany({ where: { userId, markedUnread: true }, select: { conversationId: true } });
  for (const m of marked) if (!map.has(m.conversationId)) map.set(m.conversationId, 1);
  return map;
}

export async function listConversations(userId: string) {
  const [convs, unread] = await Promise.all([
    db.conversation.findMany({
      where: { members: { some: { userId } } },
      orderBy: { lastMessageAt: "desc" },
      take: 100,
      include: {
        members: { include: { user: { select: { id: true, name: true, avatarColor: true } } }, orderBy: { joinedAt: "asc" } },
        messages: { where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 1, include: { author: { select: { id: true, name: true } } } },
      },
    }),
    unreadByConversation(userId),
  ]);
  const rows = convs.flatMap((c) => {
    const me = c.members.find((m) => m.userId === userId);
    // Masquée : absente tant qu'aucun message n'est arrivé depuis.
    if (me?.hiddenAt && c.lastMessageAt <= me.hiddenAt) return [];
    return [{ ...c, unread: unread.get(c.id) ?? 0, last: c.messages[0] ?? null, pinnedAt: me?.pinnedAt ?? null, mutedAt: me?.mutedAt ?? null }];
  });
  // Épinglées en haut, dans l'ordre d'épinglage ; puis les autres par activité.
  const pinned = rows.filter((c) => c.pinnedAt).sort((a, b) => a.pinnedAt!.getTime() - b.pinnedAt!.getTime());
  return [...pinned, ...rows.filter((c) => !c.pinnedAt)];
}

export async function getConversationForUser(id: string, userId: string) {
  const conv = await db.conversation.findFirst({
    where: { id, members: { some: { userId } } },
    include: { members: { include: { user: true }, orderBy: { joinedAt: "asc" } } },
  });
  if (!conv) notFound();
  return conv;
}

export async function requireConversationMember(conversationId: string, userId: string) {
  const m = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
  if (!m) throw new Error("Vous ne participez pas à cette conversation.");
  return m;
}
