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
  // Partie commune. Conversations et canaux : numéro de version tenu par déclencheurs SQL (messages, réactions,
  // membres, lecture, frappe, titre…) et nombre d'éléments visibles (arrivée, départ, suppression).
  // Coût proportionnel au nombre de conversations et de canaux, plus au nombre de messages.
  const common = db.$queryRaw<{ v: string }[]>`
    SELECT concat_ws('|',
      -- Somme et non maximum : deux messages enregistrés en même temps peuvent recevoir leurs numéros dans l'ordre
      -- inverse de leur validation ; le maximum manquait alors le second (audit du 28/12/2026).
      (SELECT concat(count(*), '-', sum(c."changeSeq"))
         FROM "Conversation" c JOIN "ConversationMember" cm ON cm."conversationId" = c."id" AND cm."userId" = ${userId}),
      (SELECT concat(count(*), '-', sum(c."changeSeq"))
         FROM "Channel" c JOIN "Membership" mb ON mb."teamId" = c."teamId" AND mb."userId" = ${userId}
         WHERE c."visibility" <> 'private' OR EXISTS (SELECT 1 FROM "ChannelMember" x WHERE x."channelId" = c."id" AND x."userId" = ${userId})),
      -- Mes réglages de canal (lu, favori, masqué, notifications), changés aussi depuis un autre appareil.
      (SELECT sum(hashtext(concat_ws(',', "channelId", "notifLevel", "hidden", "markedUnread", "favoriteAt", "lastReadAt"))::bigint) FROM "ChannelState" WHERE "userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max("createdAt"))) FROM "TaskNotification" WHERE "userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max("updatedAt"))) FROM "ActivityState" WHERE "userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max(coalesce("sentAt", "createdAt")))) FROM "ScheduledMessage" WHERE "authorId" = ${userId}),
      (SELECT concat(count("sentAt"), '-', count(*), '-', extract(epoch from max("sentAt"))) FROM "Reminder" WHERE "userId" = ${userId}),
      (SELECT concat(count(*), '-', extract(epoch from max("createdAt"))) FROM "McpProposal" WHERE "userId" = ${userId} AND "status" = 'pending')
    ) AS v`;
  // Portée : la conversation ou le canal ouvert (titre, image, membres ; version du canal, pour qui lit une équipe publique
  // sans en être membre). Condensé : l'adresse d'un canal privé ne permet pas d'en lire le nom ici.
  const extra =
    kind === "c"
      ? // Frappe des autres membres (« … est en train d'écrire ») : suivie ici seulement, pas dans la partie commune.
        db.$queryRaw<{ v: string }[]>`SELECT md5(concat_ws('|', c."title", extract(epoch from c."photoAt"), (SELECT count(*) FROM "ConversationMember" WHERE "conversationId" = c."id"), (SELECT extract(epoch from max("typingAt")) FROM "ConversationMember" WHERE "conversationId" = c."id" AND "userId" <> ${userId}))) AS v FROM "Conversation" c WHERE c."id" = ${id}`
      : kind === "ch" || kind === "fil"
        ? db.$queryRaw<{ v: string }[]>`SELECT md5(concat_ws('|', c."changeSeq", c."name", c."description", c."postPolicy", c."replyPolicy")) AS v FROM "Channel" c WHERE c."id" = ${kind === "ch" ? id : Prisma.sql`(SELECT "channelId" FROM "Message" WHERE "id" = ${id})`}`
        : Promise.resolve([{ v: "" }]);
  const [a, b] = await Promise.all([common, extra]);
  return `${a[0]?.v ?? ""}#${b[0]?.v ?? ""}`;
}
