import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { channelVisibleWhere, messageVisibleWhere } from "@/lib/channel-access";
import { plainText } from "@/lib/emojis";
import { normSearch } from "@/lib/search-norm";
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
  /** Canal concerné (sources de canal) : « Gérer les notifications » du menu */
  channelId?: string;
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
const cachedActivity = cache(loadActivityUncached);
/** Notifications de la personne (voir loadActivityUncached), une seule fois par requête pour une même période. */
export function loadActivity(user: { id: string; name: string; activityReadAt: Date }, days: number = SINCE_DAYS) {
  return cachedActivity(user, Math.min(366, Math.max(SINCE_DAYS, days)));
}

/**
 * Mémorisé par requête (audit du 23/12/2026) : la barre latérale, l'Accueil et Activité le demandaient chacun
 * (une dizaine de requêtes SQL à chaque fois). `days` est un nombre pour que deux appels identiques se reconnaissent.
 */
async function loadActivityUncached(user: { id: string; name: string; activityReadAt: Date }, daysWanted: number = SINCE_DAYS): Promise<ActivityItem[]> {
  const userId = user.id;
  const days = Math.min(366, Math.max(SINCE_DAYS, daysWanted));
  // Plafonds de chaque source proportionnels à la période.
  const scale = Math.ceil(days / SINCE_DAYS);
  const since = new Date(Date.now() - days * 86400000);
  const [teamIds, myGroups] = await Promise.all([
    db.membership.findMany({ where: { userId }, select: { teamId: true } }).then((r) => r.map((m) => m.teamId)),
    db.mentionGroup.findMany({ where: { members: { some: { userId } } }, select: { handle: true } }),
  ]);
  const alive = { deletedAt: null, NOT: { parent: { is: { deletedAt: { not: null } } } } };
  // Canaux privés (lot C6) : rien d'un canal dont la personne n'est pas membre.
  const inMyTeams = { channel: { teamId: { in: teamIds }, ...channelVisibleWhere(userId) }, ...alive };
  const loc = { channel: { include: { team: true } }, author: true } as const;
  const tokens = [user.name, "canal", "équipe", "equipe", ...myGroups.map((g) => g.handle)];

  const inMyConversations = { conversation: { members: { some: { userId } } }, deletedAt: null };
  const conv = { conversation: { include: { members: { include: { user: { select: { id: true, name: true } } } } } } } as const;
  // Notifications du canal (lot C3) : « all » = publications et réponses, « posts » = publications, « off » = pas même @canal.
  const levels = await db.channelState.findMany({ where: { userId, notifLevel: { in: ["all", "posts", "off"] }, channel: { teamId: { in: teamIds } } }, select: { channelId: true, notifLevel: true } });
  const follows = levels.filter((l) => l.notifLevel !== "off");
  const allIds = levels.filter((l) => l.notifLevel === "all").map((l) => l.channelId);
  const offIds = new Set(levels.filter((l) => l.notifLevel === "off").map((l) => l.channelId));
  const [replies, mentionCandidates, reactions, chatMentionCandidates, chatReactions, posts, taskNotifs, reminders] = await Promise.all([
    db.message.findMany({
      where: {
        ...inMyTeams,
        createdAt: { gte: since },
        authorId: { not: userId },
        parent: { OR: [{ authorId: userId }, { replies: { some: { authorId: userId } } }, { threadFollows: { some: { userId } } }], threadMutes: { none: { userId } } },
      },
      include: { ...loc, parent: { select: { authorId: true } } },
      orderBy: { createdAt: "desc" },
      take: 60 * scale,
    }),
    // Mentions : colonne de recherche normalisée (minuscules, sans accents), indexée par trigrammes (audit du 23/12/2026).
    db.message.findMany({
      where: { ...inMyTeams, createdAt: { gte: since }, authorId: { not: userId }, OR: [...new Set(tokens.map((t) => normSearch(`@${t}`)))].map((t) => ({ searchText: { contains: t } })) },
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
    // Canaux suivis : nouvelles publications (et réponses pour « Toutes les publications et réponses »).
    follows.length
      ? db.message.findMany({
          where: {
            ...alive,
            ...messageVisibleWhere(userId),
            authorId: { not: userId },
            createdAt: { gte: since },
            OR: [{ channelId: { in: follows.map((f) => f.channelId) }, parentId: null }, ...(allIds.length ? [{ channelId: { in: allIds } }] : [])],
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
    // Seulement les messages encore accessibles : équipe, canal privé, conversation (audit du 23/12/2026).
    db.reminder.findMany({
      where: {
        userId,
        sentAt: { gte: since },
        OR: [{ message: { is: { channel: { teamId: { in: teamIds }, ...channelVisibleWhere(userId) } } } }, { chatMessage: { is: { conversation: { members: { some: { userId } } } } } }],
      },
      include: {
        message: { include: loc },
        chatMessage: { include: { author: true, ...conv } },
      },
      orderBy: { sentAt: "desc" },
      take: 40 * scale,
    }),
  ]);
  // Réponses d'un fil que je n'ai pas lancé : seulement celles arrivées après ma première réponse ou après
  // « Suivre la conversation » (pas les réponses antérieures des autres participants, lot F).
  // Auteur de la publication lu avec la réponse (plus de requête à part, audit du 23/12/2026).
  const startedByOthers = [...new Set(replies.filter((r) => r.parentId && r.parent?.authorId !== userId).map((r) => r.parentId!))];
  const [firstMine, explicit] = startedByOthers.length
    ? await Promise.all([
        db.message.groupBy({ by: ["parentId"], where: { parentId: { in: startedByOthers }, authorId: userId }, _min: { createdAt: true } }),
        db.threadFollow.findMany({ where: { userId, messageId: { in: startedByOthers } }, select: { messageId: true, createdAt: true } }),
      ])
    : [[], []];
  const joinedAt = new Map<string, Date>();
  const join = (id: string, at: Date) => { const cur = joinedAt.get(id); if (!cur || at < cur) joinedAt.set(id, at); };
  for (const f of firstMine) join(f.parentId!, f._min.createdAt!);
  for (const f of explicit) join(f.messageId, f.createdAt);
  const othersRoots = new Set(startedByOthers);
  const repliesAfterJoin = replies.filter((r) => !othersRoots.has(r.parentId!) || (joinedAt.has(r.parentId!) && r.createdAt > joinedAt.get(r.parentId!)!));
  const convLabel = (c: { title: string | null; members: { user: { id: string; name: string } }[] }) =>
    c.title || c.members.filter((m) => m.user.id !== userId).map((m) => m.user.name).join(", ") || "Conversation";

  // Vérification fine des mentions (« @prod » ne doit pas répondre à « @production »).
  const mentions = mentionCandidates.flatMap((m) => {
    const hits = findGroupMentions(m.body, tokens);
    // Canal « Désactivé » : les mentions collectives (@canal, @équipe, groupes) sont ignorées, pas les mentions personnelles.
    if (offIds.has(m.channelId) && !hits.has(user.name)) return [];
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
      channelId: m.channel.id,
      via: via === "equipe" ? "équipe" : via,
    })),
    ...posts
      .filter((m) => !mentionIds.has(m.id) && !repliesAfterJoin.some((r) => r.id === m.id))
      .map((m) => ({
        key: `p-${m.id}`,
        kind: m.parentId ? ("reponse" as const) : ("publication" as const),
        ...(m.kind === "announcement" && !m.parentId ? { verb: `${m.author.name.split(" ")[0]} a publié une annonce` } : {}),
        source: "equipe" as const,
        at: m.createdAt,
        who: m.author,
        text: m.headline ? `${m.headline} · ${plainText(m.body)}` : m.subject ? `${m.subject} · ${plainText(m.body)}` : plainText(m.body) || "a partagé un fichier",
        threadId: m.parentId ?? m.id,
        team: m.channel.team.name,
        channel: channelLabel(m.channel),
      channelId: m.channel.id,
      })),
    ...repliesAfterJoin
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
      channelId: m.channel.id,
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
      channelId: r.message.channel.id,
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
        team: "Conversation",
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
      team: "Conversation",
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
      channelId: r.message.channel.id,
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
  const all = items.sort((a, b) => b.at.getTime() - a.at.getTime());
  const rows = await db.activityState.findMany({ where: { userId, key: { in: all.map((i) => i.key) } }, select: { key: true, read: true, dismissed: true } });
  const states = new Map(rows.map((s) => [s.key, s]));
  // « Supprimer » (lot D2) : retirée de ma liste, sans toucher aux autres personnes.
  return all
    .filter((i) => !states.get(i.key)?.dismissed)
    // Plafond proportionnel à la période (audit du 23/12/2026) : « Plus anciens » montre vraiment plus.
    .slice(0, 80 * scale)
    .map((i) => ({ ...i, read: states.get(i.key)?.read ?? i.at <= user.activityReadAt }));
}
