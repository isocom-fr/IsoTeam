import "server-only";
import { db } from "@/lib/db";

/** Délai pendant lequel l'auteur de la suppression peut l'annuler. Ensuite, le message est effacé définitivement. */
export const UNDO_MS = 10 * 60_000;

export const undoDeadline = (now = Date.now()) => new Date(now - UNDO_MS);

/** Efface définitivement les messages dont le délai d'annulation est passé. */
export async function purgeDeleted() {
  const before = undoDeadline();
  const [a, b] = await Promise.all([
    db.message.deleteMany({ where: { deletedAt: { lt: before } } }),
    db.chatMessage.deleteMany({ where: { deletedAt: { lt: before } } }),
  ]);
  return a.count + b.count;
}
