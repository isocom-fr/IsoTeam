"use server";

import { remindTime, type ReminderWhen } from "@/lib/reminder-times";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertConversationWritable, requireChatMessageAccess } from "@/lib/chat";
import { requireMember, requireUser } from "@/lib/session";
import { runScheduled } from "@/lib/cron";
import { assertCanWrite } from "@/lib/channel-policy";
import { assertChannelAccess } from "@/lib/channel-access";
import { CHOOSABLE, chosenPresence, type PresenceDuration, type PresenceKey } from "@/lib/presence";
import { releaseDeferredMail } from "@/lib/mail/outbox";
import { parisDay, parisMidnight } from "@/lib/status";
import { prepareContent } from "@/lib/rich";
import { SUBJECT_REQUIRED } from "@/lib/announce";
import { refreshUi } from "@/lib/refresh-ui";
import { UserError } from "@/lib/user-error";

/** Présence choisie dans le menu du compte (null = automatique). */
export async function setPresence(value: string | null, duration: PresenceDuration = "never") {
  const user = await requireUser();
  const presence = value && CHOOSABLE.includes(value as PresenceKey) && value !== "available" ? value : null;
  const now = new Date();
  // Fin de l'état : délai, minuit (aujourd'hui) ou lundi 0 h (cette semaine), heure de Paris.
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short" }).format(now));
  const expires =
    !presence || duration === "never" ? null
    : duration === "30m" ? new Date(now.getTime() + 30 * 60_000)
    : duration === "1h" ? new Date(now.getTime() + 3600_000)
    : duration === "2h" ? new Date(now.getTime() + 2 * 3600_000)
    : duration === "today" ? parisMidnight(now, 1)
    : parisMidnight(now, 7 - Math.max(weekday, 0));
  const wasDnd = chosenPresence(user) === "dnd";
  await db.user.update({ where: { id: user.id }, data: { presence, presenceExpiresAt: expires, lastSeenAt: now } });
  // Sortie de « Ne pas déranger » : les e-mails mis en attente partent en récapitulatif.
  if (wasDnd && presence !== "dnd") await releaseDeferredMail(user);
  refreshUi();
}

/** « En train d'écrire » : appelé pendant la frappe, au plus toutes les 3 secondes. */
export async function setTyping(conversationId: string) {
  const user = await requireUser();
  await db.conversationMember.updateMany({ where: { conversationId, userId: user.id }, data: { typingAt: new Date() } });
}

/** Sourdine d'une conversation. */
export async function setConversationMuted(conversationId: string, muted: boolean) {
  const user = await requireUser();
  const r = await db.conversationMember.updateMany({ where: { conversationId, userId: user.id }, data: { mutedAt: muted ? new Date() : null } });
  if (r.count === 0) throw new UserError("Conversation introuvable.");
  revalidatePath("/conversations", "layout");
}

/** Sourdine d'un canal : plus de notification de publication ni de réponse (les mentions restent). */
export async function setChannelMuted(channelId: string, muted: boolean) {
  const user = await requireUser();
  const channel = await db.channel.findUnique({ where: { id: channelId }, select: { teamId: true } });
  if (!channel) throw new UserError("Ce canal n’existe plus.");
  await requireMember(channel.teamId, user.id);
  await assertChannelAccess(channelId, user.id);
  await db.channelState.upsert({
    where: { userId_channelId: { userId: user.id, channelId } },
    create: { userId: user.id, channelId, muted, lastReadAt: new Date() },
    update: { muted },
  });
  refreshUi();
}

/** « Ne plus suivre la conversation » (fil de canal) ou la suivre de nouveau. */
export async function setThreadFollow(messageId: string, follow: boolean) {
  const user = await requireUser();
  const msg = await db.message.findUnique({ where: { id: messageId }, select: { id: true, parentId: true, channelId: true, channel: { select: { teamId: true } } } });
  if (!msg) throw new UserError("Ce message n’existe plus.");
  await requireMember(msg.channel.teamId, user.id);
  await assertChannelAccess(msg.channelId, user.id);
  const rootId = msg.parentId ?? msg.id;
  // Suivre : notifié des réponses à venir même sans avoir publié ni répondu (lot F) ; ne plus suivre : plus aucune réponse notifiée.
  if (follow)
    await db.$transaction([
      db.threadMute.deleteMany({ where: { userId: user.id, messageId: rootId } }),
      db.threadFollow.upsert({ where: { userId_messageId: { userId: user.id, messageId: rootId } }, create: { userId: user.id, messageId: rootId }, update: {} }),
    ]);
  else
    await db.$transaction([
      db.threadFollow.deleteMany({ where: { userId: user.id, messageId: rootId } }),
      db.threadMute.upsert({ where: { userId_messageId: { userId: user.id, messageId: rootId } }, create: { userId: user.id, messageId: rootId }, update: {} }),
    ]);
  refreshUi();
}

/** « Rappelez-le moi » sur un message de canal ou de conversation. */
export async function createReminder(kind: "message" | "chat", id: string, when: ReminderWhen | { at: string }) {
  const user = await requireUser();
  if (kind === "message") {
    const m = await db.message.findUnique({ where: { id }, select: { channelId: true, channel: { select: { teamId: true } } } });
    if (!m) throw new UserError("Ce message n’existe plus.");
    await requireMember(m.channel.teamId, user.id);
    await assertChannelAccess(m.channelId, user.id);
  } else {
    const m = await db.chatMessage.findFirst({ where: { id, deletedAt: null }, select: { conversationId: true, createdAt: true } });
    if (!m) throw new UserError("Ce message n’existe plus.");
    await requireChatMessageAccess(m, user.id);
  }
  const pending = await db.reminder.count({ where: { userId: user.id, sentAt: null } });
  if (pending >= 200) throw new UserError("Trop de rappels en attente.");
  // Heure personnalisée : dans le futur, au plus un an.
  const remindAt = typeof when === "object" ? new Date(when.at) : remindTime(when);
  if (Number.isNaN(remindAt.getTime()) || remindAt.getTime() < Date.now() - 60_000 || remindAt.getTime() > Date.now() + 366 * 86400_000) throw new UserError("Choisissez une date à venir.");
  await db.reminder.create({ data: { userId: user.id, remindAt, ...(kind === "message" ? { messageId: id } : { chatMessageId: id }) } });
  return { remindAt: remindAt.toISOString() };
}

/** Prise en main terminée (ou passée). */
export async function finishOnboarding() {
  const user = await requireUser();
  await db.user.update({ where: { id: user.id }, data: { onboardedAt: new Date() } });
  refreshUi();
}

/** Revoir la prise en main depuis Mon compte. */
export async function restartOnboarding() {
  const user = await requireUser();
  await db.user.update({ where: { id: user.id }, data: { onboardedAt: null } });
  refreshUi();
}

/** Résumé hebdomadaire par e-mail : oui / non. */
export async function setWeeklyDigest(on: boolean) {
  const user = await requireUser();
  await db.user.update({ where: { id: user.id }, data: { weeklyDigest: on } });
  revalidatePath("/compte");
}

/** « Planifier un message » : conversation ou nouvelle publication de canal, envoyé par le réveil programmé. */
export async function scheduleMessage(
  target: { conversationId: string } | { channelId: string },
  input: { html: string; sendAt: string; important?: boolean; subject?: string; replaceId?: string | null },
): Promise<{ error?: string; id?: string }> {
  const user = await requireUser();
  const sendAt = new Date(input.sendAt);
  if (Number.isNaN(sendAt.getTime())) return { error: "Date d’envoi invalide." };
  if (sendAt.getTime() < Date.now() + 60_000) return { error: "Choisissez une heure dans le futur." };
  if (sendAt.getTime() > Date.now() + 365 * 86400_000) return { error: "Un an maximum." };
  const content = prepareContent({ html: input.html });
  if ("error" in content) return { error: content.error };
  const subject = "channelId" in target ? input.subject?.trim().slice(0, 200) || null : null;
  if (!content.body && !subject) return { error: "Écrivez d’abord un message." };
  if ("channelId" in target && !subject) return { error: SUBJECT_REQUIRED };
  if ("conversationId" in target) {
    const m = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: target.conversationId, userId: user.id } } });
    if (!m) return { error: "Conversation introuvable." };
    try {
      await assertConversationWritable(target.conversationId);
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Envoi impossible." };
    }
  } else {
    try {
      await assertChannelAccess(target.channelId, user.id);
      await assertCanWrite(target.channelId, user.id, false);
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Publication impossible." };
    }
  }
  if ((await db.scheduledMessage.count({ where: { authorId: user.id, sentAt: null } })) >= 100) return { error: "Trop de messages planifiés." };
  const s = await db.scheduledMessage.create({
    data: { authorId: user.id, ...target, subject, html: input.html, important: !!input.important, sendAt },
  });
  // Modification d'un message planifié : l'ancienne version est remplacée.
  if (input.replaceId) await db.scheduledMessage.deleteMany({ where: { id: input.replaceId, authorId: user.id, sentAt: null } });
  refreshUi();
  return { id: s.id };
}

/** « Envoyer maintenant » un message planifié. */
export async function sendScheduledNow(id: string) {
  const user = await requireUser();
  const now = new Date();
  const r = await db.scheduledMessage.updateMany({ where: { id, authorId: user.id, sentAt: null }, data: { sendAt: now, error: null } });
  if (r.count === 0) return { error: "Ce message a déjà été envoyé ou annulé." };
  try {
    await runScheduled(now, id);
  } catch {
    return { error: "L’envoi a échoué. Le message reste planifié : réessayez dans un instant." };
  }
  refreshUi();
  // Refusé (canal quitté, compte désactivé…) : le motif est affiché, le message ne disparaît pas comme s'il était parti.
  const after = await db.scheduledMessage.findFirst({ where: { id, authorId: user.id }, select: { error: true } });
  return after?.error ? { error: `Non envoyé : ${after.error}` } : {};
}

/** Annule un message planifié pas encore envoyé. */
export async function cancelScheduled(id: string) {
  const user = await requireUser();
  await db.scheduledMessage.deleteMany({ where: { id, authorId: user.id, OR: [{ sentAt: null }, { error: { not: null } }] } });
  refreshUi();
}

/** Épingler / désépingler une conversation en haut de ma liste. */
export async function setConversationPinned(conversationId: string, pinned: boolean) {
  const user = await requireUser();
  const r = await db.conversationMember.updateMany({ where: { conversationId, userId: user.id }, data: { pinnedAt: pinned ? new Date() : null } });
  if (r.count === 0) throw new UserError("Conversation introuvable.");
  revalidatePath("/conversations", "layout");
}

/** Masquer une conversation de ma liste : elle revient au prochain message, ou en l'ouvrant (recherche, Ctrl+K). */
export async function hideConversation(conversationId: string) {
  const user = await requireUser();
  const r = await db.conversationMember.updateMany({ where: { conversationId, userId: user.id }, data: { hiddenAt: new Date(), pinnedAt: null } });
  if (r.count === 0) throw new UserError("Conversation introuvable.");
  revalidatePath("/conversations", "layout");
}

/** Suspendre les notifications (lot C4) : 1 h, 2 h, jusqu'à demain 8 h (heure de Paris), ou reprendre (null). */
export async function setNotifPause(until: "1h" | "2h" | "tomorrow" | null) {
  const user = await requireUser();
  const now = new Date();
  // Demain 8 h à Paris : minuit de demain à Paris + 8 h.
  const end = until === "1h" ? new Date(now.getTime() + 3600_000) : until === "2h" ? new Date(now.getTime() + 2 * 3600_000) : until === "tomorrow" ? new Date(parisMidnight(now, 1).getTime() + 8 * 3600_000) : null;
  await db.user.update({ where: { id: user.id }, data: { notifPausedUntil: end } });
  // Reprise : les e-mails mis en attente partent maintenant (ou à la fin de la période de tranquillité).
  if (!end) await releaseDeferredMail(user);
  refreshUi();
  return end?.toISOString() ?? null;
}

/** Son des notifications (lot C4) et onglet qui clignote. */
export async function setNotifSound(p: { sound?: string; tabFlash?: boolean }) {
  const user = await requireUser();
  const data: { notifSound?: string; tabFlash?: boolean } = {};
  if (typeof p.sound === "string" && ["carillon", "goutte", "ping", "douceur", "tambour", "aucun"].includes(p.sound)) data.notifSound = p.sound;
  if (typeof p.tabFlash === "boolean") data.tabFlash = p.tabFlash;
  await db.user.update({ where: { id: user.id }, data });
  refreshUi();
}

/** « Définir un lieu de travail » du menu du compte (lot D4) : Bureau ou À distance pour aujourd'hui, ou effacer. */
export async function setWorkLocation(location: "bureau" | "distance" | null) {
  const user = await requireUser();
  await db.user.update({
    where: { id: user.id },
    data: location ? { workLocation: location, workLocationDay: parisDay() } : { workLocation: null, workLocationDay: null },
  });
  refreshUi();
}
