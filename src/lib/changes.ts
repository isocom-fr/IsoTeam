import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/**
 * Empreinte de « ce qui a changé » pour la personne (lot C6, option A) : quelques agrégats légers en une requête,
 * renvoyés au navigateur toutes les 2 s. La page n'est recalculée (router.refresh) que si l'empreinte bouge.
 * Portée : `c:<conversation>`, `ch:<canal>`, `fil:<publication>` ou rien (listes, compteurs).
 */
export async function fingerprint(userId: string, scope: string | null): Promise<string> {
  const [kind, id] = scope?.includes(":") ? (scope.split(":", 2) as [string, string]) : ["", ""];
  // Partie commune : conversations (liste, non-lus, lecture, frappe), canaux de mes équipes, réactions, tâches, rappels.
  const common = db.$queryRaw<{ v: string }[]>`
    SELECT concat_ws('|',
      (SELECT concat(count(*), '-', extract(epoch from max(greatest(m."createdAt", coalesce(m."editedAt", m."createdAt"), coalesce(m."deletedAt", m."createdAt"), coalesce(m."pinnedAt", m."createdAt")))))
         FROM "ChatMessage" m JOIN "ConversationMember" cm ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max(greatest(x."lastReadAt", x."seenAt", coalesce(x."typingAt", x."seenAt"), coalesce(x."mutedAt", x."seenAt"), coalesce(x."pinnedAt", x."seenAt"), coalesce(x."hiddenAt", x."seenAt")))))
         FROM "ConversationMember" x WHERE x."conversationId" IN (SELECT "conversationId" FROM "ConversationMember" WHERE "userId" = ${userId})),
      (SELECT concat(count(*), '-', extract(epoch from max(r."createdAt")))
         FROM "ChatReaction" r JOIN "ChatMessage" m ON m."id" = r."messageId" JOIN "ConversationMember" cm ON cm."conversationId" = m."conversationId" AND cm."userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max(greatest(m."lastActivityAt", coalesce(m."editedAt", m."createdAt"), coalesce(m."deletedAt", m."createdAt"), coalesce(m."pinnedAt", m."createdAt")))))
         FROM "Message" m JOIN "Channel" c ON c."id" = m."channelId" JOIN "Membership" mb ON mb."teamId" = c."teamId" AND mb."userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max(r."createdAt")))
         FROM "Reaction" r JOIN "Message" m ON m."id" = r."messageId" JOIN "Channel" c ON c."id" = m."channelId" JOIN "Membership" mb ON mb."teamId" = c."teamId" AND mb."userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max("createdAt"))) FROM "TaskNotification" WHERE "userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max("updatedAt"))) FROM "ActivityState" WHERE "userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max(coalesce("sentAt", "createdAt")))) FROM "ScheduledMessage" WHERE "authorId" = ${userId})
    ) AS v`;
  // Portée : la conversation ou le canal ouvert (titre, image, membres).
  const extra =
    kind === "c"
      ? db.$queryRaw<{ v: string }[]>`SELECT concat_ws('|', c."title", extract(epoch from c."photoAt"), (SELECT count(*) FROM "ConversationMember" WHERE "conversationId" = c."id")) AS v FROM "Conversation" c WHERE c."id" = ${id}`
      : kind === "ch" || kind === "fil"
        ? db.$queryRaw<{ v: string }[]>`SELECT concat_ws('|', c."name", c."description", c."postPolicy", c."replyPolicy") AS v FROM "Channel" c WHERE c."id" = ${kind === "ch" ? id : Prisma.sql`(SELECT "channelId" FROM "Message" WHERE "id" = ${id})`}`
        : Promise.resolve([{ v: "" }]);
  const [a, b] = await Promise.all([common, extra]);
  return `${a[0]?.v ?? ""}#${b[0]?.v ?? ""}`;
}
