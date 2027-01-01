import "server-only";
import { cache } from "react";
import { plainText } from "@/lib/emojis";
import { notFound } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { findGroupMentions } from "@/lib/notify";
import { UserError } from "@/lib/user-error";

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

/**
 * Nombre de messages non lus par conversation pour un utilisateur ; une seule lecture par requête (mise en page, liste, Accueil).
 * Une recherche indexée par conversation : la jointure d'avant lisait tous les messages de mes conversations.
 * « Marquer comme non lu » sans message reçu : la conversation compte comme 1 non lu. Ne pas modifier la Map renvoyée.
 */
export const unreadByConversation = cache(async (userId: string) => {
  const rows = await db.$queryRaw<{ id: string; n: number }[]>(Prisma.sql`
    SELECT cm."conversationId" AS id, x.n
    FROM "ConversationMember" cm
    CROSS JOIN LATERAL (
      SELECT COUNT(*)::int AS n FROM "ChatMessage" m
      WHERE m."conversationId" = cm."conversationId" AND m."createdAt" > cm."lastReadAt" AND (cm."historyFrom" IS NULL OR m."createdAt" >= cm."historyFrom")
        AND m."authorId" <> ${userId} AND m."deletedAt" IS NULL AND m."kind" = 'message'
    ) x
    WHERE cm."userId" = ${userId} AND (x.n > 0 OR cm."markedUnread")`);
  return new Map(rows.map((r) => [r.id, r.n || 1]));
});

/** Conversations où des messages non lus me mentionnent (@Prénom Nom). */
export async function unreadMentionConversations(user: { id: string; name: string }) {
  const rows = await db.$queryRaw<{ conversationId: string; body: string }[]>(Prisma.sql`
    SELECT x."conversationId", x."body"
    FROM "ConversationMember" cm
    CROSS JOIN LATERAL (
      SELECT m."conversationId", m."body" FROM "ChatMessage" m
      WHERE m."conversationId" = cm."conversationId" AND m."createdAt" > cm."lastReadAt" AND (cm."historyFrom" IS NULL OR m."createdAt" >= cm."historyFrom")
        AND m."authorId" <> ${user.id} AND m."deletedAt" IS NULL AND m."kind" = 'message'
        AND m."body" ILIKE ${"%@" + user.name.replace(/[%_\\]/g, "") + "%"}
      LIMIT 500
    ) x
    WHERE cm."userId" = ${user.id}
    LIMIT 500`);
  return new Set(rows.filter((r) => findGroupMentions(r.body, [user.name]).size > 0).map((r) => r.conversationId));
}

/**
 * Messages antérieurs à l'historique partagé avec la personne (« Ne pas inclure l'historique ») : à exclure de toute
 * liste de messages. S'utilise dans un `where` : `...(await hiddenHistory(userId))`.
 */
export async function hiddenHistory(userId: string): Promise<{ NOT?: { conversationId: string; createdAt: { lt: Date } }[] }> {
  const limited = await db.conversationMember.findMany({ where: { userId, historyFrom: { not: null } }, select: { conversationId: true, historyFrom: true } });
  return limited.length ? { NOT: limited.map((m) => ({ conversationId: m.conversationId, createdAt: { lt: m.historyFrom! } })) } : {};
}

/**
 * Dernier message de chaque conversation, visible par la personne. Une recherche indexée par conversation : `take: 1`
 * dans un `include` faisait lire à Prisma tout l'historique de toutes les conversations (audit du 28/12/2026).
 */
export async function lastMessages(conversationIds: string[], userId: string, opts: { withDeleted: boolean }) {
  if (conversationIds.length === 0) return new Map<string, LastMessage>();
  const ids = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT x."id" FROM "ConversationMember" cm
    CROSS JOIN LATERAL (
      SELECT m."id" FROM "ChatMessage" m
      WHERE m."conversationId" = cm."conversationId" AND m."kind" = 'message'
        AND (cm."historyFrom" IS NULL OR m."createdAt" >= cm."historyFrom")
        ${opts.withDeleted ? Prisma.empty : Prisma.sql`AND m."deletedAt" IS NULL`}
      ORDER BY m."createdAt" DESC LIMIT 1
    ) x
    WHERE cm."userId" = ${userId} AND cm."conversationId" IN (${Prisma.join(conversationIds)})`);
  const rows = await db.chatMessage.findMany({ where: { id: { in: ids.map((r) => r.id) } }, include: LAST_INCLUDE });
  return new Map<string, LastMessage>(rows.map((m) => [m.conversationId, m]));
}
const LAST_INCLUDE = { author: { select: { id: true, name: true } }, files: { select: { mimeType: true }, take: 5 } } as const;
type LastMessage = Prisma.ChatMessageGetPayload<{ include: typeof LAST_INCLUDE }>;

/** Conversations par page dans la liste. */
export const LIST_PAGE = 50;

/**
 * Liste des conversations, par pages de LIST_PAGE (curseur : date du dernier message).
 * Première page : on y ajoute toutes les épinglées et toutes les non lues, pour que l'ordre et le filtre « Non lus » soient justes.
 * Les conversations masquées n'apparaissent pas tant qu'aucun message n'est arrivé depuis.
 */
export async function listConversations(user: { id: string; name: string }, opts: { before?: Date } = {}) {
  const userId = user.id;
  const include = {
    members: { include: { user: { select: { id: true, name: true, avatarColor: true } } }, orderBy: { joinedAt: "asc" as const } },
  };
  const [page, unread, mentioned] = await Promise.all([
    db.conversation.findMany({
      where: { members: { some: { userId } }, ...(opts.before ? { lastMessageAt: { lt: opts.before } } : {}) },
      orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
      take: LIST_PAGE + 1,
      include,
    }),
    unreadByConversation(userId),
    unreadMentionConversations(user),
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
        // Non lues, épinglées, rangées dans une section ou en sourdine : toujours présentes, pour que les sections soient complètes.
        OR: [
          { id: { in: unreadIds } },
          { members: { some: { userId, OR: [{ pinnedAt: { not: null } }, { sectionId: { not: null } }, { mutedAt: { not: null } }] } } },
        ],
        members: { some: { userId } },
      },
      include,
    });
  }
  // Dernier message, supprimé compris (l'aperçu indique alors « Ce message a été supprimé »).
  const last = await lastMessages([...pageRows, ...extra].map((c) => c.id), userId, { withDeleted: true });
  const rows = [...pageRows, ...extra].flatMap((c) => {
    const me = c.members.find((m) => m.userId === userId);
    // Masquée : absente tant qu'aucun message n'est arrivé depuis.
    if (me?.hiddenAt && c.lastMessageAt <= me.hiddenAt) return [];
    return [{ ...c, unread: unread.get(c.id) ?? 0, mention: mentioned.has(c.id), last: last.get(c.id) ?? null, pinnedAt: me?.pinnedAt ?? null, mutedAt: me?.mutedAt ?? null, sectionId: me?.sectionId ?? null }];
  });
  // Épinglées en haut, dans l'ordre d'épinglage ; puis les autres par activité.
  const pinned = rows.filter((c) => c.pinnedAt).sort((a, b) => a.pinnedAt!.getTime() - b.pinnedAt!.getTime());
  const rest = rows.filter((c) => !c.pinnedAt).sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime());
  return { rows: [...pinned, ...rest], next: hasMore ? pageRows.at(-1)!.lastMessageAt : null };
}

/**
 * Aperçu lisible du dernier message d'une conversation : « Vous : texte », « Marine : texte »,
 * « Ce message a été supprimé », « A envoyé un GIF », « Vous avez envoyé une image »…
 */
export function messagePreview(
  m: { body: string; deletedAt: Date | null; author: { id: string; name: string }; files?: { mimeType: string }[] },
  userId: string,
  isGroup: boolean,
) {
  const mine = m.author.id === userId;
  const first = m.author.name.split(" ")[0];
  if (m.deletedAt) return "Ce message a été supprimé";
  const lines = plainText(m.body).split("\n").map((l) => l.trim()).filter(Boolean);
  const text = lines.filter((l) => l !== "[GIF]").join(" ");
  if (text) return `${mine ? "Vous : " : isGroup ? `${first} : ` : ""}${text}`;
  const files = m.files ?? [];
  const what = lines.length
    ? "un GIF"
    : files.length > 1
      ? `${files.length} fichiers`
      : files[0]?.mimeType.startsWith("image/")
        ? "une image"
        : files.length
          ? "un fichier"
          : "un message";
  return mine ? `Vous avez envoyé ${what}` : `${isGroup ? `${first} a` : "A"} envoyé ${what}`;
}

/** Données simples d'une ligne de la liste (voir ConversationRow). */
export function conversationRowData(c: Awaited<ReturnType<typeof listConversations>>["rows"][number], userId: string) {
  const preview = c.last ? messagePreview(c.last, userId, c.isGroup) : "Aucun message";
  return {
    id: c.id,
    title: conversationTitle(c, userId),
    isGroup: c.isGroup,
    others: otherMembers(c, userId),
    photoId: c.photoAt ? `${c.id}?v=${c.photoAt.getTime()}` : null,
    preview,
    // Heure du message affiché en aperçu (un message supprimé puis effacé ne laisse pas son heure).
    lastMessageAt: (c.last?.createdAt ?? c.lastMessageAt).toISOString(),
    unread: c.unread,
    mention: c.mention,
    pinned: !!c.pinnedAt,
    muted: !!c.mutedAt,
    sectionId: c.sectionId,
    /** Noms des participants, pour le filtre texte de la liste. */
    names: c.members.map((m) => m.user.name).join(" "),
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

export const INACTIVE_PEER = "Ce compte est désactivé : vous ne pouvez plus lui envoyer de messages.";

/**
 * Conversation à deux avec un compte désactivé ou supprimé : plus aucun envoi (message, fichier, transfert,
 * message programmé). Les groupes restent ouverts aux autres participants.
 */
export async function assertConversationWritable(conversationId: string) {
  const c = await db.conversation.findUnique({ where: { id: conversationId }, select: { isGroup: true, members: { select: { user: { select: { active: true } } } } } });
  if (c && !c.isGroup && c.members.length === 2 && c.members.some((m) => !m.user.active)) throw new UserError(INACTIVE_PEER);
}

export async function requireConversationMember(conversationId: string, userId: string) {
  const m = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
  if (!m) throw new UserError("Vous ne participez pas à cette conversation.");
  return m;
}

/**
 * Message de conversation visible par la personne : membre, et message postérieur à son « historique partagé »
 * (ajoutée sans l'historique, audit du 23/12/2026). Sinon, le message est traité comme absent.
 */
export async function requireChatMessageAccess(msg: { conversationId: string; createdAt: Date }, userId: string) {
  const m = await requireConversationMember(msg.conversationId, userId);
  if (m.historyFrom && msg.createdAt < m.historyFrom) throw new UserError("Ce message n’existe plus.");
  return m;
}

/** Conversation masquée rouverte : elle revient dans ma liste, sauf si elle vient d'être masquée (page encore ouverte qui se recharge). */
export async function unhideConversation(conversationId: string, userId: string) {
  await db.conversationMember.updateMany({ where: { conversationId, userId, hiddenAt: { lt: new Date(Date.now() - 5000) } }, data: { hiddenAt: null } });
}
