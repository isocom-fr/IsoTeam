import "server-only";
import { db } from "@/lib/db";
import { plainText } from "@/lib/emojis";
import { channelLabel } from "@/components/channel-header";
import { findGroupMentions, taskNotificationText } from "@/lib/notify";
import { readableBoardsWhere } from "@/lib/tasks";

export type ActivityKind = "reponse" | "mention" | "reaction" | "publication" | "commentaire" | "affectation" | "deplacement" | "echeance" | "rappel";
/** Origine de la notification : canal d'équipe, conversation (Messages) ou tâche (à venir avec les Tâches). */
export type ActivitySource = "equipe" | "message" | "tache";
export type ActivityItem = {
  key: string;
  kind: ActivityKind;
  source: ActivitySource;
  at: Date;
  who: { id?: string; name: string; avatarColor: string };
  text: string;
  /** Fil de canal, ou « c:<id> » pour une conversation */
  threadId: string;
  /** Conversation à ouvrir et message à mettre en évidence (source « message ») */
  conversationId?: string;
  messageId?: string;
  /** Emplacement : équipe › canal, ou « Messages » › titre de la conversation */
  team: string;
  channel: string;
  emoji?: string;
  /** Tâches : carte concernée et tableau */
  cardId?: string;
  boardId?: string;
  /** Phrase déjà rédigée (tâches) */
  verb?: string;
  /** Mention collective (@canal, @équipe, @groupe) plutôt que nominative */
  via?: string;
  read: boolean;
};

const SINCE_DAYS = 30;

/**
 * Réponses, mentions (nominatives et collectives), réactions, tâches et rappels des `days` derniers jours
 * (30 par défaut ; « Plus anciens » dans Activité élargit la période), avec leur état lu / non lu.
 */
export async function loadActivity(user: { id: string; name: string; activityReadAt: Date }, opts: { days?: number } = {}): Promise<ActivityItem[]> {
  const userId = user.id;
  const days = Math.min(366, Math.max(SINCE_DAYS, opts.days ?? SINCE_DAYS));
  // Plafonds de chaque source proportionnels à la période.
  const scale = Math.ceil(days / SINCE_DAYS);
  const since = new Date(Date.now() - days * 86400000);
  const [teamIds, myGroups] = await Promise.all([
    db.membership.findMany({ where: { userId }, select: { teamId: true } }).then((r) => r.map((m) => m.teamId)),
    db.mentionGroup.findMany({ where: { members: { some: { userId } } }, select: { handle: true } }),
  ]);
  const alive = { deletedAt: null, NOT: { parent: { is: { deletedAt: { not: null } } } } };
  const inMyTeams = { channel: { teamId: { in: teamIds } }, ...alive };
  const loc = { channel: { include: { team: true } }, author: true } as const;
  const tokens = [user.name, "canal", "équipe", "equipe", ...myGroups.map((g) => g.handle)];

  const inMyConversations = { conversation: { members: { some: { userId } } }, deletedAt: null };
  const conv = { conversation: { include: { members: { include: { user: { select: { id: true, name: true } } } } } } } as const;
  const follows = await db.channelFollow.findMany({ where: { userId, channel: { teamId: { in: teamIds } } }, select: { channelId: true, createdAt: true } });
  const [replies, mentionCandidates, reactions, chatMentionCandidates, chatReactions, posts, taskNotifs, reminders] = await Promise.all([
    db.message.findMany({
      where: {
        ...inMyTeams,
        createdAt: { gte: since },
        authorId: { not: userId },
        parent: { OR: [{ authorId: userId }, { replies: { some: { authorId: userId } } }], threadMutes: { none: { userId } } },
      },
      include: loc,
      orderBy: { createdAt: "desc" },
      take: 60 * scale,
    }),
    db.message.findMany({
      where: { ...inMyTeams, createdAt: { gte: since }, authorId: { not: userId }, OR: tokens.map((t) => ({ body: { contains: `@${t}`, mode: "insensitive" as const } })) },
      include: loc,
      orderBy: { createdAt: "desc" },
      take: 80 * scale,
    }),
    db.reaction.findMany({
      where: { createdAt: { gte: since }, userId: { not: userId }, message: { authorId: userId, ...inMyTeams } },
      include: { user: true, message: { include: { channel: { include: { team: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 60 * scale,
    }),
    // Messages : mentions nominatives dans les conversations de groupe, réactions à mes messages.
    db.chatMessage.findMany({
      where: { ...inMyConversations, createdAt: { gte: since }, authorId: { not: userId }, body: { contains: `@${user.name}`, mode: "insensitive" } },
      include: { author: true, ...conv },
      orderBy: { createdAt: "desc" },
      take: 60 * scale,
    }),
    db.chatReaction.findMany({
      where: { createdAt: { gte: since }, userId: { not: userId }, message: { authorId: userId, ...inMyConversations } },
      include: { user: true, message: { include: conv } },
      orderBy: { createdAt: "desc" },
      take: 60 * scale,
    }),
    // Canaux suivis : nouvelles publications (pas les réponses) depuis le début du suivi.
    follows.length
      ? db.message.findMany({
          where: {
            ...alive,
            parentId: null,
            authorId: { not: userId },
            OR: follows.map((f) => ({ channelId: f.channelId, createdAt: { gte: f.createdAt > since ? f.createdAt : since } })),
          },
          include: loc,
          orderBy: { createdAt: "desc" },
          take: 60 * scale,
        })
      : Promise.resolve([]),
    // Tâches : notifications enregistrées, seulement pour les cartes encore visibles.
    db.taskNotification.findMany({
      where: { userId, createdAt: { gte: since }, card: { board: readableBoardsWhere(userId), trashedAt: null } },
      include: {
        creator: { select: { name: true, avatarColor: true } },
        comment: { select: { text: true } },
        card: { select: { id: true, name: true, boardId: true, board: { select: { name: true, project: { select: { name: true, ownerId: true } } } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 80 * scale,
    }),
    // « Rappelez-le moi » : rappels arrivés à échéance.
    db.reminder.findMany({
      where: { userId, sentAt: { gte: since } },
      include: {
        message: { include: loc },
        chatMessage: { include: { author: true, ...conv } },
      },
      orderBy: { sentAt: "desc" },
      take: 40 * scale,
    }),
  ]);
  const convLabel = (c: { title: string | null; members: { user: { id: string; name: string } }[] }) =>
    c.title || c.members.filter((m) => m.user.id !== userId).map((m) => m.user.name).join(", ") || "Conversation";

  // Vérification fine des mentions (« @prod » ne doit pas répondre à « @production »).
  const mentions = mentionCandidates.flatMap((m) => {
    const hits = findGroupMentions(m.body, tokens);
    if (hits.size === 0) return [];
    const via = hits.has(user.name) ? undefined : [...hits][0];
    return [{ m, via }];
  });

  const mentionIds = new Set(mentions.map(({ m }) => m.id));
  const items: Omit<ActivityItem, "read">[] = [
    ...mentions.map(({ m, via }) => ({
      key: `m-${m.id}`,
      kind: "mention" as const,
      source: "equipe" as const,
      at: m.createdAt,
      who: m.author,
      text: m.subject ? `${m.subject} · ${plainText(m.body)}` : plainText(m.body),
      threadId: m.parentId ?? m.id,
      team: m.channel.team.name,
      channel: channelLabel(m.channel),
      via: via === "equipe" ? "équipe" : via,
    })),
    ...posts
      .filter((m) => !mentionIds.has(m.id))
      .map((m) => ({
        key: `p-${m.id}`,
        kind: "publication" as const,
        source: "equipe" as const,
        at: m.createdAt,
        who: m.author,
        text: m.subject ? `${m.subject} · ${plainText(m.body)}` : plainText(m.body) || "a partagé un fichier",
        threadId: m.id,
        team: m.channel.team.name,
        channel: channelLabel(m.channel),
      })),
    ...replies
      .filter((m) => !mentionIds.has(m.id))
      .map((m) => ({
        key: `r-${m.id}`,
        kind: "reponse" as const,
        source: "equipe" as const,
        at: m.createdAt,
        who: m.author,
        text: plainText(m.body) || "a partagé un fichier",
        threadId: m.parentId!,
        team: m.channel.team.name,
        channel: channelLabel(m.channel),
      })),
    ...reactions.map((r) => ({
      key: `x-${r.id}`,
      kind: "reaction" as const,
      source: "equipe" as const,
      at: r.createdAt,
      who: r.user,
      text: r.message.subject || plainText(r.message.body),
      threadId: r.message.parentId ?? r.message.id,
      team: r.message.channel.team.name,
      channel: channelLabel(r.message.channel),
      emoji: r.emoji,
    })),
    ...chatMentionCandidates
      .filter((m) => findGroupMentions(m.body, [user.name]).size > 0)
      .map((m) => ({
        key: `cm-${m.id}`,
        kind: "mention" as const,
        source: "message" as const,
        at: m.createdAt,
        who: m.author,
        text: plainText(m.body),
        threadId: `c:${m.conversationId}`,
        conversationId: m.conversationId,
        messageId: m.id,
        team: "Messages",
        channel: convLabel(m.conversation),
      })),
    ...chatReactions.map((r) => ({
      key: `cx-${r.id}`,
      kind: "reaction" as const,
      source: "message" as const,
      at: r.createdAt,
      who: r.user,
      text: plainText(r.message.body) || "un fichier",
      threadId: `c:${r.message.conversationId}`,
      conversationId: r.message.conversationId,
      messageId: r.messageId,
      team: "Messages",
      channel: convLabel(r.message.conversation),
      emoji: r.emoji,
    })),
    ...taskNotifs.map((n) => {
      const who = n.creator ?? { name: "Quelqu’un", avatarColor: "#6b7280" };
      const kind = n.type === "mention" ? "mention" : n.type === "comment" ? "commentaire" : n.type === "addMember" ? "affectation" : n.type === "dueSoon" ? "echeance" : "deplacement";
      return {
        key: `t-${n.id}`,
        kind: kind as ActivityKind,
        source: "tache" as const,
        at: n.createdAt,
        who,
        text: n.comment ? `${n.card.name} · ${plainText(n.comment.text)}` : n.card.name,
        verb: taskNotificationText(n.type, who.name, n.card.name, (n.data ?? {}) as { toList?: string }).verb,
        threadId: `t:${n.card.id}`,
        cardId: n.card.id,
        boardId: n.card.boardId,
        team: n.card.board.project.ownerId ? "Mes tâches" : n.card.board.project.name,
        channel: n.card.board.name,
      };
    }),
  ];
  for (const r of reminders) {
    const at = r.sentAt ?? r.remindAt;
    if (r.message && !r.message.deletedAt)
      items.push({
        key: `rp-${r.id}`,
        kind: "rappel",
        source: "equipe",
        at,
        who: r.message.author,
        text: r.message.subject ? `${r.message.subject} · ${plainText(r.message.body)}` : plainText(r.message.body),
        threadId: r.message.parentId ?? r.message.id,
        team: r.message.channel.team.name,
        channel: channelLabel(r.message.channel),
        verb: "Rappel",
      });
    else if (r.chatMessage && !r.chatMessage.deletedAt && r.chatMessage.conversation.members.some((m) => m.user.id === userId))
      items.push({
        key: `rp-${r.id}`,
        kind: "rappel",
        source: "message",
        at,
        who: r.chatMessage.author,
        text: plainText(r.chatMessage.body),
        threadId: `c:${r.chatMessage.conversationId}`,
        conversationId: r.chatMessage.conversationId,
        messageId: r.chatMessage.id,
        team: "Messages",
        channel: convLabel(r.chatMessage.conversation),
        verb: "Rappel",
      });
  }
  const sorted = items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 80);
  const states = new Map(
    (await db.activityState.findMany({ where: { userId, key: { in: sorted.map((i) => i.key) } } })).map((s) => [s.key, s.read]),
  );
  return sorted.map((i) => ({ ...i, read: states.get(i.key) ?? i.at <= user.activityReadAt }));
}
