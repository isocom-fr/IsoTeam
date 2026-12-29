"use server";

import { db } from "@/lib/db";
import { requireMember, requireUser } from "@/lib/session";
import { assertConversationWritable, requireConversationMember } from "@/lib/chat";
import { assertChannelAccess, canAccessChannel } from "@/lib/channel-access";
import { canWrite, policyError } from "@/lib/channel-policy";
import { notifyChannelMessage, notifyChatMessage } from "@/lib/notify";
import { normalizePoll, pollBody, validateVote } from "@/lib/poll-rules";
import { refreshUi } from "@/lib/refresh-ui";
import { withLock } from "@/lib/lock";

type Target = { conversationId: string } | { channelId: string };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const refresh = () => refreshUi();

/** Crée un sondage : un message (conversation) ou une publication (canal) qui le porte. */
export async function createPoll(target: Target, raw: { question: string; options: string[]; multiple: boolean; anonymous: boolean }): Promise<{ error?: string }> {
  const user = await requireUser();
  const { poll, error } = normalizePoll(raw);
  if (!poll) return { error };
  const body = pollBody(poll.question);
  const html = `<p>📊 <strong>Sondage :</strong> ${esc(poll.question)}</p>`;
  const data = { question: poll.question, options: poll.options, multiple: poll.multiple, anonymous: poll.anonymous, createdById: user.id };
  if ("conversationId" in target) {
    const { conversationId } = target;
    await requireConversationMember(conversationId, user.id);
    try {
      await assertConversationWritable(conversationId);
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Envoi impossible." };
    }
    const now = new Date();
    const msg = await db.$transaction(async (tx) => {
      const m = await tx.chatMessage.create({ data: { conversationId, authorId: user.id, body, html, createdAt: now } });
      await tx.poll.create({ data: { ...data, chatMessageId: m.id } });
      await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } });
      await tx.conversationMember.update({ where: { conversationId_userId: { conversationId, userId: user.id } }, data: { lastReadAt: now, seenAt: now, markedUnread: false } });
      return m;
    });
    notifyChatMessage(conversationId, user.id, msg);
  } else {
    const channel = await db.channel.findUniqueOrThrow({ where: { id: target.channelId } });
    const membership = await requireMember(channel.teamId, user.id);
    await assertChannelAccess(channel.id, user.id);
    if (!canWrite(channel, membership.role, false)) return { error: policyError(false) };
    const msg = await db.$transaction(async (tx) => {
      const m = await tx.message.create({ data: { channelId: channel.id, authorId: user.id, body, html } });
      await tx.poll.create({ data: { ...data, messageId: m.id } });
      return m;
    });
    notifyChannelMessage(msg.id);
  }
  refresh();
  return {};
}

/** Accès au sondage : membre de la conversation, ou accès au canal de la publication. */
async function loadPollFor(pollId: string, userId: string) {
  const poll = await db.poll.findUnique({
    where: { id: pollId },
    include: { chatMessage: { select: { conversationId: true, deletedAt: true } }, message: { select: { channelId: true, deletedAt: true, channel: { select: { teamId: true } } } } },
  });
  if (!poll) return null;
  if (poll.chatMessage) {
    if (poll.chatMessage.deletedAt) return null;
    await requireConversationMember(poll.chatMessage.conversationId, userId);
  } else if (poll.message) {
    if (poll.message.deletedAt) return null;
    await requireMember(poll.message.channel.teamId, userId);
    if (!(await canAccessChannel(poll.message.channelId, userId))) return null;
  } else return null;
  return poll;
}

/** Vote (remplace le vote précédent ; liste vide = retirer son vote). */
export async function votePoll(pollId: string, choices: number[]): Promise<{ error?: string }> {
  const user = await requireUser();
  const poll = await loadPollFor(pollId, user.id);
  if (!poll) return { error: "Ce sondage n’existe plus." };
  if (poll.closedAt) return { error: "Ce sondage est clos." };
  const options = Array.isArray(poll.options) ? poll.options : [];
  const v = validateVote(choices, options.length, poll.multiple);
  if (!v.choices) return { error: v.error };
  const list = v.choices;
  await withLock(`vote:${pollId}:${user.id}`, async (tx) => {
    await tx.pollVote.deleteMany({ where: { pollId, userId: user.id } });
    if (list.length) await tx.pollVote.createMany({ data: list.map((option) => ({ pollId, userId: user.id, option })) });
  });
  refresh();
  return {};
}

/** Clore ou rouvrir (créateur du sondage seulement). */
export async function setPollClosed(pollId: string, closed: boolean): Promise<{ error?: string }> {
  const user = await requireUser();
  const poll = await loadPollFor(pollId, user.id);
  if (!poll) return { error: "Ce sondage n’existe plus." };
  if (poll.createdById !== user.id) return { error: "Seule la personne qui a créé le sondage peut le clore." };
  await db.poll.update({ where: { id: pollId }, data: { closedAt: closed ? new Date() : null } });
  refresh();
  return {};
}
