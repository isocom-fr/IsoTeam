import "server-only";
import { plainText } from "@/lib/emojis";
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

/** Conversations par page dans la liste. */
export const LIST_PAGE = 50;

/**
 * Liste des conversations, par pages de LIST_PAGE (curseur : date du dernier message).
 * Première page : on y ajoute toutes les épinglées et toutes les non lues, pour que l'ordre et le filtre « Non lus » soient justes.
 * Les conversations masquées n'apparaissent pas tant qu'aucun message n'est arrivé depuis.
 */
export async function listConversations(userId: string, opts: { before?: Date } = {}) {
  const include = {
    members: { include: { user: { select: { id: true, name: true, avatarColor: true } } }, orderBy: { joinedAt: "asc" as const } },
    messages: { where: { deletedAt: null }, orderBy: { createdAt: "desc" as const }, take: 1, include: { author: { select: { id: true, name: true } } } },
  };
  const [page, unread] = await Promise.all([
    db.conversation.findMany({
      where: { members: { some: { userId } }, ...(opts.before ? { lastMessageAt: { lt: opts.before } } : {}) },
      orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
      take: LIST_PAGE + 1,
      include,
    }),
    unreadByConversation(userId),
  ]);
  const hasMore = page.length > LIST_PAGE;
  const pageRows = page.slice(0, LIST_PAGE);
  let extra: typeof page = [];
  if (!opts.before) {
    const shown = new Set(pageRows.map((c) => c.id));
    const unreadIds = [...unread].filter(([, n]) => n > 0).map(([id]) => id);
    extra = await db.conversation.findMany({
      where: {
        id: { notIn: [...shown] },
        OR: [{ id: { in: unreadIds } }, { members: { some: { userId, pinnedAt: { not: null } } } }],
        members: { some: { userId } },
      },
      include,
    });
  }
  const rows = [...pageRows, ...extra].flatMap((c) => {
    const me = c.members.find((m) => m.userId === userId);
    // Masquée : absente tant qu'aucun message n'est arrivé depuis.
    if (me?.hiddenAt && c.lastMessageAt <= me.hiddenAt) return [];
    return [{ ...c, unread: unread.get(c.id) ?? 0, last: c.messages[0] ?? null, pinnedAt: me?.pinnedAt ?? null, mutedAt: me?.mutedAt ?? null }];
  });
  // Épinglées en haut, dans l'ordre d'épinglage ; puis les autres par activité.
  const pinned = rows.filter((c) => c.pinnedAt).sort((a, b) => a.pinnedAt!.getTime() - b.pinnedAt!.getTime());
  const rest = rows.filter((c) => !c.pinnedAt).sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime());
  return { rows: [...pinned, ...rest], next: hasMore ? pageRows.at(-1)!.lastMessageAt : null };
}

/** Données simples d'une ligne de la liste (voir ConversationRow). */
export function conversationRowData(c: Awaited<ReturnType<typeof listConversations>>["rows"][number], userId: string) {
  const preview = c.last
    ? `${c.last.author.id === userId ? "Vous : " : c.isGroup ? `${c.last.author.name.split(" ")[0]} : ` : ""}${plainText(c.last.body)}`
    : "Aucun message";
  return {
    id: c.id,
    title: conversationTitle(c, userId),
    isGroup: c.isGroup,
    others: otherMembers(c, userId),
    photoId: c.photoAt ? `${c.id}?v=${c.photoAt.getTime()}` : null,
    preview,
    lastMessageAt: c.lastMessageAt.toISOString(),
    unread: c.unread,
    pinned: !!c.pinnedAt,
    muted: !!c.mutedAt,
  };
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
