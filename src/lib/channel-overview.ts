import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/** Fichiers à montrer : ceux d'un message supprimé n'apparaissent plus nulle part (audit du 28/12/2026). */
export const liveFile = { OR: [{ messageId: null }, { message: { deletedAt: null } }] } satisfies Prisma.FileWhereInput;

export type LastPost = { channelId: string; createdAt: Date; subject: string | null; headline: string | null; body: string; author: string };

/**
 * Dernier message de chaque canal : une recherche par canal sur l'index. Demandé à travers les relations de Prisma,
 * il chargeait tous les messages de l'équipe pour n'en afficher qu'un (audit du 28/12/2026).
 */
export async function lastPosts(channelIds: string[]): Promise<Map<string, LastPost>> {
  if (channelIds.length === 0) return new Map();
  const rows = await db.$queryRaw<LastPost[]>(Prisma.sql`
    SELECT c."id" AS "channelId", x."createdAt", x."subject", x."headline", x."body", u."name" AS "author"
    FROM "Channel" c
    CROSS JOIN LATERAL (
      SELECT m."createdAt", m."subject", m."headline", LEFT(m."body", 300) AS "body", m."authorId" FROM "Message" m
      WHERE m."channelId" = c."id" AND m."deletedAt" IS NULL AND m."kind" <> 'deleted'
      ORDER BY m."createdAt" DESC LIMIT 1
    ) x
    JOIN "User" u ON u."id" = x."authorId"
    WHERE c."id" IN (${Prisma.join(channelIds)})`);
  return new Map(rows.map((r) => [r.channelId, r]));
}

/** Nombre de messages et de fichiers par canal, sans les éléments supprimés. */
export async function channelTotals(channelIds: string[]) {
  if (channelIds.length === 0) return { messages: new Map<string, number>(), files: new Map<string, number>() };
  const [m, f] = await Promise.all([
    db.message.groupBy({ by: ["channelId"], where: { channelId: { in: channelIds }, deletedAt: null, kind: { not: "deleted" } }, _count: { _all: true } }),
    db.file.groupBy({ by: ["channelId"], where: { channelId: { in: channelIds }, ...liveFile }, _count: { _all: true } }),
  ]);
  return { messages: new Map(m.map((r) => [r.channelId, r._count._all])), files: new Map(f.map((r) => [r.channelId, r._count._all])) };
}
