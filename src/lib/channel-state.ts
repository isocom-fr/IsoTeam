import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export type ChannelStateLite = { favoriteAt: Date | null; hidden: boolean; notifLevel: string };

/**
 * Favoris, canaux masqués et nombre de messages non lus par canal, pour la liste des équipes.
 * Non lu : message ou réponse publié par quelqu'un d'autre après la dernière lecture du canal
 * (à défaut, après l'arrivée de la personne dans l'équipe).
 */
/** `excludeAck` : sans les publications « À lire et confirmer », déjà présentées à part sur l'Accueil (lot G). */
export async function channelSidebarState(userId: string, channelIds: string[], opts: { excludeAck?: boolean } = {}) {
  if (channelIds.length === 0) return { states: new Map<string, ChannelStateLite>(), unread: new Map<string, number>() };
  const [rows, counts] = await Promise.all([
    db.channelState.findMany({ where: { userId, channelId: { in: channelIds } }, select: { channelId: true, favoriteAt: true, hidden: true, markedUnread: true, notifLevel: true } }),
    db.$queryRaw<{ channelId: string; n: number }[]>`
      SELECT c."id" AS "channelId", x.n
      FROM "Channel" c
      JOIN "Membership" mb ON mb."teamId" = c."teamId" AND mb."userId" = ${userId}
      LEFT JOIN "ChannelState" s ON s."channelId" = c."id" AND s."userId" = ${userId}
      CROSS JOIN LATERAL (
        SELECT COUNT(*)::int AS n FROM "Message" m
        WHERE m."channelId" = c."id" AND m."createdAt" > COALESCE(s."lastReadAt", mb."joinedAt")
          AND m."deletedAt" IS NULL AND m."authorId" <> ${userId} AND (${!opts.excludeAck} OR NOT m."ackRequired")
      ) x
      WHERE c."id" IN (${Prisma.join(channelIds)}) AND x.n > 0`,
  ]);
  return {
    states: new Map(rows.map((r) => [r.channelId, { favoriteAt: r.favoriteAt, hidden: r.hidden, notifLevel: r.notifLevel }])),
    // « Marquer comme non lu » sur ma propre publication : au moins 1 (lot D2).
    unread: new Map([...rows.filter((r) => r.markedUnread).map((r) => [r.channelId, 1] as [string, number]), ...counts.map((c) => [c.channelId, c.n] as [string, number])]),
  };
}
