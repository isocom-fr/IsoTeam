import "server-only";
import { cache } from "react";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { findGroupMentions } from "@/lib/notify";
import { ownText } from "@/lib/own-text";
import { normSearch } from "@/lib/search-norm";

/**
 * Notifications non lues d'Activité, sans leur texte ni leurs auteurs : tout ce qu'il faut pour les pastilles
 * (barre latérale, onglet, icône), en UNE requête SQL au lieu d'une soixantaine.
 *
 * Mêmes règles que loadActivity (lib/activity.ts), à garder identiques : toute règle ajoutée là-bas l'est aussi ici.
 * Rien n'est gardé en mémoire d'une requête à l'autre : quitter un canal privé, une équipe ou un tableau se voit aussitôt.
 */
export type UnreadItem = { key: string; kind: "consigne" | "mention" | "publication" | "reponse" | "reaction" | "tache" | "rappel"; at: Date; channelId?: string; conversationId?: string };

type Row = {
  src: "a" | "m" | "p" | "r" | "x" | "cm" | "cx" | "t" | "rp" | "nom" | "groupe";
  id: string;
  at: Date | null;
  /** Publication racine d'une réponse ; rp : « c » quand le rappel porte sur un message de conversation */
  fil: string | null;
  /** Canal ou conversation */
  lieu: string | null;
  /** a : déjà confirmée ; r : fil lancé par moi ; t : mention ; rp : message encore là ; m : canal « Désactivé » */
  drapeau: boolean | null;
  /** r : date à laquelle je suis entré dans le fil (première réponse ou « Suivre ») */
  entree: Date | null;
  /** Lu jusqu'à (canal ou conversation) */
  lu: Date | null;
  body: string | null;
  html: string | null;
  read: boolean | null;
  dismissed: boolean | null;
};

/** Mêmes période et plafonds que loadActivity(user) sans « Plus anciens ». */
const SINCE_DAYS = 30;
const SHOWN = 80;

const load = cache(async (userId: string, userName: string, activityReadAt: number): Promise<UnreadItem[]> => {
  const since = new Date(Date.now() - SINCE_DAYS * 86400000);
  const nom = `%${normSearch(`@${userName}`)}%`;
  const collectives = [nom, "%@canal%", "%@equipe%"];
  const rows = await db.$queryRaw<Row[]>(Prisma.sql`
    WITH moi AS MATERIALIZED (
      SELECT "followStarted" AS lances, "followReplied" AS repondus, "followMentioned" AS nommes FROM "User" WHERE "id" = ${userId}
    ),
    -- Canaux de mes équipes que je peux voir (canal privé : seulement si j'en suis membre).
    canal AS MATERIALIZED (
      SELECT c."id", s."notifLevel" AS niveau, s."followedAt" AS suivi, s."lastReadAt" AS lu
      FROM "Membership" mb
      JOIN "Channel" c ON c."teamId" = mb."teamId"
      LEFT JOIN "ChannelState" s ON s."channelId" = c."id" AND s."userId" = mb."userId"
      WHERE mb."userId" = ${userId}
        AND (c."visibility" <> 'private' OR EXISTS (SELECT 1 FROM "ChannelMember" x WHERE x."channelId" = c."id" AND x."userId" = ${userId}))
    ),
    conv AS MATERIALIZED (
      SELECT "conversationId" AS "id", "lastReadAt" AS lu, "historyFrom" AS depuis FROM "ConversationMember" WHERE "userId" = ${userId}
    ),
    groupe AS MATERIALIZED (
      SELECT g."handle", '%' || isoteams_norm('@' || g."handle") || '%' AS motif FROM "MentionGroup" g JOIN "MentionGroupMember" gm ON gm."groupId" = g."id" WHERE gm."userId" = ${userId}
    ),
    -- Publications et réponses des autres, encore visibles, sur la période. LATERAL et OFFSET 0 : lecture canal par canal
    -- sur l'index (channelId, createdAt), jamais de parcours de toute la table quand l'historique grossit.
    recent AS MATERIALIZED (
      SELECT m."id", m."channelId", m."parentId", m."createdAt", m."ackRequired", p."authorId" AS racine, ca.niveau, ca.suivi, ca.lu,
             m."searchText" LIKE ANY (${collectives}::text[]) OR EXISTS (SELECT 1 FROM groupe g WHERE m."searchText" LIKE g.motif) AS cite
      FROM canal ca
      CROSS JOIN LATERAL (SELECT * FROM "Message" x WHERE x."channelId" = ca."id" AND x."createdAt" >= ${since} AND x."authorId" <> ${userId} AND x."deletedAt" IS NULL AND x."kind" <> 'deleted' OFFSET 0) m
      LEFT JOIN LATERAL (SELECT x."authorId", x."deletedAt" FROM "Message" x WHERE x."id" = m."parentId" OFFSET 0) p ON true
      WHERE p."deletedAt" IS NULL
    ),
    -- Messages où mon nom apparaît : le fil est suivi, à partir de cette date (vérification fine en JavaScript).
    nomme AS MATERIALIZED (
      SELECT m."id", coalesce(m."parentId", m."id") AS fil, m."createdAt", m."body", m."html"
      FROM "Message" m
      WHERE m."searchText" LIKE ${nom} AND m."deletedAt" IS NULL AND (m."authorId" <> ${userId} OR m."parentId" IS NULL)
        AND (SELECT nommes FROM moi)
    ),
    mienne AS MATERIALIZED (
      SELECT "parentId" AS fil, min("createdAt") AS le FROM "Message"
      WHERE "authorId" = ${userId} AND "parentId" IN (SELECT "parentId" FROM recent) AND (SELECT repondus FROM moi) GROUP BY 1
    ),
    reponse AS MATERIALIZED (
      SELECT r."id", r."createdAt", r."parentId", r."channelId", r.lu, r.racine = ${userId} AS a_moi, least(mi.le, s."createdAt") AS entree
      FROM recent r
      LEFT JOIN mienne mi ON mi.fil = r."parentId"
      LEFT JOIN "ThreadFollow" s ON s."messageId" = r."parentId" AND s."userId" = ${userId}
      WHERE r."parentId" IS NOT NULL AND r.niveau IS DISTINCT FROM 'off'
        AND NOT EXISTS (SELECT 1 FROM "ThreadMute" t WHERE t."messageId" = r."parentId" AND t."userId" = ${userId})
        AND (s."messageId" IS NOT NULL OR mi.fil IS NOT NULL OR (r.racine = ${userId} AND (SELECT lances FROM moi)) OR r."parentId" IN (SELECT fil FROM nomme))
      ORDER BY r."createdAt" DESC LIMIT 60
    ),
    ligne AS (
      (SELECT 'a' AS src, r."id", r."createdAt" AS at, NULL::text AS fil, r."channelId" AS lieu,
              EXISTS (SELECT 1 FROM "MessageAck" k WHERE k."messageId" = r."id" AND k."userId" = ${userId}) AS drapeau,
              NULL::timestamp AS entree, r.lu, NULL::text AS body, NULL::text AS html
         FROM recent r WHERE r."ackRequired" AND r."parentId" IS NULL ORDER BY r."createdAt" DESC LIMIT 40)
      UNION ALL
      SELECT 'm', r."id", r."createdAt", NULL, r."channelId", r.niveau IS NOT DISTINCT FROM 'off', NULL, r.lu, m."body", CASE WHEN m."html" LIKE '%<blockquote%' THEN m."html" END
        FROM (SELECT * FROM recent WHERE cite ORDER BY "createdAt" DESC LIMIT 80) r JOIN "Message" m ON m."id" = r."id"
      UNION ALL
      (SELECT 'p', r."id", r."createdAt", r."parentId", r."channelId", NULL, NULL, r.lu, NULL, NULL
         FROM recent r
         WHERE (r.niveau = 'all' OR (r.niveau = 'posts' AND r."parentId" IS NULL)) AND (r.suivi IS NULL OR r."createdAt" >= r.suivi)
         ORDER BY r."createdAt" DESC LIMIT 60)
      UNION ALL
      SELECT 'r', "id", "createdAt", "parentId", "channelId", a_moi, entree, lu, NULL, NULL FROM reponse
      UNION ALL
      (SELECT 'x', r."id", r."createdAt", NULL, m."channelId", NULL, NULL, ca.lu, NULL, NULL
         FROM "Reaction" r JOIN "Message" m ON m."id" = r."messageId" JOIN canal ca ON ca."id" = m."channelId" LEFT JOIN "Message" p ON p."id" = m."parentId"
         WHERE r."createdAt" >= ${since} AND r."userId" <> ${userId} AND m."authorId" = ${userId} AND m."deletedAt" IS NULL AND m."kind" <> 'deleted' AND p."deletedAt" IS NULL
         ORDER BY r."createdAt" DESC LIMIT 60)
      UNION ALL
      (SELECT 'cm', m."id", m."createdAt", NULL, m."conversationId", NULL, NULL, k.lu, m."body", CASE WHEN m."html" LIKE '%<blockquote%' THEN m."html" END
         FROM conv k JOIN "ChatMessage" m ON m."conversationId" = k."id"
         WHERE m."createdAt" >= greatest(${since}, k.depuis) AND m."authorId" <> ${userId} AND m."deletedAt" IS NULL AND m."searchText" LIKE ${nom}
         ORDER BY m."createdAt" DESC LIMIT 60)
      UNION ALL
      (SELECT 'cx', r."id", r."createdAt", NULL, m."conversationId", NULL, NULL, k.lu, NULL, NULL
         FROM "ChatReaction" r JOIN "ChatMessage" m ON m."id" = r."messageId" JOIN conv k ON k."id" = m."conversationId"
         WHERE r."createdAt" >= ${since} AND r."userId" <> ${userId} AND m."authorId" = ${userId} AND m."deletedAt" IS NULL AND (k.depuis IS NULL OR m."createdAt" >= k.depuis)
         ORDER BY r."createdAt" DESC LIMIT 60)
      UNION ALL
      (SELECT 't', n."id", n."createdAt", NULL, NULL, n."type" = 'mention', NULL, NULL, NULL, NULL
         FROM "TaskNotification" n JOIN "TaskCard" c ON c."id" = n."cardId" JOIN "TaskBoard" b ON b."id" = c."boardId" JOIN "TaskProject" pr ON pr."id" = b."projectId"
         WHERE n."userId" = ${userId} AND n."createdAt" >= ${since} AND c."trashedAt" IS NULL
           AND (pr."ownerId" = ${userId} OR (pr."ownerId" IS NULL AND (
                 EXISTS (SELECT 1 FROM "TaskProjectManager" g WHERE g."projectId" = pr."id" AND g."userId" = ${userId})
              OR EXISTS (SELECT 1 FROM "TaskBoardMember" g WHERE g."boardId" = b."id" AND g."userId" = ${userId}))))
         ORDER BY n."createdAt" DESC LIMIT 80)
      UNION ALL
      (SELECT 'rp', r."id", r."sentAt", CASE WHEN m."id" IS NULL OR m."deletedAt" IS NOT NULL THEN 'c' END, coalesce(m."channelId", k."conversationId"),
              coalesce(m."id" IS NOT NULL AND m."deletedAt" IS NULL, false) OR coalesce(k."id" IS NOT NULL AND k."deletedAt" IS NULL AND k."conversationId" IN (SELECT "id" FROM conv), false),
              NULL, NULL, NULL, NULL
         FROM "Reminder" r LEFT JOIN "Message" m ON m."id" = r."messageId" LEFT JOIN "ChatMessage" k ON k."id" = r."chatMessageId"
         WHERE r."userId" = ${userId} AND r."sentAt" >= ${since}
           AND (m."channelId" IN (SELECT "id" FROM canal) OR k."conversationId" IN (SELECT "id" FROM conv))
         ORDER BY r."sentAt" DESC LIMIT 40)
      UNION ALL
      SELECT 'nom', n."id", n."createdAt", n.fil, NULL, NULL, NULL, NULL, n."body", CASE WHEN n."html" LIKE '%<blockquote%' THEN n."html" END
        FROM nomme n WHERE n.fil IN (SELECT "parentId" FROM reponse WHERE NOT a_moi)
      UNION ALL
      SELECT 'groupe', "handle", NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL FROM groupe
    )
    SELECT l.*, st."read", st."dismissed"
    FROM ligne l LEFT JOIN "ActivityState" st ON st."userId" = ${userId} AND st."key" = l.src || '-' || l."id"`);

  const of = (src: Row["src"]) => rows.filter((r) => r.src === src).sort((a, b) => b.at!.getTime() - a.at!.getTime());
  const tokens = [userName, "canal", "équipe", "equipe", ...rows.filter((r) => r.src === "groupe").map((r) => r.id)];
  const hits = (r: Row, handles: string[]) => findGroupMentions(ownText({ body: r.body!, html: r.html }), handles);

  // Fils lancés par quelqu'un d'autre : seulement les réponses arrivées après mon entrée dans le fil.
  const named = new Map<string, Date>();
  for (const r of of("nom")) if (hits(r, [userName]).size > 0) named.set(r.fil!, r.at!); // du plus récent au plus ancien : le premier reste
  const replies = of("r").filter((r) => {
    if (r.drapeau) return true;
    const n = named.get(r.fil!);
    const joined = n && r.entree ? (n < r.entree ? n : r.entree) : (n ?? r.entree);
    return !!joined && r.at! > joined;
  });
  const asked = of("a");
  const askedIds = new Set(asked.map((r) => r.id));
  // Canal « Désactivé » : mentions personnelles seulement.
  const mentions = of("m").filter((r) => { const h = hits(r, tokens); return h.size > 0 && (!r.drapeau || h.has(userName)); });
  // Une même publication ne compte qu'une fois : la consigne l'emporte sur la mention, puis sur la publication et la réponse.
  const taken = new Set([...askedIds, ...mentions.map((r) => r.id)]);
  const replyIds = new Set(replies.map((r) => r.id));
  const item = (r: Row, kind: UnreadItem["kind"], place: "channelId" | "conversationId" | null = "channelId") => ({ r, kind, place });
  const all = [
    ...asked.map((r) => item(r, "consigne")),
    ...mentions.filter((r) => !askedIds.has(r.id)).map((r) => item(r, "mention")),
    ...of("p").filter((r) => !taken.has(r.id) && !replyIds.has(r.id)).map((r) => item(r, r.fil ? "reponse" : "publication")),
    ...replies.filter((r) => !taken.has(r.id)).map((r) => item(r, "reponse")),
    ...of("x").map((r) => item(r, "reaction")),
    ...of("cm").filter((r) => hits(r, [userName]).size > 0).map((r) => item(r, "mention", "conversationId")),
    ...of("cx").map((r) => item(r, "reaction", "conversationId")),
    ...of("t").map((r) => item(r, r.drapeau ? "mention" : "tache", null)),
    ...of("rp").filter((r) => r.drapeau).map((r) => item(r, "rappel", r.fil ? "conversationId" : "channelId")),
  ];
  return all
    .sort((a, b) => b.r.at!.getTime() - a.r.at!.getTime())
    .filter(({ r }) => !r.dismissed)
    .slice(0, SHOWN)
    .filter(({ r, kind }) => (kind === "consigne" ? !(r.drapeau || r.read) : !(r.read ?? (r.at!.getTime() <= activityReadAt || (!!r.lu && r.at! <= r.lu)))))
    .map(({ r, kind, place }) => ({ key: `${r.src}-${r.id}`, kind, at: r.at!, ...(place ? { [place]: r.lieu! } : {}) }));
});

/** Notifications non lues de la personne ; une seule lecture par requête (mise en page, pastille). */
export function unreadActivity(user: { id: string; name: string; activityReadAt: Date }) {
  return load(user.id, user.name, user.activityReadAt.getTime());
}
