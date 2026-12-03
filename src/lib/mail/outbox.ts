import "server-only";
import { db } from "@/lib/db";
import { deliver, mailDriver } from "./transport";

const MAX_ATTEMPTS = 5;
const BATCH = 20;

export type QueuedMail = {
  userId: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  kind: string;
  dedupeKey?: string;
};

/** Enregistre les e-mails dans la file avant tout envoi : rien n'est perdu si le serveur s'arrête. */
export async function enqueue(mails: QueuedMail[]) {
  if (mails.length === 0 || mailDriver() === "off") return 0;
  const r = await db.emailOutbox.createMany({ data: mails });
  return r.count;
}

/**
 * Envoie les e-mails en attente. Chaque ligne est réservée par une mise à jour conditionnelle
 * (nextAttemptAt repoussé), ce qui évite un double envoi si deux processus tournent en même temps.
 * Échec : nouvel essai avec un délai croissant (1, 4, 9, 16 min), abandon après 5 tentatives.
 */
export async function processOutbox(limit = BATCH) {
  const now = new Date();
  const due = await db.emailOutbox.findMany({
    where: { sentAt: null, attempts: { lt: MAX_ATTEMPTS }, nextAttemptAt: { lte: now } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let sent = 0;
  for (const m of due) {
    const lease = new Date(Date.now() + 5 * 60_000);
    const claimed = await db.emailOutbox.updateMany({
      where: { id: m.id, sentAt: null, nextAttemptAt: m.nextAttemptAt },
      data: { nextAttemptAt: lease, attempts: { increment: 1 } },
    });
    if (claimed.count === 0) continue;
    try {
      await deliver(m);
      await db.emailOutbox.update({ where: { id: m.id }, data: { sentAt: new Date(), lastError: null } });
      sent++;
    } catch (err) {
      const attempts = m.attempts + 1;
      await db.emailOutbox.update({
        where: { id: m.id },
        data: {
          lastError: String(err instanceof Error ? err.message : err).slice(0, 500),
          nextAttemptAt: new Date(Date.now() + attempts * attempts * 60_000),
        },
      });
      console.error(`[mail] échec ${attempts}/${MAX_ATTEMPTS} pour ${m.to}`, err);
    }
  }
  return { sent, pending: due.length - sent };
}
