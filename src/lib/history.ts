import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/** Messages d'une conversation chargés à la fois. */
export const PAGE = 50;
/** Plafond d'une fenêtre (sécurité) : au-delà, la recherche prend le relais. */
export const MAX_WINDOW = 2000;
/** Ouverture au premier non-lu : on ne remonte pas plus loin que ce nombre de messages. */
const MAX_UNREAD_JUMP = 500;

const parse = (v?: string) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/**
 * Fenêtre d'historique d'une conversation, toujours continue (pas de trou quand de nouveaux messages arrivent) :
 * - adresse avec « depuis » (et « jusqua ») : cette plage ;
 * - message ciblé (?m=) : 25 messages avant et 25 après ;
 * - sinon : les PAGE derniers, ou depuis le premier non-lu s'il est plus ancien (500 messages au plus).
 * Renvoie aussi les ancres des pages voisines (plus anciens / plus récents) et le premier non-lu.
 * Requêtes servies par l'index (conversationId, createdAt).
 */
export async function historyWindow({
  visible,
  userId,
  lastReadAt,
  focusId,
  range,
}: {
  visible: Prisma.ChatMessageWhereInput & { conversationId: string };
  userId: string;
  lastReadAt: Date | null;
  focusId: string | null;
  range: { depuis?: string; jusqua?: string };
}) {
  const nth = async (where: Prisma.ChatMessageWhereInput, dir: "asc" | "desc", n: number) => {
    const rows = await db.chatMessage.findMany({ where: { ...visible, ...where }, orderBy: { createdAt: dir }, take: n, select: { createdAt: true } });
    return rows.at(-1)?.createdAt ?? null;
  };
  let from: Date | null = parse(range.depuis);
  let to: Date | null = parse(range.jusqua);
  const focus = focusId ? await db.chatMessage.findFirst({ where: { ...visible, id: focusId }, select: { createdAt: true } }) : null;
  if (!from && focus) {
    from = (await nth({ createdAt: { lt: focus.createdAt } }, "desc", 25)) ?? focus.createdAt;
    const after = await db.chatMessage.findMany({ where: { ...visible, createdAt: { gt: focus.createdAt } }, orderBy: { createdAt: "asc" }, take: 26, select: { createdAt: true } });
    to = after.length > 25 ? after[24].createdAt : null; // moins de 25 après : jusqu'au plus récent
  }
  const firstUnread = lastReadAt
    ? await db.chatMessage.findFirst({ where: { ...visible, deletedAt: null, kind: "message", authorId: { not: userId }, createdAt: { gt: lastReadAt } }, orderBy: { createdAt: "asc" }, select: { id: true, createdAt: true } })
    : null;
  if (!from) {
    from = (await nth({}, "desc", PAGE)) ?? new Date(0);
    if (firstUnread && firstUnread.createdAt < from) {
      const floor = await nth({}, "desc", MAX_UNREAD_JUMP);
      from = floor && floor > firstUnread.createdAt ? floor : firstUnread.createdAt;
    }
  }
  // Fenêtre plus grande que le plafond : on garde sa partie la plus ancienne (celle qu'on vient de demander), et la suite
  // plus récente se recharge avec « Messages plus récents » (audit du 28/12/2026 : les derniers messages disparaissaient).
  if ((await db.chatMessage.count({ where: { ...visible, createdAt: { gte: from, ...(to ? { lte: to } : {}) } } })) > MAX_WINDOW) to = await nth({ createdAt: { gte: from } }, "asc", MAX_WINDOW);
  const [olderAnchor, newerAnchor] = await Promise.all([
    nth({ createdAt: { lt: from } }, "desc", PAGE),
    to ? nth({ createdAt: { gt: to } }, "asc", PAGE) : Promise.resolve(null),
  ]);
  return { from, to, olderAnchor, newerAnchor, firstUnreadId: firstUnread && firstUnread.createdAt >= from ? firstUnread.id : null };
}
