import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { plainText } from "@/lib/emojis";
import { ACK_MAX_REMINDERS, ACK_REMIND_EVERY_MS, ackAudience } from "@/lib/acks";
import type { PushNote } from "@/lib/push";

type AckPost = {
  id: string;
  authorId: string;
  subject: string | null;
  headline: string | null;
  body: string;
  author: { name: string };
  channel: { id: string; teamId: string; visibility: string; slug: string; team: { slug: string } };
};

const select = {
  id: true,
  authorId: true,
  subject: true,
  headline: true,
  body: true,
  author: { select: { name: true } },
  channel: { select: { id: true, teamId: true, visibility: true, slug: true, team: { select: { slug: true } } } },
} as const;

async function notesFor(post: AckPost, reminder: boolean): Promise<PushNote[]> {
  const [audience, acks] = await Promise.all([
    ackAudience(post.channel, post.authorId),
    db.messageAck.findMany({ where: { messageId: post.id }, select: { userId: true } }),
  ]);
  const done = new Set(acks.map((a) => a.userId));
  const text = post.headline || post.subject || plainText(post.body) || "Publication";
  return audience
    .filter((id) => !done.has(id))
    .map((userId) => ({
      userId,
      title: reminder ? `Rappel : ${post.author.name} attend votre confirmation de lecture` : `${post.author.name} vous demande de confirmer la lecture`,
      body: text,
      url: `/t/${post.channel.team.slug}/${post.channel.slug}/fil/${post.id}`,
      tag: `fil-${post.id}`,
    }));
}

/** À la publication : notification à chaque destinataire (règles habituelles : tranquillité, appli ouverte…). */
export function notifyAckRequest(messageId: string) {
  // after() (audit du 23/12/2026) : le travail fait partie de la requête, il n'est pas gelé après la réponse.
  after(async () => {
    try {
      const post = await db.message.findUnique({ where: { id: messageId }, select });
      if (!post) return;
      const { sendPush } = await import("@/lib/push");
      await sendPush(await notesFor(post, false));
    } catch (err) {
      console.error("[ack:notify]", err);
    }
  });
}

/**
 * Rappels (appelés une fois par heure) : 24 h après la publication puis toutes les 24 h, 3 rappels au plus,
 * seulement aux personnes qui n'ont pas encore confirmé. Publications de moins de 30 jours.
 */
export async function runAckReminders(now = new Date()) {
  const before = new Date(now.getTime() - ACK_REMIND_EVERY_MS);
  const posts = await db.message.findMany({
    where: {
      ackRequired: true,
      deletedAt: null,
      ackReminders: { lt: ACK_MAX_REMINDERS },
      createdAt: { lte: before, gte: new Date(now.getTime() - 30 * 24 * 3600_000) },
      OR: [{ ackRemindedAt: null }, { ackRemindedAt: { lte: before } }],
    },
    select,
    take: 50,
  });
  let sent = 0;
  const { sendPush } = await import("@/lib/push");
  for (const post of posts) {
    const notes = await notesFor(post, true);
    await db.message.update({ where: { id: post.id }, data: { ackReminders: notes.length ? { increment: 1 } : ACK_MAX_REMINDERS, ackRemindedAt: now } });
    if (notes.length) {
      await sendPush(notes).catch((err) => console.error("[ack:rappels]", err));
      sent += notes.length;
    }
  }
  return sent;
}
