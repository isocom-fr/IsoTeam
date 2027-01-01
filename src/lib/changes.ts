import "server-only";
import { cache } from "react";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/**
 * Empreinte de « ce qui a changé » pour la personne (lot C6, option A) : quelques agrégats légers en une requête.
 * La page est rendue avec l'empreinte lue juste avant ses données (commonStamp, scopeStamp) ; le navigateur la présente à
 * /api/changements, qui répond dès qu'elle ne correspond plus. Une page déjà à jour n'est donc plus recalculée après ses
 * propres actions. Portée : `c:<conversation>`, `ch:<canal>`, `fil:<publication>` ou rien (listes, compteurs).
 */
type Common = { convs: string; channels: string; states: string; mine: string; tasks: string; activity: string; scheduled: string; reminders: string; proposals: string; prefs: string };

async function readCommon(userId: string): Promise<Common> {
  // Somme et non maximum : deux messages enregistrés en même temps peuvent recevoir leurs numéros dans l'ordre
  // inverse de leur validation ; le maximum manquait alors le second (audit du 28/12/2026).
  const [row] = await db.$queryRaw<Common[]>`
    SELECT
      (SELECT concat(count(*), '-', sum(c."changeSeq"))
         FROM "Conversation" c JOIN "ConversationMember" cm ON cm."conversationId" = c."id" AND cm."userId" = ${userId}) AS convs,
      (SELECT concat(count(*), '-', sum(c."changeSeq"))
         FROM "Channel" c JOIN "Membership" mb ON mb."teamId" = c."teamId" AND mb."userId" = ${userId}
         WHERE c."visibility" <> 'private' OR EXISTS (SELECT 1 FROM "ChannelMember" x WHERE x."channelId" = c."id" AND x."userId" = ${userId})) AS channels,
      -- Mes réglages de canal (lu, favori, masqué, notifications), changés aussi depuis un autre appareil.
      (SELECT concat(sum(hashtext(concat_ws(',', "channelId", "notifLevel", "hidden", "markedUnread", "favoriteAt", "lastReadAt"))::bigint)) FROM "ChannelState" WHERE "userId" = ${userId}) AS states,
      -- Mes conversations : lu, non lu, sourdine, épinglage, section. Ne concerne que moi.
      (SELECT concat(sum(hashtext(concat_ws(',', "conversationId", "lastReadAt", "markedUnread", "mutedAt", "pinnedAt", "hiddenAt", "sectionId"))::bigint)) FROM "ConversationMember" WHERE "userId" = ${userId}) AS mine,
      (SELECT concat(count(*), '-', extract(epoch from max("createdAt"))) FROM "TaskNotification" WHERE "userId" = ${userId}) AS tasks,
      (SELECT concat(count(*), '-', extract(epoch from max("updatedAt"))) FROM "ActivityState" WHERE "userId" = ${userId}) AS activity,
      (SELECT concat(count(*), '-', extract(epoch from max(coalesce("sentAt", "createdAt")))) FROM "ScheduledMessage" WHERE "authorId" = ${userId}) AS scheduled,
      (SELECT concat(count("sentAt"), '-', count(*), '-', extract(epoch from max("sentAt"))) FROM "Reminder" WHERE "userId" = ${userId}) AS reminders,
      (SELECT concat(count(*), '-', extract(epoch from max("createdAt"))) FROM "McpProposal" WHERE "userId" = ${userId} AND "status" = 'pending') AS proposals,
      (SELECT concat_ws(',', "followStarted", "followReplied", "followMentioned", "activityReadAt") FROM "User" WHERE "id" = ${userId}) AS prefs`;
  return row;
}

// Portée : la conversation ou le canal ouvert (titre, image, membres ; version du canal, pour qui lit une équipe publique
// sans en être membre). Condensé : l'adresse d'un canal privé ne permet pas d'en lire le nom ici.
async function readScope(userId: string, scope: string | null): Promise<{ v: string; ecrit: string[] }> {
  const [kind, id] = scope?.includes(":") ? (scope.split(":", 2) as [string, string]) : ["", ""];
  const rows =
    kind === "c"
      ? // Nombre de personnes ayant vu mon dernier message (« Vu ») : suivi ici seulement.
        // Frappe des autres membres : à part, pour l'afficher sans recalculer la page, et seulement si je suis membre.
        await db.$queryRaw<{ v: string; ecrit?: string[] | null }[]>`SELECT md5(concat_ws('|', c."changeSeq", c."title", extract(epoch from c."photoAt"),
            (SELECT count(*) FROM "ConversationMember" WHERE "conversationId" = c."id"),
            (SELECT count(*) FROM "ConversationMember" v WHERE v."conversationId" = c."id" AND v."userId" <> ${userId} AND v."seenAt" >= (
              SELECT max(d."createdAt") FROM (SELECT "createdAt", "authorId" FROM "ChatMessage" WHERE "conversationId" = c."id" AND "deletedAt" IS NULL ORDER BY "createdAt" DESC LIMIT 50) d WHERE d."authorId" = ${userId})))) AS v,
            (SELECT json_agg(split_part(u."name", ' ', 1) ORDER BY x."joinedAt", x."id") FROM "ConversationMember" x JOIN "User" u ON u."id" = x."userId"
              WHERE x."conversationId" = c."id" AND x."userId" <> ${userId} AND x."typingAt" > (now() AT TIME ZONE 'UTC') - interval '8 seconds'
                AND EXISTS (SELECT 1 FROM "ConversationMember" moi WHERE moi."conversationId" = c."id" AND moi."userId" = ${userId})) AS ecrit
          FROM "Conversation" c WHERE c."id" = ${id}`
      : kind === "ch" || kind === "fil"
        ? await db.$queryRaw<{ v: string; ecrit?: null }[]>`SELECT md5(concat_ws('|', c."changeSeq", c."name", c."description", c."postPolicy", c."replyPolicy")) AS v FROM "Channel" c WHERE c."id" = ${kind === "ch" ? id : Prisma.sql`(SELECT "channelId" FROM "Message" WHERE "id" = ${id})`}`
        : [];
  return { v: rows[0]?.v ?? "", ecrit: rows[0]?.ecrit ?? [] };
}

const short = (s: string) => createHash("sha1").update(s).digest("base64url").slice(0, 16);
const all = (c: Common) => [c.convs, c.channels, c.states, c.mine, c.tasks, c.activity, c.scheduled, c.reminders, c.proposals].join("|");
const commonOf = cache(readCommon);

/** Empreinte commune rendue avec la page. Lue par requireUser, donc avant toute donnée : un changement arrivé ensuite sera vu. */
export const commonStamp = async (userId: string) => short(all(await commonOf(userId)));
/** Empreinte de la conversation, du canal ou du fil affiché : à lire avant ses messages. */
export const scopeStamp = async (userId: string, scope: string) => short((await readScope(userId, scope)).v);
/** Empreintes du moment, relues à chaque appel (/api/changements). */
export async function currentStamps(userId: string, scope: string | null) {
  const [c, s] = await Promise.all([readCommon(userId), readScope(userId, scope)]);
  return { c: short(all(c)), s: scope ? short(s.v) : "", ecrit: s.ecrit };
}
