import "server-only";
import type { Prisma, ScheduledMessage } from "@prisma/client";
import { db } from "@/lib/db";
import { INACTIVE_PEER, assertConversationWritable } from "@/lib/chat";
import { plainText } from "@/lib/emojis";
import { mailTaskNotifications, notifyChannelMessage, notifyChatMessage } from "@/lib/notify";
import { prepareContent } from "@/lib/rich";
import { canWrite, policyError } from "@/lib/channel-policy";
import { boardAudience } from "@/lib/task-events";
import { renderMail } from "@/lib/mail/template";
import { mailDriver } from "@/lib/mail/transport";
import { parisMidnight } from "@/lib/status";
import { unreadByConversation } from "@/lib/chat";
import { loadActivity } from "@/lib/activity";
import { canAccessChannel } from "@/lib/channel-access";
import { indexLinks } from "@/lib/post-extras";

/**
 * Travaux programmés, appelés chaque minute par Cloud Scheduler (POST /api/cron/tick).
 * Chaque envoi est d'abord « réservé » par une mise à jour conditionnelle : deux appels simultanés n'envoient rien en double.
 */

/** « Rappelez-le moi » arrivés à l'heure : notification système (même si IsoTeams est ouvert) et entrée dans Notifications. */
export async function runReminders(now = new Date()) {
  const due = await db.reminder.findMany({
    where: { sentAt: null, remindAt: { lte: now } },
    include: {
      message: { select: { id: true, parentId: true, body: true, subject: true, deletedAt: true, channelId: true, author: { select: { name: true } }, channel: { select: { slug: true, teamId: true, team: { select: { slug: true } } } } } },
      chatMessage: { select: { id: true, conversationId: true, body: true, deletedAt: true, author: { select: { name: true } } } },
    },
    orderBy: { remindAt: "asc" },
    take: 100,
  });
  if (due.length === 0) return 0;
  // Réservation ligne par ligne (audit du 23/12/2026) : seuls les rappels réservés par cet appel sont envoyés,
  // même si une autre instance traite la même minute.
  const mine: typeof due = [];
  for (const r of due) {
    const c = await db.reminder.updateMany({ where: { id: r.id, sentAt: null }, data: { sentAt: now } });
    if (c.count === 1) mine.push(r);
  }
  if (mine.length === 0) return 0;
  // Le texte d'un message n'est envoyé qu'à une personne qui y a encore accès (équipe, canal privé, conversation).
  const allowed = new Set<string>();
  for (const r of mine) {
    if (r.message) {
      const member = await db.membership.findUnique({ where: { userId_teamId: { userId: r.userId, teamId: r.message.channel.teamId } }, select: { id: true } });
      if (member && (await canAccessChannel(r.message.channelId, r.userId))) allowed.add(r.id);
    } else if (r.chatMessage) {
      const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: r.chatMessage.conversationId, userId: r.userId } }, select: { id: true } });
      if (member) allowed.add(r.id);
    }
  }
  const notes = mine.filter((r) => allowed.has(r.id)).flatMap((r) => {
    if (r.message && !r.message.deletedAt) {
      const m = r.message;
      return [{
        userId: r.userId,
        title: `Rappel : message de ${m.author.name}`,
        body: m.subject || plainText(m.body) || "Message",
        url: `/t/${m.channel.team.slug}/${m.channel.slug}/fil/${m.parentId ?? m.id}`,
        tag: `rappel-${r.id}`,
      }];
    }
    if (r.chatMessage && !r.chatMessage.deletedAt) {
      const m = r.chatMessage;
      return [{ userId: r.userId, title: `Rappel : message de ${m.author.name}`, body: plainText(m.body) || "Message", url: `/conversations/${m.conversationId}?m=${m.id}`, tag: `rappel-${r.id}` }];
    }
    return [];
  });
  const { sendPush } = await import("@/lib/push");
  await sendPush(notes, { force: true }).catch((err) => console.error("[cron:rappels]", err));
  return notes.length;
}

/** Cartes qui arrivent à échéance dans les 24 heures : une notification par membre (à défaut, au créateur). */
export async function runDueReminders(now = new Date()) {
  const cards = await db.taskCard.findMany({
    where: {
      dueRemindedAt: null,
      dueCompleted: false,
      archivedAt: null,
      trashedAt: null,
      dueDate: { gt: now, lte: new Date(now.getTime() + 24 * 3600_000) },
    },
    select: { id: true, dueDate: true, boardId: true, creatorId: true, members: { select: { userId: true } } },
    take: 100,
  });
  let sent = 0;
  for (const card of cards) {
    const claimed = await db.taskCard.updateMany({ where: { id: card.id, dueRemindedAt: null }, data: { dueRemindedAt: now } });
    if (claimed.count === 0) continue;
    const audience = new Set((await boardAudience(card.boardId)).map((u) => u.id));
    const raw = card.members.length ? card.members.map((m) => m.userId) : card.creatorId ? [card.creatorId] : [];
    const ids = [...new Set(raw)].filter((id) => audience.has(id));
    if (ids.length === 0) continue;
    const created = await db.$transaction(
      ids.map((userId) => db.taskNotification.create({ data: { userId, cardId: card.id, type: "dueSoon", data: { due: card.dueDate!.toISOString() } }, select: { id: true } })),
    );
    mailTaskNotifications(created.map((c) => c.id));
    sent += created.length;
  }
  return sent;
}

const weekdayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", hourCycle: "h23" });

/** Résumé hebdomadaire : le lundi à partir de 8 h (heure de Paris), une fois par semaine et par personne. */
export async function runWeeklyDigest(now = new Date()) {
  if (mailDriver() === "off") return 0;
  const parts = Object.fromEntries(weekdayFmt.formatToParts(now).map((p) => [p.type, p.value]));
  if (parts.weekday !== "Mon" || Number(parts.hour) < 8) return 0;
  const weekStart = parisMidnight(now, 0);
  const users = await db.user.findMany({
    where: { active: true, weeklyDigest: true, OR: [{ weeklyDigestAt: null }, { weeklyDigestAt: { lt: weekStart } }] },
    take: 20,
  });
  let sent = 0;
  for (const u of users) {
    const claimed = await db.user.updateMany({ where: { id: u.id, OR: [{ weeklyDigestAt: null }, { weeklyDigestAt: { lt: weekStart } }] }, data: { weeklyDigestAt: now } });
    if (claimed.count === 0) continue;
    const [unread, activity, cards] = await Promise.all([
      unreadByConversation(u.id),
      loadActivity(u),
      db.taskCard.findMany({
        where: { members: { some: { userId: u.id } }, dueCompleted: false, archivedAt: null, trashedAt: null, dueDate: { gte: weekStart, lt: parisMidnight(now, 7) } },
        select: { name: true, dueDate: true },
        orderBy: { dueDate: "asc" },
        take: 50,
      }),
    ]);
    const weekAgo = now.getTime() - 7 * 86400_000;
    const mentions = activity.filter((i) => i.kind === "mention" && !i.read && i.at.getTime() >= weekAgo).length;
    const unreadNotifs = activity.filter((i) => !i.read).length;
    const dayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
    const lines = [
      `${unread.size} conversation${unread.size > 1 ? "s" : ""} avec des messages non lus`,
      `${unreadNotifs} notification${unreadNotifs > 1 ? "s" : ""} non lue${unreadNotifs > 1 ? "s" : ""}, dont ${mentions} mention${mentions > 1 ? "s" : ""} cette semaine`,
      cards.length
        ? `Vos tâches à échéance cette semaine (${cards.length}) :\n${cards.slice(0, 10).map((c) => `• ${c.name.length > 80 ? `${c.name.slice(0, 79)}…` : c.name} (${dayFmt.format(c.dueDate!)})`).join("\n")}${cards.length > 10 ? `\n… et ${cards.length - 10} autres` : ""}`
        : "Aucune tâche à échéance cette semaine",
    ];
    const content = { title: `Bonjour ${u.name.split(" ")[0]}, votre semaine dans IsoTeams`, intro: "Voici où vous en êtes ce lundi :", quote: lines.join("\n\n"), whole: true, cta: "Ouvrir IsoTeams", href: "/activite" };
    await db.emailOutbox.create({ data: { userId: u.id, to: u.email, subject: "IsoTeams : votre résumé de la semaine", kind: "weekly", href: "/activite", ...renderMail(content) } });
    sent++;
  }
  return sent;
}

/** Messages planifiés arrivés à l'heure : publiés au nom de leur auteur (s'il a toujours accès). */
export async function runScheduled(now = new Date(), onlyId?: string) {
  const due = await db.scheduledMessage.findMany({ where: { sentAt: null, sendAt: { lte: now }, ...(onlyId ? { id: onlyId } : {}) }, orderBy: { sendAt: "asc" }, take: 50 });
  let sent = 0;
  for (const s of due) {
    // Un message en échec n'empêche pas les suivants ; il sera repris à la minute suivante (audit du 28/12/2026).
    try {
      sent += await publishScheduled(s, now);
    } catch (err) {
      console.error("[cron:planifies]", s.id, err);
      if (onlyId) throw err;
    }
  }
  return sent;
}

/** Réservation et publication dans la même transaction : si la base échoue entre les deux, rien n'est perdu ni doublé. */
async function publishScheduled(s: ScheduledMessage, now: Date) {
    const claim = async (tx: Prisma.TransactionClient) => (await tx.scheduledMessage.updateMany({ where: { id: s.id, sentAt: null }, data: { sentAt: now } })).count === 1;
    const fail = (error: string) => db.scheduledMessage.updateMany({ where: { id: s.id, sentAt: null }, data: { sentAt: now, error } }).then(() => 0);
    const author = await db.user.findUnique({ where: { id: s.authorId }, select: { active: true } });
    if (!author?.active) return fail("Compte désactivé.");
    const content = prepareContent({ html: s.html });
    if ("error" in content) return fail(content.error);
    if (s.conversationId) {
      const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: s.conversationId, userId: s.authorId } } });
      if (!member) return fail("Vous ne faites plus partie de la conversation.");
      if (!(await assertConversationWritable(s.conversationId).then(() => true, () => false))) return fail(INACTIVE_PEER);
      const conversationId = s.conversationId;
      // Position de lecture de l'auteur inchangée : il n'a pas forcément vu les messages reçus entre-temps.
      const created = await db.$transaction(async (tx) => {
        if (!(await claim(tx))) return null;
        const m = await tx.chatMessage.create({ data: { conversationId, authorId: s.authorId, ...content, important: s.important, createdAt: now } });
        await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } });
        return m;
      });
      if (!created) return 0;
      notifyChatMessage(conversationId, s.authorId, created, s.important);
      return 1;
    } else if (s.channelId) {
      const channel = await db.channel.findUnique({ where: { id: s.channelId }, select: { teamId: true, postPolicy: true, replyPolicy: true } });
      const member = channel && (await db.membership.findUnique({ where: { userId_teamId: { userId: s.authorId, teamId: channel.teamId } } }));
      if (!member) return fail("Vous ne faites plus partie de l’équipe.");
      if (!(await canAccessChannel(s.channelId, s.authorId))) return fail("Vous n’avez plus accès à ce canal privé.");
      if (!canWrite(channel, member.role, false)) return fail(policyError(false));
      const channelId = s.channelId;
      const m = await db.$transaction(async (tx) => ((await claim(tx)) ? tx.message.create({ data: { channelId, authorId: s.authorId, ...content, subject: s.subject, important: s.important } }) : null));
      if (!m) return 0;
      await indexLinks(m);
      notifyChannelMessage(m.id);
      return 1;
    }
    return fail("Destination introuvable.");
}
