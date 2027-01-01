/**
 * Compteurs des pastilles et empreinte des changements, sur une vraie base PostgreSQL remplie avec les données d'exemple.
 *
 * unreadActivity (une seule requête SQL, pour les pastilles) doit toujours dire la même chose que loadActivity (l'écran
 * Activité) : une règle ajoutée d'un côté et oubliée de l'autre fait échouer ce test.
 * Modifie la base (voir base-jetable.ts).
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { db } from "../../src/lib/db";
import { loadActivity } from "../../src/lib/activity";
import { unreadActivity } from "../../src/lib/activity-unread";
import { badgeCount } from "../../src/lib/badge";
import { channelSidebarState } from "../../src/lib/channel-state";
import { commonStamp, currentStamps, scopeStamp } from "../../src/lib/changes";
import { unreadByConversation, unreadMentionConversations } from "../../src/lib/chat";
import { findGroupMentions } from "../../src/lib/notify";
import { demoUsers, skip } from "./base-jetable";

const CHANGEMENTS = Number(process.env.CHANGEMENTS ?? 800);

after(() => db.$disconnect());

// Même suite de changements à chaque passage ; les lignes touchées dépendent de la base.
let seed = Number(process.env.GRAINE ?? 7);
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
let n = 0;
const newId = (p: string) => `essai${p}${Date.now().toString(36)}${(n++).toString(36)}`;
type Row = Record<string, string>;
const q = (sql: string, ...v: unknown[]) => db.$queryRawUnsafe<Row[]>(sql, ...v);
const run = (sql: string, ...v: unknown[]) => db.$executeRawUnsafe(sql, ...v);
/** Une ligne au hasard parmi celles de la requête. */
const one = async (sql: string) => (await q(`SELECT * FROM (${sql}) x ORDER BY md5('${n++}' || x::text) LIMIT 1`))[0] as Row | undefined;

/** Personne dont on compare les compteurs : les changements touchent d'abord ce qui la concerne. */
let me = { id: "", name: "" };
let users: { id: string; name: string }[] = [];
const other = () => pick(users.filter((u) => u.id !== me.id)).id;
const ago = (days: number) => new Date(Date.now() - days * 86400000);
/** Surtout les derniers jours ; quelques dates débordent de la période de 30 jours. */
const when = () => ago(rnd() < 0.85 ? rnd() * 6 : rnd() * 36);
const body = () => {
  const h = pick(["prod", "canal", "équipe", "equipe", "commerciaux", "pao"]);
  const p = pick(users).name;
  return pick([`@${me.name} peux-tu valider ?`, `Merci @${h} pour le retour.`, `@${h} et @${me.name} réunion demain`, `@${p} pour info`, "Le visuel est prêt.", `écrire à test@${h}.fr`, `@${me.name}x inconnu`, `${me.name} sans arobase`]);
};
/** Parfois une citation : ce qui est cité ne compte pas comme une mention. */
const html = (b: string) => (rnd() < 0.3 ? `<blockquote>${b}</blockquote><p>${rnd() < 0.3 ? b : "Vu."}</p>` : null);
const myChannels = () => `(SELECT c."id" FROM "Channel" c JOIN "Membership" mb ON mb."teamId" = c."teamId" WHERE mb."userId" = '${me.id}')`;
const myConversations = () => `(SELECT "conversationId" FROM "ConversationMember" WHERE "userId" = '${me.id}')`;
const post = (v: { channelId: string; authorId: string; at: Date; parentId?: string; ack?: boolean }) => {
  const b = body();
  return run(`INSERT INTO "Message"("id","channelId","authorId","body","html","parentId","createdAt","lastActivityAt","ackRequired") VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8)`, newId("m"), v.channelId, v.authorId, b, html(b), v.parentId ?? null, v.at, v.ack ?? false);
};
/** Un des fils les plus fournis de mes canaux, la moitié du temps lancé par moi : les règles s'y croisent. */
const thread = () =>
  one(`SELECT m."id", m."channelId" AS c FROM "Message" m WHERE m."parentId" IS NULL AND m."channelId" IN ${myChannels()} AND m."authorId" ${rnd() < 0.5 ? "=" : "<>"} '${me.id}'
    ORDER BY (SELECT count(*) FROM "Message" r WHERE r."parentId" = m."id") DESC, m."id" LIMIT 4`);
const channel = (where = "true") => one(`SELECT c."id", c."teamId" AS t FROM "Channel" c WHERE c."id" IN ${myChannels()} AND ${where}`);
const state = (c: string, column: string, v: unknown) =>
  run(`INSERT INTO "ChannelState"("userId","channelId","${column}") VALUES ($1,$2,$3) ON CONFLICT ("userId","channelId") DO UPDATE SET "${column}" = excluded."${column}"`, me.id, c, v);
const member = (set: string, ...v: unknown[]) => one(`SELECT "id" FROM "ConversationMember" WHERE "userId" = '${me.id}'`).then((m) => m && run(`UPDATE "ConversationMember" SET ${set} WHERE "id" = $1`, m.id, ...v));

const changes: Record<string, () => Promise<unknown>> = {
  publication: async () => post({ channelId: (await channel())!.id, authorId: other(), at: when() }),
  "publication à confirmer": async () => post({ channelId: (await channel())!.id, authorId: other(), at: when(), ack: true }),
  "ma publication": async () => post({ channelId: (await channel())!.id, authorId: me.id, at: when() }),
  réponse: async () => thread().then((t) => t && post({ channelId: t.c, authorId: other(), at: when(), parentId: t.id })),
  "ma réponse": async () => thread().then((t) => t && post({ channelId: t.c, authorId: me.id, at: when(), parentId: t.id })),
  "message modifié": async () => {
    const m = await one(`SELECT "id" FROM "Message" WHERE "channelId" IN ${myChannels()} AND "authorId" <> '${me.id}'`);
    const b = body();
    return m && run(`UPDATE "Message" SET "body" = $2, "html" = $3 WHERE "id" = $1`, m.id, b, html(b));
  },
  "message supprimé": async () => one(`SELECT "id" FROM "Message" WHERE "channelId" IN ${myChannels()} AND "deletedAt" IS NULL AND ${rnd() < 0.5 ? `EXISTS (SELECT 1 FROM "Message" r WHERE r."parentId" = "Message"."id")` : "true"}`).then((m) => m && run(`UPDATE "Message" SET "deletedAt" = now() WHERE "id" = $1`, m.id)),
  "réaction à mon message": async () => one(`SELECT "id" FROM "Message" WHERE "authorId" = '${me.id}'`).then((m) => m && run(`INSERT INTO "Reaction"("id","messageId","userId","emoji","createdAt") VALUES ($1,$2,$3,'🎉',$4) ON CONFLICT DO NOTHING`, newId("x"), m.id, other(), when())),
  "message privé": async () => {
    const c = await one(`SELECT "conversationId" AS c, "userId" AS u FROM "ConversationMember" WHERE "conversationId" IN ${myConversations()}`);
    const b = body();
    return c && run(`INSERT INTO "ChatMessage"("id","conversationId","authorId","body","html","createdAt") VALUES ($1,$2,$3,$4,$5,$6)`, newId("c"), c.c, c.u, b, html(b), when());
  },
  "message privé supprimé": async () => one(`SELECT "id" FROM "ChatMessage" WHERE "conversationId" IN ${myConversations()} AND "authorId" <> '${me.id}' AND "deletedAt" IS NULL`).then((m) => m && run(`UPDATE "ChatMessage" SET "deletedAt" = now() WHERE "id" = $1`, m.id)),
  "réaction privée": async () => one(`SELECT "id" FROM "ChatMessage" WHERE "authorId" = '${me.id}'`).then((m) => m && run(`INSERT INTO "ChatReaction"("id","messageId","userId","emoji","createdAt") VALUES ($1,$2,$3,'🎉',$4) ON CONFLICT DO NOTHING`, newId("y"), m.id, other(), when())),
  "conversation quittée": async () => rnd() < 0.3 && one(`SELECT m."id" FROM "ConversationMember" m JOIN "Conversation" c ON c."id" = m."conversationId" WHERE c."isGroup" AND m."userId" = '${me.id}'`).then((m) => m && run(`DELETE FROM "ConversationMember" WHERE "id" = $1`, m.id)),
  "conversation rejointe": async () => one(`SELECT "id" FROM "Conversation" WHERE "isGroup"`).then((c) => c && run(`INSERT INTO "ConversationMember"("id","conversationId","userId","lastReadAt","historyFrom") VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, newId("k"), c.id, me.id, ago(20), when())),
  "conversation lue": async () => member(`"lastReadAt" = $2, "markedUnread" = false`, when()),
  "conversation marquée non lue": async () => member(`"markedUnread" = true`),
  "conversation en sourdine": async () => member(`"mutedAt" = CASE WHEN "mutedAt" IS NULL THEN now() END`),
  "conversation masquée": async () => member(`"hiddenAt" = CASE WHEN "hiddenAt" IS NULL THEN now() END`),
  "historique masqué": async () => member(`"historyFrom" = $2`, rnd() < 0.4 ? null : when()),
  "fil suivi": async () => thread().then((t) => t && run(`INSERT INTO "ThreadFollow"("userId","messageId","createdAt") VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, me.id, t.id, when())),
  "fil en sourdine": async () => thread().then((t) => t && run(`INSERT INTO "ThreadMute"("userId","messageId") VALUES ($1,$2) ON CONFLICT DO NOTHING`, me.id, t.id)),
  "réglages de suivi": async () => run(`UPDATE "User" SET "followStarted" = $2, "followReplied" = $3, "followMentioned" = $4 WHERE "id" = $1`, me.id, rnd() < 0.6, rnd() < 0.6, rnd() < 0.6),
  "tout marqué comme lu": async () => run(`UPDATE "User" SET "activityReadAt" = $2 WHERE "id" = $1`, me.id, ago(3 + rnd() * 20)),
  "groupe de mention": async () => one(`SELECT "id" FROM "MentionGroup"`).then((g) => g && (rnd() < 0.7 ? run(`INSERT INTO "MentionGroupMember"("groupId","userId") VALUES ($1,$2) ON CONFLICT DO NOTHING`, g.id, me.id) : run(`DELETE FROM "MentionGroupMember" WHERE "groupId" = $1 AND "userId" = $2`, g.id, me.id))),
  "équipe quittée": async () => rnd() < 0.2 && one(`SELECT "id" FROM "Membership" mb WHERE "userId" = '${me.id}' AND (SELECT count(*) FROM "Membership" x WHERE x."userId" = mb."userId") > 1`).then((m) => m && run(`DELETE FROM "Membership" WHERE "id" = $1`, m.id)),
  "canal privé": async () => {
    const c = await channel();
    if (!c) return;
    await run(`UPDATE "Channel" SET "visibility" = 'private' WHERE "id" = $1`, c.id);
    await run(`DELETE FROM "ChannelMember" WHERE "channelId" = $1 AND "userId" = $2`, c.id, me.id);
    if (rnd() < 0.3) await run(`INSERT INTO "ChannelMember"("channelId","userId") VALUES ($1,$2)`, c.id, me.id);
  },
  "canal de nouveau ouvert": async () => channel(`c."visibility" = 'private'`).then((c) => c && run(`UPDATE "Channel" SET "visibility" = 'standard' WHERE "id" = $1`, c.id)),
  "notifications du canal": async () => {
    const c = (rnd() < 0.6 && (await thread())?.c) || (await channel())!.id;
    await state(c, "notifLevel", pick(["all", "posts", "mentions", "off"]));
    await state(c, "followedAt", rnd() < 0.4 ? null : when());
  },
  "canal lu": async () => channel().then((c) => c && state(c.id, "lastReadAt", when())),
  "canal marqué non lu": async () => channel().then((c) => c && state(c.id, "markedUnread", rnd() < 0.6)),
  "notification de tâche": async () => one(`SELECT "id" FROM "TaskCard"`).then((c) => c && run(`INSERT INTO "TaskNotification"("id","userId","cardId","type","data","createdAt") VALUES ($1,$2,$3,$4,'{}',$5)`, newId("t"), me.id, c.id, pick(["mention", "comment", "assignItem", "move"]), when())),
  "tableau quitté ou rejoint": async () => one(`SELECT b."id", b."projectId" AS p FROM "TaskBoard" b`).then(async (b) => {
    if (!b) return;
    await run(`DELETE FROM "TaskBoardMember" WHERE "boardId" = $1 AND "userId" = $2`, b.id, me.id);
    await run(`DELETE FROM "TaskProjectManager" WHERE "projectId" = $1 AND "userId" = $2`, b.p, me.id);
    if (rnd() < 0.5) await run(`INSERT INTO "TaskBoardMember"("boardId","userId") VALUES ($1,$2)`, b.id, me.id);
  }),
  "carte à la corbeille": async () => one(`SELECT "cardId" AS id FROM "TaskNotification" WHERE "userId" = '${me.id}'`).then((c) => c && run(`UPDATE "TaskCard" SET "trashedAt" = CASE WHEN "trashedAt" IS NULL THEN now() END WHERE "id" = $1`, c.id)),
  "rappel arrivé": async () => {
    const [table, column] = pick([["Message", "messageId"], ["ChatMessage", "chatMessageId"]]);
    const m = await one(`SELECT "id" FROM "${table}"`);
    return m && run(`INSERT INTO "Reminder"("id","userId","${column}","remindAt","sentAt") VALUES ($1,$2,$3,$4,$4)`, newId("rp"), me.id, m.id, when());
  },
  "consigne confirmée": async () => one(`SELECT "id" FROM "Message" WHERE "ackRequired" AND "channelId" IN ${myChannels()}`).then((m) => m && run(`INSERT INTO "MessageAck"("messageId","userId") VALUES ($1,$2) ON CONFLICT DO NOTHING`, m.id, me.id)),
  "notification lue ou retirée": async () => {
    const l = await loadActivity(await db.user.findUniqueOrThrow({ where: { id: me.id } }));
    if (!l.length) return;
    const [read, dismissed] = pick([[true, false], [false, false], [true, true], [false, true]]);
    return run(`INSERT INTO "ActivityState"("userId","key","read","dismissed","updatedAt") VALUES ($1,$2,$3,$4,now()) ON CONFLICT ("userId","key") DO UPDATE SET "read" = excluded."read", "dismissed" = excluded."dismissed"`, me.id, pick(l).key, read, dismissed);
  },
};

/** Changements tirés plus souvent : ce sont eux qui croisent le plus de règles. */
const often: Record<string, number> = { publication: 3, réponse: 6, "ma réponse": 3, "message privé": 4, "historique masqué": 2, "notifications du canal": 4, "réglages de suivi": 3 };

const line = (i: { key: string; kind: string; channelId?: string; conversationId?: string }) => `${i.key}|${i.kind === "mention"}|${i.channelId ?? ""}|${i.conversationId ?? ""}`;
const sorted = (l: Iterable<string>) => [...l].sort();
const counts = (m: Iterable<readonly [string, number]>) => sorted([...m].map(([k, v]) => `${k}:${v}`));

/** Calculs de référence : mêmes règles qu'avant la version rapide, écrites le plus simplement possible. */
async function expected(u: { id: string; name: string; activityReadAt: Date }) {
  const items = (await loadActivity(u)).filter((i) => !i.read);
  const news = await q(`SELECT m."conversationId" AS id, m."body" FROM "ChatMessage" m JOIN "ConversationMember" cm ON cm."conversationId" = m."conversationId" AND cm."userId" = $1
    WHERE m."authorId" <> $1 AND m."createdAt" > cm."lastReadAt" AND (cm."historyFrom" IS NULL OR m."createdAt" >= cm."historyFrom") AND m."deletedAt" IS NULL AND m."kind" = 'message'`, u.id);
  const unread = new Map<string, number>();
  for (const m of news) unread.set(m.id, (unread.get(m.id) ?? 0) + 1);
  const members = await db.conversationMember.findMany({ where: { userId: u.id }, include: { conversation: true } });
  for (const m of members) if (m.markedUnread && !unread.has(m.conversationId)) unread.set(m.conversationId, 1);
  const conversations = counts(unread);
  for (const m of members) if (m.mutedAt || (m.hiddenAt && m.conversation.lastMessageAt <= m.hiddenAt)) unread.delete(m.conversationId);
  const channels = (await db.channel.findMany({ where: { team: { memberships: { some: { userId: u.id } } } }, select: { id: true } })).map((c) => c.id);
  const byChannel = new Map<string, number>();
  for (const s of await db.channelState.findMany({ where: { userId: u.id, markedUnread: true, channelId: { in: channels } } })) byChannel.set(s.channelId, 1);
  for (const c of await q(`SELECT m."channelId" AS id, count(*)::int AS n FROM "Message" m JOIN "Channel" c ON c."id" = m."channelId" JOIN "Membership" mb ON mb."teamId" = c."teamId" AND mb."userId" = $1
    LEFT JOIN "ChannelState" s ON s."channelId" = c."id" AND s."userId" = $1
    WHERE m."deletedAt" IS NULL AND m."authorId" <> $1 AND m."createdAt" > COALESCE(s."lastReadAt", mb."joinedAt") GROUP BY 1`, u.id)) byChannel.set(c.id, Number(c.n));
  return {
    items: sorted(items.map(line)),
    conversations,
    mentions: sorted(new Set(news.filter((m) => findGroupMentions(m.body, [u.name]).size > 0).map((m) => m.id))),
    total: unread.size + items.filter((i) => !(i.kind === "mention" && i.conversationId && unread.has(i.conversationId))).length,
    channels,
    byChannel: counts(byChannel),
  };
}

test("les pastilles disent toujours la même chose que l'écran Activité", { skip }, async () => {
  users = await demoUsers();
  // Rien de lu au départ, et des arrivées anciennes : sinon les dates passées des essais seraient toutes « déjà lues ».
  await run(`UPDATE "User" SET "activityReadAt" = now() - interval '40 days'`);
  await run(`UPDATE "Membership" SET "joinedAt" = now() - interval '40 days'`);
  await run(`UPDATE "ConversationMember" SET "lastReadAt" = now() - interval '40 days'`);
  const names = Object.keys(changes).flatMap((k) => Array<string>(often[k] ?? 1).fill(k));
  let seen = 0;
  for (let i = 0; i < CHANGEMENTS; i++) {
    if (i % 100 === 0) me = users[(i / 100) % users.length];
    const name = pick(names);
    await changes[name]();
    const u = await db.user.findUniqueOrThrow({ where: { id: me.id } });
    const e = await expected(u);
    const at = `changement ${i} (${name}), ${u.name}`;
    assert.deepEqual(sorted((await unreadActivity(u)).map(line)), e.items, `notifications : ${at}`);
    assert.deepEqual(counts(await unreadByConversation(u.id)), e.conversations, `conversations non lues : ${at}`);
    assert.deepEqual(sorted(await unreadMentionConversations(u)), e.mentions, `mentions privées : ${at}`);
    assert.equal((await badgeCount(u)).total, e.total, `pastille : ${at}`);
    assert.deepEqual(counts((await channelSidebarState(u.id, e.channels)).unread), e.byChannel, `canaux : ${at}`);
    seen += e.items.length;
  }
  assert.ok(seen > CHANGEMENTS * 3, `trop peu de notifications non lues pour que la comparaison ait un sens (${seen})`);
});

test("empreinte : un « lu » ou une frappe ne recalcule pas la page des autres, un message si", { skip }, async () => {
  await demoUsers();
  const conv = await db.conversation.findFirstOrThrow({ where: { members: { some: {} } }, include: { members: { include: { user: true }, orderBy: { joinedAt: "asc" } } }, orderBy: { members: { _count: "desc" } } });
  const [a, b] = conv.members;
  const outsider = await db.user.findFirst({ where: { chats: { none: { conversationId: conv.id } } } });
  const scope = `c:${conv.id}`;
  const seen = () => currentStamps(b.userId, scope);
  await db.conversationMember.updateMany({ where: { conversationId: conv.id }, data: { typingAt: null } });
  const before = await seen();
  assert.deepEqual([before.c, before.s, before.ecrit], [await commonStamp(b.userId), await scopeStamp(b.userId, scope), []], "même empreinte dans la page et dans la surveillance");

  await db.conversationMember.update({ where: { id: a.id }, data: { typingAt: new Date() } });
  const typing = await seen();
  assert.deepEqual([typing.c, typing.s], [before.c, before.s], "la frappe ne recalcule rien");
  assert.deepEqual(typing.ecrit, [a.user.name.split(" ")[0]], "et elle est annoncée à part");
  assert.deepEqual((await currentStamps(a.userId, scope)).ecrit, [], "pas à celui qui écrit");
  if (outsider) assert.deepEqual((await currentStamps(outsider.id, scope)).ecrit, [], "ni à un non-membre");
  await db.conversationMember.update({ where: { id: a.id }, data: { typingAt: new Date(Date.now() - 9000) } });
  assert.deepEqual((await seen()).ecrit, [], "elle expire au bout de 8 s");

  const mine = await currentStamps(a.userId, null);
  await db.conversationMember.update({ where: { id: a.id }, data: { lastReadAt: new Date() } });
  assert.equal((await seen()).c, before.c, "le « lu » d'un collègue ne change pas mon empreinte");
  assert.notEqual((await currentStamps(a.userId, null)).c, mine.c, "mais change la sienne (second appareil)");

  const sent = await db.chatMessage.create({ data: { conversationId: conv.id, authorId: b.userId, body: "essai" } });
  const after1 = await seen();
  assert.notEqual(after1.c, before.c, "un message change l'empreinte commune");
  await db.conversationMember.update({ where: { id: a.id }, data: { seenAt: sent.createdAt } });
  const vu = await seen();
  assert.equal(vu.c, after1.c);
  assert.notEqual(vu.s, after1.s, "« Vu » met à jour la conversation de l'auteur du message");
});
