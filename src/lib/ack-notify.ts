import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { plainText } from "@/lib/emojis";
import { ACK_MAX_REMINDERS, ACK_REMIND_EVERY_MS, ackAudience, workingHours } from "@/lib/acks";
import { ackNotes } from "@/lib/notify";
import { enqueue, processOutbox } from "@/lib/mail/outbox";

type AckPost = {
  id: string;
  authorId: string;
  crossPostId: string | null;
  createdAt: Date;
  subject: string | null;
  headline: string | null;
  body: string;
  author: { name: string };
  channel: { id: string; name: string; teamId: string; visibility: string; slug: string; team: { slug: string; name: string } };
};

const select = {
  id: true,
  authorId: true,
  crossPostId: true,
  createdAt: true,
  subject: true,
  headline: true,
  body: true,
  author: { select: { name: true } },
  channel: { select: { id: true, name: true, teamId: true, visibility: true, slug: true, team: { select: { slug: true, name: true } } } },
} as const;

async function notesFor(post: AckPost, reminder: boolean) {
  const [audience, acks] = await Promise.all([
    ackAudience(post.channel, post.authorId),
    db.messageAck.findMany({ where: { messageId: post.id }, select: { userId: true } }),
  ]);
  const done = new Set(acks.map((a) => a.userId));
  // Consigne publiée dans plusieurs canaux : une personne présente dans deux d'entre eux n'est prévenue qu'une fois.
  if (post.crossPostId && post.crossPostId !== post.id) {
    const earlier = await db.message.findMany({
      where: { crossPostId: post.crossPostId, ackRequired: true, deletedAt: null, id: { not: post.id }, OR: [{ id: post.crossPostId }, { createdAt: { lt: post.createdAt } }] },
      select: { channel: { select: { id: true, teamId: true, visibility: true } } },
    });
    for (const e of earlier) for (const id of await ackAudience(e.channel, post.authorId)) done.add(id);
  }
  const text = post.headline || post.subject || plainText(post.body) || "Publication";
  const ids = audience.filter((id) => !done.has(id));
  return ackNotes(
    ids,
    {
      title: reminder ? `Rappel : ${post.author.name} attend votre confirmation de lecture` : `${post.author.name} vous demande de confirmer la lecture`,
      intro: `Dans ${post.channel.team.name} › ${post.channel.name} :`,
      quote: text,
      cta: "Lire et confirmer",
      href: `/t/${post.channel.team.slug}/${post.channel.slug}/fil/${post.id}`,
    },
    post.id,
  );
}

/** À la publication : notification à chaque destinataire (règles habituelles : tranquillité, appli ouverte…). */
export function notifyAckRequest(messageId: string) {
  // after() (audit du 23/12/2026) : le travail fait partie de la requête, il n'est pas gelé après la réponse.
  after(async () => {
    try {
      const post = await db.message.findUnique({ where: { id: messageId }, select });
      if (!post) return;
      const { sendPush } = await import("@/lib/push");
      const { mails, pushes } = await notesFor(post, false);
      await sendPush(pushes).catch((err) => console.error("[ack:push]", err));
      await enqueue(mails);
      await processOutbox();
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
  // Jours et heures de travail seulement : la nuit, la période de tranquillité avalait les rappels, qui étaient quand
  // même décomptés (audit du 28/12/2026).
  if (!workingHours(now)) return 0;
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
    // Réservation conditionnelle : deux instances ne rappellent pas deux fois.
    const claimed = await db.message.updateMany({ where: { id: post.id, OR: [{ ackRemindedAt: null }, { ackRemindedAt: { lte: before } }] }, data: { ackRemindedAt: now } });
    if (claimed.count === 0) continue;
    const { mails, pushes } = await notesFor(post, true);
    const reached = (await sendPush(pushes).catch((err) => (console.error("[ack:rappels]", err), 0))) + (await enqueue(mails));
    // Personne n'a rien reçu (canaux désactivés) : le rappel n'est pas décompté. Tout le monde a confirmé : c'est fini.
    if (pushes.length === 0) await db.message.update({ where: { id: post.id }, data: { ackReminders: ACK_MAX_REMINDERS } });
    else if (reached) await db.message.update({ where: { id: post.id }, data: { ackReminders: { increment: 1 } } });
    sent += pushes.length;
  }
  return sent;
}
