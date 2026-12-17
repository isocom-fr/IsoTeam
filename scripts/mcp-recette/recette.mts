/**
 * Recette du lot E sur la base de test locale : appelle la vraie route /api/mcp avec le vrai code des outils.
 * Crée ses propres données (préfixe rce-), puis les supprime.
 */
import assert from "node:assert/strict";
import { POST, GET } from "@/app/api/mcp/route";
import { db } from "@/lib/db";
import { hashToken, newSecret } from "@/lib/mcp/rules";

const P = "rce-" + Date.now().toString(36);
let rpcId = 1;
let failures = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  console.log(`${cond ? "OK  " : "ÉCHEC"} ${name}${!cond && detail ? `\n      ${detail.slice(0, 400)}` : ""}`);
  if (!cond) failures++;
};

async function rpc(token: string | null, method: string, params: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await POST(new Request("http://x/api/mcp", { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params }) }));
  const text = await r.text();
  return { status: r.status, headers: r.headers, json: text && text.startsWith("{") ? JSON.parse(text) : null };
}
async function call(token: string, name: string, args: Record<string, unknown> = {}) {
  const r = await rpc(token, "tools/call", { name, arguments: args });
  const res = r.json?.result;
  return { status: r.status, error: !!res?.isError, text: (res?.content ?? []).map((c: { text: string }) => c.text).join("\n") as string };
}

// ---------- Données ----------
const mk = (n: string) => db.user.create({ data: { name: `${P} ${n}`, email: `${P}-${n}@test.invalid`, passwordHash: "x" } });
const [alice, bob, carol] = await Promise.all([mk("Alice"), mk("Bob"), mk("Carol")]);
const t1 = await db.team.create({ data: { name: `${P} Équipe1`, slug: `${P}-t1`, createdById: alice.id, visibility: "PRIVATE" } });
const t2 = await db.team.create({ data: { name: `${P} Équipe2`, slug: `${P}-t2`, createdById: bob.id, visibility: "PRIVATE" } });
await db.membership.createMany({ data: [{ userId: alice.id, teamId: t1.id }, { userId: bob.id, teamId: t1.id }, { userId: bob.id, teamId: t2.id }] });
const c1 = await db.channel.create({ data: { teamId: t1.id, name: "général", slug: `${P}-c1` } });
const c2 = await db.channel.create({ data: { teamId: t1.id, name: "direction", slug: `${P}-c2`, visibility: "private" } });
await db.channelMember.create({ data: { channelId: c2.id, userId: bob.id } });
const c3 = await db.channel.create({ data: { teamId: t2.id, name: "secret", slug: `${P}-c3` } });
const post = (channelId: string, authorId: string, body: string, parentId?: string) => db.message.create({ data: { channelId, authorId, body, parentId } });
const m1 = await post(c1.id, bob.id, "Réunion zorglub lundi dans le canal général");
await post(c1.id, alice.id, "Réponse zorglub OK", m1.id);
const m2 = await post(c2.id, bob.id, "Confidentiel zorglub direction");
const m3 = await post(c3.id, bob.id, "Secret zorglub équipe 2");
const convX = await db.conversation.create({ data: { members: { create: [{ userId: alice.id }, { userId: bob.id }] } } });
const convY = await db.conversation.create({ data: { members: { create: [{ userId: bob.id }, { userId: carol.id }] } } });
const convZ = await db.conversation.create({ data: { isGroup: true, title: `${P} groupe`, members: { create: [{ userId: bob.id }, { userId: carol.id }, { userId: alice.id, historyFrom: new Date(Date.now() - 60_000) }] } } });
await db.chatMessage.create({ data: { conversationId: convX.id, authorId: bob.id, body: "Message direct zorglub à Alice" } });
await db.chatMessage.create({ data: { conversationId: convY.id, authorId: bob.id, body: "Privé zorglub Bob-Carol" } });
await db.chatMessage.create({ data: { conversationId: convZ.id, authorId: bob.id, body: "Ancien zorglub avant Alice", createdAt: new Date(Date.now() - 3600_000) } });
await db.chatMessage.create({ data: { conversationId: convZ.id, authorId: bob.id, body: "Récent zorglub après Alice" } });
const project = await db.taskProject.create({ data: { name: `${P} Projet` } });
const board = await db.taskBoard.create({ data: { projectId: project.id, name: "Tableau", position: 1 } });
const list = await db.taskList.create({ data: { boardId: board.id, name: "À faire", position: 1 } });
const card = await db.taskCard.create({ data: { boardId: board.id, listId: list.id, name: "Carte zorglub", position: 1 } });
await db.taskBoardMember.create({ data: { boardId: board.id, userId: bob.id, role: "EDITOR" } });

const settingsBefore = await db.mcpSettings.findUnique({ where: { id: 1 } });
const secret = newSecret("isot_");
const token = await db.mcpToken.create({ data: { userId: alice.id, name: "Claude Code test", tokenHash: hashToken(secret), grantId: `${P}-g`, expiresAt: new Date(Date.now() + 86400_000) } });

try {
  // 1. Fermé par défaut
  await db.mcpSettings.upsert({ where: { id: 1 }, create: { id: 1, enabled: false }, update: { enabled: false } });
  ok("interrupteur coupé : 404", (await rpc(secret, "tools/list", {})).status === 404);
  await db.mcpSettings.update({ where: { id: 1 }, data: { enabled: true, excludedChannelIds: [], excludedTeamIds: [] } });
  const noAccess = await rpc(secret, "tools/list", {});
  ok("jeton valide mais personne non autorisée : 401", noAccess.status === 401);
  await db.mcpAccess.create({ data: { userId: alice.id, grantedById: bob.id, visibility: "all", warningAcceptedAt: new Date() } });
  const anon = await rpc(null, "tools/list", {});
  ok("sans jeton : 401 et en-tête resource_metadata", anon.status === 401 && /resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/api\/mcp"/.test(anon.headers.get("www-authenticate") ?? ""), anon.headers.get("www-authenticate") ?? "");
  ok("jeton inconnu : 401", (await rpc(newSecret("isot_"), "tools/list", {})).status === 401);
  const getR = await GET(new Request("http://x/api/mcp", { headers: { authorization: `Bearer ${secret}` } }));
  ok("GET : 405", getR.status === 405);

  // 2. Lecture et droits
  const list1 = await rpc(secret, "tools/list", {});
  const names = (list1.json?.result?.tools ?? []).map((t: { name: string }) => t.name);
  ok("outils de lecture exposés", ["list_conversations", "list_channels", "read_messages", "recent_messages", "search_messages", "get_thread", "list_boards", "read_board", "get_card", "my_tasks", "whoami"].every((n) => names.includes(n)), names.join(","));
  ok("pas d'outil d'écriture sans droit", !names.includes("propose_message") && !names.includes("create_card"), names.join(","));
  const who = await call(secret, "whoami");
  ok("whoami", who.text.includes("Alice") && who.text.includes("Claude Code test"), who.text);
  const ch = await call(secret, "list_channels");
  ok("list_channels : canal visible présent, privé et autre équipe absents", ch.text.includes(c1.id) && !ch.text.includes(c2.id) && !ch.text.includes(c3.id), ch.text);
  ok("read_messages canal privé non membre : refusé", (await call(secret, "read_messages", { channel_id: c2.id })).error);
  ok("read_messages canal d'une équipe privée : refusé", (await call(secret, "read_messages", { channel_id: c3.id })).error);
  ok("get_thread canal privé : refusé", (await call(secret, "get_thread", { message_id: m2.id })).error);
  ok("get_thread autre équipe : refusé", (await call(secret, "get_thread", { message_id: m3.id })).error);
  const rd = await call(secret, "read_messages", { channel_id: c1.id });
  ok("read_messages canal visible", !rd.error && rd.text.includes("Réunion zorglub") && rd.text.includes("1 réponse"), rd.text);
  const th = await call(secret, "get_thread", { message_id: m1.id });
  ok("get_thread canal visible", th.text.includes("Réponse zorglub OK"), th.text);
  ok("conversation d'autrui : refusée", (await call(secret, "read_messages", { conversation_id: convY.id })).error);
  const z = await call(secret, "read_messages", { conversation_id: convZ.id });
  ok("historique partagé respecté", z.text.includes("Récent zorglub") && !z.text.includes("Ancien zorglub"), z.text);
  const s = await call(secret, "search_messages", { query: "ZORGLUB" });
  ok(
    "search_messages : seulement ce que la personne voit",
    s.text.includes("Réunion zorglub") && s.text.includes("Message direct zorglub") && s.text.includes("Récent zorglub") && !s.text.includes("Confidentiel") && !s.text.includes("Secret zorglub") && !s.text.includes("Bob-Carol") && !s.text.includes("Ancien zorglub"),
    s.text,
  );
  const sAcc = await call(secret, "search_messages", { query: "reunion" });
  ok("recherche sans accents", sAcc.text.includes("Réunion zorglub"), sAcc.text);
  ok("search limité à un canal privé : refusé", (await call(secret, "search_messages", { query: "zorglub", channel_id: c2.id })).error);
  const rec = await call(secret, "recent_messages", { hours: 2 });
  ok("recent_messages : rien d'inaccessible", rec.text.includes("Réunion zorglub") && !rec.text.includes("Confidentiel") && !rec.text.includes("Secret zorglub") && !rec.text.includes("Bob-Carol"), rec.text);
  ok("tableau sans accès : refusé", (await call(secret, "read_board", { board_id: board.id })).error);
  ok("carte sans accès : refusée", (await call(secret, "get_card", { card_id: card.id })).error);
  const lb = await call(secret, "list_boards");
  ok("list_boards : tableau d'autrui absent", !lb.text.includes(board.id), lb.text);

  // 3. Exclusions et choix de la personne
  await db.mcpSettings.update({ where: { id: 1 }, data: { excludedChannelIds: [c1.id] } });
  const sEx = await call(secret, "search_messages", { query: "zorglub" });
  ok("canal exclu : absent de la recherche", !sEx.text.includes("Réunion zorglub") && sEx.text.includes("Message direct"), sEx.text);
  ok("canal exclu : lecture refusée", (await call(secret, "read_messages", { channel_id: c1.id })).error);
  ok("canal exclu : absent de list_channels", !(await call(secret, "list_channels")).text.includes(c1.id));
  await db.mcpSettings.update({ where: { id: 1 }, data: { excludedChannelIds: [], excludedTeamIds: [t1.id] } });
  ok("équipe exclue : canal refusé", (await call(secret, "read_messages", { channel_id: c1.id })).error);
  await db.mcpSettings.update({ where: { id: 1 }, data: { excludedTeamIds: [] } });
  await db.mcpAccess.update({ where: { userId: alice.id }, data: { visibility: "selection", selectedConversationIds: [convZ.id], selectedChannelIds: [] } });
  const sSel = await call(secret, "search_messages", { query: "zorglub" });
  ok("sélection : seulement la conversation choisie", sSel.text.includes("Récent zorglub") && !sSel.text.includes("Message direct") && !sSel.text.includes("Réunion"), sSel.text);
  await db.mcpAccess.update({ where: { userId: alice.id }, data: { visibility: "none" } });
  const sNone = await call(secret, "search_messages", { query: "zorglub" });
  ok("aucune : rien", sNone.text === "Aucun résultat.", sNone.text);
  await db.mcpAccess.update({ where: { userId: alice.id }, data: { visibility: "all" } });

  // 4. Journal, débit, révocation
  const logs = await db.mcpAuditLog.findMany({ where: { tokenId: token.id } });
  ok("journal : chaque appel d'outil tracé", logs.length >= 20 && logs.some((l) => !l.ok) && logs.some((l) => l.ok), String(logs.length));
  ok("journal : aucune colonne de contenu", logs.every((l) => Object.keys(l).sort().join() === "createdAt,id,ok,targetId,targetType,tokenId,tool,userId"));
  await db.mcpAuditLog.createMany({ data: Array.from({ length: 60 }, () => ({ userId: alice.id, tokenId: token.id, tool: "whoami", ok: true })) });
  const limited = await call(secret, "whoami");
  ok("61e appel dans la minute : refusé", limited.error && limited.text.includes("60"), limited.text);
  await db.mcpAuditLog.deleteMany({ where: { tokenId: token.id, tool: "whoami" } });
  ok("après la minute : accepté", !(await call(secret, "whoami")).error);
  await db.mcpAccess.update({ where: { userId: alice.id }, data: { revokedAt: new Date() } });
  ok("accès retiré : refus dès l'appel suivant", (await rpc(secret, "tools/list", {})).status === 401);
  await db.mcpAccess.update({ where: { userId: alice.id }, data: { revokedAt: null } });
  await db.user.update({ where: { id: alice.id }, data: { active: false } });
  ok("compte désactivé : refus", (await rpc(secret, "tools/list", {})).status === 401);
  await db.user.update({ where: { id: alice.id }, data: { active: true } });
  await db.mcpToken.update({ where: { id: token.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  ok("jeton expiré : refus", (await rpc(secret, "tools/list", {})).status === 401);
  await db.mcpToken.update({ where: { id: token.id }, data: { expiresAt: new Date(Date.now() + 86400_000), revokedAt: new Date() } });
  ok("jeton révoqué : refus", (await rpc(secret, "tools/list", {})).status === 401);
  await db.mcpToken.update({ where: { id: token.id }, data: { revokedAt: null } });

  // @@E3@@
} finally {
  // ---------- Nettoyage ----------
  await db.mcpAuditLog.deleteMany({ where: { userId: { in: [alice.id, bob.id, carol.id] } } });
  await db.mcpProposal.deleteMany({ where: { userId: { in: [alice.id, bob.id, carol.id] } } });
  await db.taskProject.deleteMany({ where: { name: { startsWith: P } } });
  await db.taskProject.deleteMany({ where: { ownerId: { in: [alice.id, bob.id, carol.id] } } });
  await db.conversation.deleteMany({ where: { id: { in: [convX.id, convY.id, convZ.id] } } });
  await db.team.deleteMany({ where: { id: { in: [t1.id, t2.id] } } });
  await db.user.deleteMany({ where: { id: { in: [alice.id, bob.id, carol.id] } } });
  if (settingsBefore) await db.mcpSettings.update({ where: { id: 1 }, data: settingsBefore });
  else await db.mcpSettings.deleteMany({});
  await db.$disconnect();
}
console.log(failures ? `\n${failures} échec(s)` : "\nTout est conforme.");
process.exit(failures ? 1 : 0);
