import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { channelVisibleWhere, messageVisibleWhere } from "@/lib/channel-access";
import { plainText } from "@/lib/emojis";
import { ownText } from "@/lib/own-text";
import { hiddenHistory } from "@/lib/chat";
import { normSearch } from "@/lib/search-norm";
import { channelLabel } from "@/components/channel-header";
import { findGroupMentions, taskNotificationText } from "@/lib/notify";
import { readableBoardsWhere } from "@/lib/tasks";

export type ActivityKind = "reponse" | "mention" | "reaction" | "publication" | "commentaire" | "affectation" | "deplacement" | "echeance" | "rappel" | "consigne";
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
  const [teamIds, myGroups, hidden, prefs] = await Promise.all([
    db.membership.findMany({ where: { userId }, select: { teamId: true } }).then((r) => r.map((m) => m.teamId)),
    db.mentionGroup.findMany({ where: { members: { some: { userId } } }, select: { handle: true } }),
    hiddenHistory(userId),
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { followStarted: true, followReplied: true, followMentioned: true } }),
  ]);
  const alive = { deletedAt: null, kind: { not: "deleted" }, NOT: { parent: { is: { deletedAt: { not: null } } } } };
  // Canaux privés (lot C6) : rien d'un canal dont la personne n'est pas membre.
  const inMyTeams = { channel: { teamId: { in: teamIds }, ...channelVisibleWhere(userId) }, ...alive };
  const loc = { channel: { include: { team: true } }, author: true } as const;
  const tokens = [user.name, "canal", "équipe", "equipe", ...myGroups.map((g) => g.handle)];

  // « Ne pas inclure l'historique » : rien d'antérieur à l'arrivée de la personne (audit du 28/12/2026).
  const inMyConversations = { conversation: { members: { some: { userId } } }, deletedAt: null, ...hidden };
  const conv = { conversation: { include: { members: { include: { user: { select: { id: true, name: true } } } } } } } as const;
  // Notifications du canal (lot C3) : « all » = publications et réponses, « posts » = publications, « off » = pas même @canal.
  const levels = await db.channelState.findMany({ where: { userId, notifLevel: { in: ["all", "posts", "off"] }, channel: { teamId: { in: teamIds } } }, select: { channelId: true, notifLevel: true, followedAt: true } });
  const follows = levels.filter((l) => l.notifLevel !== "off");
  const offIds = new Set(levels.filter((l) => l.notifLevel === "off").map((l) => l.channelId));
  // Mêmes règles que les notifications (notify.ts) : réglages de suivi de Mon compte, fil où l'on m'a mentionné,
  // canal « Désactivé » (audit du 28/12/2026 : Activité et notifications se contredisaient).
  const myName = { deletedAt: null, searchText: { contains: normSearch(`@${user.name}`) } };
  const followedThread = [
    { threadFollows: { some: { userId } } },
    ...(prefs.followStarted ? [{ authorId: userId }] : []),
    ...(prefs.followReplied ? [{ replies: { some: { authorId: userId } } }] : []),
    ...(prefs.followMentioned ? [myName, { replies: { some: { ...myName, authorId: { not: userId } } } }] : []),
  ];
  const [replies, mentionCandidates, reactions, chatMentionCandidates, chatReactions, posts, taskNotifs, reminders, asked, channelReads, chatReads] = await Promise.all([
    db.message.findMany({
      where: {
        ...inMyTeams,
        createdAt: { gte: since },
        authorId: { not: userId },
        ...(offIds.size ? { channelId: { notIn: [...offIds] } } : {}),
        parent: { OR: followedThread, threadMutes: { none: { userId } } },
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
            OR: follows.map((f) => ({ channelId: f.channelId, ...(f.notifLevel === "all" ? {} : { parentId: null }), ...(f.followedAt ? { createdAt: { gte: f.followedAt } } : {}) })),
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
    // « À lire et confirmer » (audit du 28/12/2026) : lue seulement une fois confirmée.
    db.message.findMany({
      where: { ...inMyTeams, createdAt: { gte: since }, authorId: { not: userId }, ackRequired: true, parentId: null },
      include: { ...loc, acks: { where: { userId }, select: { userId: true } } },
      orderBy: { createdAt: "desc" },
      take: 40 * scale,
    }),
    // Positions de lecture : lire le canal ou la conversation suffit à marquer ses notifications comme lues.
    db.channelState.findMany({ where: { userId, lastReadAt: { not: null } }, select: { channelId: true, lastReadAt: true } }),
    db.conversationMember.findMany({ where: { userId }, select: { conversationId: true, lastReadAt: true } }),
  ]);
  const readUntil = new Map<string, Date>([...channelReads.map((r) => [r.channelId, r.lastReadAt!] as const), ...chatReads.map((r) => [r.conversationId, r.lastReadAt] as const)]);
  // Réponses d'un fil que je n'ai pas lancé : seulement celles arrivées après ma première réponse ou après
  // « Suivre la conversation » (pas les réponses antérieures des autres participants, lot F).
  // Auteur de la publication lu avec la réponse (plus de requête à part, audit du 23/12/2026).
  const startedByOthers = [...new Set(replies.filter((r) => r.parentId && r.parent?.authorId !== userId).map((r) => r.parentId!))];
  const [firstMine, explicit, named] = startedByOthers.length
    ? await Promise.all([
        prefs.followReplied ? db.message.groupBy({ by: ["parentId"], where: { parentId: { in: startedByOthers }, authorId: userId }, _min: { createdAt: true } }) : [],
        db.threadFollow.findMany({ where: { userId, messageId: { in: startedByOthers } }, select: { messageId: true, createdAt: true } }),
        prefs.followMentioned
          ? db.message.findMany({ where: { ...myName, authorId: { not: userId }, OR: [{ id: { in: startedByOthers } }, { parentId: { in: startedByOthers } }] }, select: { id: true, parentId: true, createdAt: true, body: true, html: true } })
          : [],
      ])
    : [[], [], []];
  const joinedAt = new Map<string, Date>();
  const join = (id: string, at: Date) => { const cur = joinedAt.get(id); if (!cur || at < cur) joinedAt.set(id, at); };
  for (const f of firstMine) join(f.parentId!, f._min.createdAt!);
  for (const f of explicit) join(f.messageId, f.createdAt);
  for (const m of named) if (findGroupMentions(ownText(m), [user.name]).size > 0) join(m.parentId ?? m.id, m.createdAt);
  const othersRoots = new Set(startedByOthers);
  const repliesAfterJoin = replies.filter((r) => !othersRoots.has(r.parentId!) || (joinedAt.has(r.parentId!) && r.createdAt > joinedAt.get(r.parentId!)!));
  const convLabel = (c: { title: string | null; members: { user: { id: string; name: string } }[] }) =>
    c.title || c.members.filter((m) => m.user.id !== userId).map((m) => m.user.name).join(", ") || "Conversation";

  // Vérification fine des mentions (« @prod » ne doit pas répondre à « @production »).
  const mentions = mentionCandidates.flatMap((m) => {
    const hits = findGroupMentions(ownText(m), tokens);
    // Canal « Désactivé » : les mentions collectives (@canal, @équipe, groupes) sont ignorées, pas les mentions personnelles.
    if (offIds.has(m.channelId) && !hits.has(user.name)) return [];
    if (hits.size === 0) return [];
    const via = hits.has(user.name) ? undefined : [...hits][0];
    return [{ m, via }];
  });

  // Une même publication n'apparaît qu'une fois : la consigne à confirmer l'emporte sur la mention et sur la publication.
  const askedIds = new Set(asked.map((m) => m.id));
  const mentionIds = new Set([...askedIds, ...mentions.map(({ m }) => m.id)]);
  const confirmed = new Set(asked.filter((m) => m.acks.length > 0).map((m) => `a-${m.id}`));
  const items: Omit<ActivityItem, "read">[] = [
    ...asked.map((m) => ({
      key: `a-${m.id}`,
      kind: "consigne" as const,
      verb: `${m.author.name.split(" ")[0]} vous demande de confirmer la lecture`,
      source: "equipe" as const,
      at: m.createdAt,
      who: m.author,
      text: [m.headline ?? m.subject, plainText(m.body)].filter(Boolean).join(" · "),
      threadId: m.id,
      team: m.channel.team.name,
      channel: channelLabel(m.channel),
      channelId: m.channel.id,
    })),
    ...mentions.filter(({ m }) => !askedIds.has(m.id)).map(({ m, via }) => ({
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
      .filter((m) => findGroupMentions(ownText(m), [user.name]).size > 0)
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
      const kind = n.type === "mention" ? "mention" : n.type === "comment" ? "commentaire" : n.type === "addMember" || n.type === "assignItem" ? "affectation" : n.type === "dueSoon" ? "echeance" : "deplacement";
      return {
        key: `t-${n.id}`,
        kind: kind as ActivityKind,
        source: "tache" as const,
        at: n.createdAt,
        who,
        text: n.comment ? `${n.card.name} · ${plainText(n.comment.text)}` : n.card.name,
        verb: taskNotificationText(n.type, who.name, n.card.name, (n.data ?? {}) as { toList?: string; item?: string; due?: string }).verb,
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
    .map((i) => {
      if (i.kind === "consigne") return { ...i, read: confirmed.has(i.key) || (states.get(i.key)?.read ?? false) };
      const place = i.kind === "rappel" ? undefined : readUntil.get(i.conversationId ?? i.channelId ?? "");
      return { ...i, read: states.get(i.key)?.read ?? (i.at <= user.activityReadAt || (!!place && i.at <= place)) };
    });
}
