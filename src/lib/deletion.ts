import "server-only";
import { db } from "@/lib/db";
import { getStorage, logStorageError } from "@/lib/storage";

/** Délai pendant lequel l'auteur de la suppression peut l'annuler. Ensuite, le message est effacé définitivement. */
export const UNDO_MS = 10 * 60_000;

export const undoDeadline = (now = Date.now()) => new Date(now - UNDO_MS);

/** Publication supprimée dont le fil reste lisible : texte fixe, plus aucun contenu d'origine. */
export const DELETED_BODY = "Cette publication a été supprimée.";

/** Pièces jointes de conversation dont le message a disparu avant l'audit du 28/12/2026 : plus personne ne pouvait les retirer. */
async function purgeOrphanChatFiles() {
  const files = await db.chatFile.findMany({ where: { messageId: null, createdAt: { lt: new Date(Date.now() - 86400_000) } }, select: { id: true, storageKey: true }, take: 200 });
  if (!files.length) return;
  await db.chatFile.deleteMany({ where: { id: { in: files.map((f) => f.id) } } });
  await Promise.all(files.map((f) => getStorage().delete(f.storageKey).catch(logStorageError)));
}

/**
 * Efface définitivement les messages dont le délai d'annulation est passé, avec leurs pièces jointes (audit du 28/12/2026).
 * Une publication qui a reçu des réponses est vidée au lieu d'être effacée : les réponses des collègues restent.
 */
export async function purgeDeleted() {
  const before = undoDeadline();
  const [messages, chats] = await Promise.all([
    db.message.findMany({ where: { deletedAt: { lt: before } }, select: { id: true, parentId: true, bannerFileId: true, _count: { select: { replies: { where: { deletedAt: null } } } } }, take: 500 }),
    db.chatMessage.findMany({ where: { deletedAt: { lt: before } }, select: { id: true }, take: 500 }),
  ]);
  await purgeOrphanChatFiles();
  if (messages.length === 0 && chats.length === 0) return 0;
  const ids = messages.map((m) => m.id);
  const kept = messages.filter((m) => !m.parentId && m._count.replies > 0).map((m) => m.id);
  const keptSet = new Set(kept);
  const gone = ids.filter((id) => !keptSet.has(id));
  const banners = messages.flatMap((m) => (m.bannerFileId ? [m.bannerFileId] : []));
  const chatIds = chats.map((c) => c.id);

  const fileWhere = { OR: [{ messageId: { in: ids } }, ...(banners.length ? [{ id: { in: banners }, messageId: null }] : [])] };
  const [files, chatFiles] = await Promise.all([
    db.file.findMany({ where: fileWhere, select: { id: true, storageKey: true } }),
    db.chatFile.findMany({ where: { messageId: { in: chatIds } }, select: { id: true, storageKey: true } }),
  ]);
  await db.$transaction([
    db.file.deleteMany({ where: { id: { in: files.map((f) => f.id) } } }),
    db.chatFile.deleteMany({ where: { id: { in: chatFiles.map((f) => f.id) } } }),
    db.poll.deleteMany({ where: { messageId: { in: kept } } }),
    db.reaction.deleteMany({ where: { messageId: { in: kept } } }),
    db.messageAck.deleteMany({ where: { messageId: { in: kept } } }),
    db.messageLink.deleteMany({ where: { messageId: { in: kept } } }),
    db.savedItem.deleteMany({ where: { messageId: { in: kept } } }),
    db.reminder.deleteMany({ where: { messageId: { in: kept } } }),
    db.message.updateMany({
      where: { id: { in: kept }, deletedAt: { lt: before } },
      data: { kind: "deleted", body: DELETED_BODY, html: null, subject: null, headline: null, subheadline: null, bannerColor: null, bannerFileId: null, important: false, ackRequired: false, crossPostId: null, editedAt: null, deletedAt: null, deletedById: null },
    }),
    // Relu avec la date : une suppression annulée entre-temps n'est pas effacée.
    db.message.deleteMany({ where: { id: { in: gone }, deletedAt: { lt: before } } }),
    db.chatMessage.deleteMany({ where: { id: { in: chatIds }, deletedAt: { lt: before } } }),
    // Fil vidé dont toutes les réponses ont disparu : plus rien à montrer.
    db.message.deleteMany({ where: { kind: "deleted", replies: { none: {} } } }),
  ]);
  const storage = getStorage();
  await Promise.all([...files, ...chatFiles].map((f) => storage.delete(f.storageKey).catch(logStorageError)));
  return gone.length + kept.length + chats.length;
}
