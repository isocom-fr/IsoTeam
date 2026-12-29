/**
 * Recette du lot E sur la base de test locale : appelle la vraie route /api/mcp avec le vrai code des outils.
 * Crée ses propres données (préfixe rce-), puis les supprime.
 */
import assert from "node:assert/strict";
import { POST, GET } from "@/app/api/mcp/route";
import { GET as prmGET } from "@/app/.well-known/oauth-protected-resource/[[...path]]/route";
import { GET as asGET } from "@/app/.well-known/oauth-authorization-server/route";
import { POST as tokenPOST } from "@/app/api/oauth/token/route";
import { POST as revokePOST } from "@/app/api/oauth/revoke/route";
import { clientAllowsRedirect, clientMetadata, createCode } from "@/lib/mcp/oauth";
import { createHash } from "node:crypto";
import { current } from "@/lib/session";
import { discardProposal, sendProposal } from "@/lib/mcp-proposal-actions";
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
  ok("journal : aucune colonne de contenu", logs.every((l) => Object.keys(l).sort().join() === "createdAt,id,ok,targetId,targetType,tokenId,tokenName,tool,userId"));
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


  // 5. OAuth 2.1 (E4)
  const prm = await prmGET(new Request("http://x/.well-known/oauth-protected-resource/api/mcp"), { params: Promise.resolve({ path: ["api", "mcp"] }) } as never);
  const prmJson = await prm.json();
  ok("métadonnées de ressource : resource = adresse MCP exacte", prm.status === 200 && /\/api\/mcp$/.test(prmJson.resource) && prmJson.authorization_servers.length === 1, JSON.stringify(prmJson));
  const prmRoot = await prmGET(new Request("http://x/.well-known/oauth-protected-resource"), { params: Promise.resolve({ path: undefined }) } as never);
  ok("métadonnées de ressource à la racine", prmRoot.status === 200);
  const asJson = await (await asGET()).json();
  ok("métadonnées du serveur : CIMD + client public + S256", asJson.client_id_metadata_document_supported === true && asJson.token_endpoint_auth_methods_supported.includes("none") && asJson.code_challenge_methods_supported.join() === "S256" && asJson.issuer === prmJson.authorization_servers[0], JSON.stringify(asJson));
  const realFetch = globalThis.fetch;
  const cid = "https://claude.ai/oauth/test-client-metadata";
  globalThis.fetch = (async (u: unknown) => new Response(JSON.stringify({ client_id: String(u) === cid ? cid : "autre", client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback", "http://localhost/callback"] }))) as typeof fetch;
  const info = await clientMetadata(cid);
  ok("document Claude lu et vérifié", !!info && clientAllowsRedirect(info, "https://claude.ai/api/mcp/auth_callback") && clientAllowsRedirect(info, "http://localhost:4242/callback") && !clientAllowsRedirect(info, "https://claude.com/api/mcp/auth_callback"));
  ok("client hors claude.ai refusé sans requête", (await clientMetadata("https://evil.com/x")) === null);
  ok("document dont client_id diffère refusé", (await clientMetadata("https://claude.ai/oauth/autre-client")) === null);
  globalThis.fetch = realFetch;
  const form = (o: Record<string, string>) => new Request("http://x/api/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString() });
  const verifier = "v".repeat(50);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const redirectUri = "https://claude.ai/api/mcp/auth_callback";
  const code1 = await createCode({ userId: alice.id, clientId: cid, clientName: "Claude", redirectUri, codeChallenge: challenge });
  const badPkce = await tokenPOST(form({ grant_type: "authorization_code", code: code1, redirect_uri: redirectUri, client_id: cid, code_verifier: "w".repeat(50) }));
  ok("PKCE faux : invalid_grant", badPkce.status === 400 && (await badPkce.json()).error === "invalid_grant");
  const badRedirect = await tokenPOST(form({ grant_type: "authorization_code", code: code1, redirect_uri: "https://claude.com/api/mcp/auth_callback", client_id: cid, code_verifier: verifier }));
  ok("adresse de retour différente : invalid_grant", badRedirect.status === 400);
  const tok = await tokenPOST(form({ grant_type: "authorization_code", code: code1, redirect_uri: redirectUri, client_id: cid, code_verifier: verifier }));
  const t1j = await tok.json();
  ok("échange du code : jetons d'accès et de rafraîchissement", tok.status === 200 && t1j.token_type === "Bearer" && t1j.expires_in === 3600 && t1j.access_token?.startsWith("isoa_") && t1j.refresh_token?.startsWith("isor_"), JSON.stringify(t1j));
  const stored = await db.mcpToken.findMany({ where: { userId: alice.id, kind: { in: ["oauth_access", "oauth_refresh"] } } });
  ok("jetons OAuth stockés hachés uniquement", stored.length === 2 && stored.every((x) => x.tokenHash.length === 64 && x.tokenHash !== t1j.access_token && x.tokenHash !== t1j.refresh_token && x.name === "Claude.ai"));
  ok("jeton d'accès OAuth accepté par /api/mcp", !(await call(t1j.access_token, "whoami")).error);
  const replay = await tokenPOST(form({ grant_type: "authorization_code", code: code1, redirect_uri: redirectUri, client_id: cid, code_verifier: verifier }));
  ok("code rejoué : refusé et jetons émis révoqués", replay.status === 400 && (await rpc(t1j.access_token, "tools/list", {})).status === 401);
  const code2 = await createCode({ userId: alice.id, clientId: cid, clientName: "Claude", redirectUri, codeChallenge: challenge });
  const t2j = await (await tokenPOST(form({ grant_type: "authorization_code", code: code2, redirect_uri: redirectUri, client_id: cid, code_verifier: verifier }))).json();
  const r1 = await tokenPOST(form({ grant_type: "refresh_token", refresh_token: t2j.refresh_token, client_id: cid }));
  const r1j = await r1.json();
  ok("rafraîchissement : nouveaux jetons (rotation)", r1.status === 200 && r1j.refresh_token && r1j.refresh_token !== t2j.refresh_token, JSON.stringify(r1j));
  const oldAccess = await db.mcpToken.findUniqueOrThrow({ where: { tokenHash: hashToken(t2j.access_token) } });
  ok("ancien jeton d'accès : valable 5 minutes au plus", oldAccess.expiresAt.getTime() - Date.now() <= 5 * 60_000);
  ok("nouveau jeton d'accès accepté", !(await call(r1j.access_token, "whoami")).error);
  const twin = await tokenPOST(form({ grant_type: "refresh_token", refresh_token: t2j.refresh_token, client_id: cid }));
  ok("ancien jeton de rafraîchissement répété aussitôt : accepté, connexion gardée", twin.status === 200 && (await rpc(r1j.access_token, "tools/list", {})).status === 200);
  await db.mcpToken.updateMany({ where: { tokenHash: hashToken(t2j.refresh_token) }, data: { rotatedAt: new Date(Date.now() - 10 * 60_000) } });
  const reuse = await tokenPOST(form({ grant_type: "refresh_token", refresh_token: t2j.refresh_token, client_id: cid }));
  ok("ancien jeton de rafraîchissement rejoué plus tard : invalid_grant", reuse.status === 400 && (await reuse.json()).error === "invalid_grant");
  ok("rejeu : toute la connexion révoquée", (await rpc(r1j.access_token, "tools/list", {})).status === 401);
  const code3 = await createCode({ userId: alice.id, clientId: cid, clientName: "Claude", redirectUri, codeChallenge: challenge });
  const t3j = await (await tokenPOST(form({ grant_type: "authorization_code", code: code3, redirect_uri: redirectUri, client_id: cid, code_verifier: verifier }))).json();
  const rv = await revokePOST(new Request("http://x/api/oauth/revoke", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: t3j.refresh_token }).toString() }));
  ok("révocation RFC 7009 : connexion coupée", rv.status === 200 && (await rpc(t3j.access_token, "tools/list", {})).status === 401);
  const code4 = await createCode({ userId: alice.id, clientId: cid, clientName: "Claude", redirectUri, codeChallenge: challenge });
  await db.mcpAccess.update({ where: { userId: alice.id }, data: { revokedAt: new Date() } });
  const denied = await tokenPOST(form({ grant_type: "authorization_code", code: code4, redirect_uri: redirectUri, client_id: cid, code_verifier: verifier }));
  ok("accès retiré : échange refusé", denied.status === 400);
  await db.mcpAccess.update({ where: { userId: alice.id }, data: { revokedAt: null } });
  ok("type de demande inconnu", (await tokenPOST(form({ grant_type: "client_credentials" }))).status === 400);
  await db.mcpSettings.update({ where: { id: 1 }, data: { enabled: false } });
  ok("interrupteur coupé : découverte et jeton en 404", (await asGET()).status === 404 && (await tokenPOST(form({ grant_type: "refresh_token" }))).status === 404);
  await db.mcpSettings.update({ where: { id: 1 }, data: { enabled: true } });


  // 6. Propositions (E3)
  ok("sans droit de proposer : outils absents", !(await rpc(secret, "tools/list", {})).json.result.tools.some((t: { name: string }) => t.name === "propose_message"));
  await db.mcpAccess.update({ where: { userId: alice.id }, data: { canPropose: true } });
  const toolsP = (await rpc(secret, "tools/list", {})).json.result.tools.map((t: { name: string }) => t.name);
  ok("droit de proposer : outils exposés", ["propose_message", "propose_reaction", "proposal_status"].every((n) => toolsP.includes(n)), toolsP.join(","));
  const chatBefore = await db.chatMessage.count({ where: { conversationId: convX.id } });
  const postBefore = await db.message.count({ where: { channelId: c1.id } });
  const pm = await call(secret, "propose_message", { conversation_id: convX.id, text: `Bonjour @${bob.name}, je regarde ça` });
  ok("propose_message conversation", !pm.error && /Proposition \S+ créée/.test(pm.text), pm.text);
  const pc = await call(secret, "propose_message", { channel_id: c1.id, text: "Proposition de publication" });
  const pt = await call(secret, "propose_message", { channel_id: c1.id, thread_id: m1.id, text: "Proposition de réponse" });
  ok("propose_message canal et fil", !pc.error && !pt.error, pc.text + pt.text);
  ok("propose_message canal privé : refusé", (await call(secret, "propose_message", { channel_id: c2.id, text: "x" })).error);
  ok("propose_message conversation d'autrui : refusé", (await call(secret, "propose_message", { conversation_id: convY.id, text: "x" })).error);
  await db.channel.update({ where: { id: c1.id }, data: { postPolicy: "owners" } });
  const mod = await call(secret, "propose_message", { channel_id: c1.id, text: "x" });
  ok("canal modéré : refusé pour un non-propriétaire", mod.error, mod.text);
  await db.channel.update({ where: { id: c1.id }, data: { postPolicy: "all" } });
  const xMsg = await db.chatMessage.findFirstOrThrow({ where: { conversationId: convX.id } });
  const pr = await call(secret, "propose_reaction", { message_id: xMsg.id, emoji: "👍" });
  ok("propose_reaction", !pr.error, pr.text);
  ok("propose_reaction émoji inconnu : refusé", (await call(secret, "propose_reaction", { message_id: xMsg.id, emoji: "zz" })).error);
  ok("propose_reaction message privé : refusé", (await call(secret, "propose_reaction", { message_id: m2.id, emoji: "👍" })).error);
  ok("aucun message publié sans clic", (await db.chatMessage.count({ where: { conversationId: convX.id } })) === chatBefore && (await db.message.count({ where: { channelId: c1.id } })) === postBefore);
  const props = await db.mcpProposal.findMany({ where: { userId: alice.id }, orderBy: { createdAt: "asc" } });
  ok("propositions enregistrées au nom du jeton", props.length === 4 && props.every((p) => p.tokenName === "Claude Code test" && p.status === "pending"));
  current.id = bob.id;
  let refusedForOther = false;
  try { await sendProposal(props[0].id); } catch { refusedForOther = true; }
  ok("une autre personne ne peut pas envoyer la proposition", refusedForOther);
  current.id = alice.id;
  await sendProposal(props[0].id);
  const sent = await db.chatMessage.findFirst({ where: { conversationId: convX.id, authorId: alice.id }, orderBy: { createdAt: "desc" } });
  ok("Envoyer : message publié au nom de la personne", !!sent && sent.body.includes("je regarde ça"), sent?.body ?? "");
  let twice = false;
  try { await sendProposal(props[0].id); } catch { twice = true; }
  ok("double envoi impossible", twice);
  await sendProposal(props[2].id, "Réponse modifiée par la personne");
  const reply = await db.message.findFirst({ where: { parentId: m1.id, authorId: alice.id, body: { contains: "modifiée" } } });
  ok("Modifier puis envoyer : réponse au fil", !!reply && (await db.mcpProposal.findUniqueOrThrow({ where: { id: props[2].id } })).status === "edited");
  const postsBeforeDiscard = await db.message.count({ where: { channelId: c1.id, parentId: null } });
  await discardProposal(props[1].id);
  ok("Jeter : rien de publié", (await db.message.count({ where: { channelId: c1.id, parentId: null } })) === postsBeforeDiscard && !(await db.message.findFirst({ where: { body: "Proposition de publication" } })) && (await db.mcpProposal.findUniqueOrThrow({ where: { id: props[1].id } })).status === "discarded");
  await sendProposal(props[3].id);
  ok("réaction envoyée au nom de la personne", !!(await db.chatReaction.findFirst({ where: { messageId: xMsg.id, userId: alice.id, emoji: "👍" } })));
  const pe = await call(secret, "propose_message", { conversation_id: convX.id, text: "Sera périmée" });
  await db.chatMessage.create({ data: { conversationId: convX.id, authorId: alice.id, body: "Alice écrit elle-même", createdAt: new Date(Date.now() + 1000) } });
  const st = await call(secret, "proposal_status", {});
  ok("périmée quand la personne a écrit depuis", st.text.includes("périmée") && st.text.includes("envoyée") && st.text.includes("modifiée") && st.text.includes("jetée"), pe.text + "\n" + st.text);
  const old = await db.mcpProposal.create({ data: { userId: alice.id, tokenName: "x", kind: "message", conversationId: convX.id, content: "vieux", createdAt: new Date(Date.now() - 25 * 3600_000) } });
  await call(secret, "proposal_status", {});
  ok("périmée après 24 h", (await db.mcpProposal.findUniqueOrThrow({ where: { id: old.id } })).status === "expired");


  // 7. Tâches (E3 bis)
  ok("sans droit tâches : outils absents", !(await rpc(secret, "tools/list", {})).json.result.tools.some((t: { name: string }) => t.name === "create_card"));
  await db.mcpAccess.update({ where: { userId: alice.id }, data: { canManageTasks: true } });
  const toolsT = (await rpc(secret, "tools/list", {})).json.result.tools.map((t: { name: string }) => t.name);
  ok("droit tâches : outils exposés", ["create_card", "update_card", "add_checklist_item", "toggle_checklist_item", "propose_card_members", "propose_comment"].every((n) => toolsT.includes(n)), toolsT.join(","));
  ok("aucun outil de suppression, d'archivage ni de droits", !toolsT.some((n: string) => /delete|archive|trash|board_create|create_board|project|right|member_role/.test(n)), toolsT.join(","));
  await db.taskBoardMember.create({ data: { boardId: board.id, userId: alice.id, role: "VIEWER" } });
  ok("lecteur du tableau : lecture permise", !(await call(secret, "read_board", { board_id: board.id })).error);
  const cc0 = await call(secret, "create_card", { list_id: list.id, name: "Interdit" });
  ok("lecteur du tableau : création refusée", cc0.error && /lecture/.test(cc0.text), cc0.text);
  ok("lecteur du tableau : modification refusée", (await call(secret, "update_card", { card_id: card.id, name: "Piraté" })).error);
  ok("lecteur du tableau : checklist refusée", (await call(secret, "add_checklist_item", { card_id: card.id, text: "x" })).error);
  ok("lecteur du tableau : proposition de commentaire refusée", (await call(secret, "propose_comment", { card_id: card.id, text: "x" })).error);
  ok("carte inchangée", (await db.taskCard.findUniqueOrThrow({ where: { id: card.id } })).name === "Carte zorglub");
  const board2 = await db.taskBoard.create({ data: { projectId: project.id, name: "Tableau 2", position: 2 } });
  const l2a = await db.taskList.create({ data: { boardId: board2.id, name: "À faire", position: 1 } });
  const l2b = await db.taskList.create({ data: { boardId: board2.id, name: "Fait", position: 2 } });
  await db.taskBoardMember.createMany({ data: [{ boardId: board2.id, userId: alice.id, role: "EDITOR" }, { boardId: board2.id, userId: bob.id, role: "VIEWER" }] });
  const cc = await call(secret, "create_card", { list_id: l2a.id, name: "Relancer le fournisseur", due: "2027-01-15T17:00:00+01:00", source_url: "/conversations/" + convX.id, source_label: "Conversation avec Bob" });
  const newCard = await db.taskCard.findFirst({ where: { boardId: board2.id, name: "Relancer le fournisseur" }, include: { members: true, actions: true } });
  ok("create_card : carte créée, personne membre, origine", !cc.error && !!newCard && newCard.members.some((m) => m.userId === alice.id) && newCard.sourceLabel === "Conversation avec Bob" && !!newCard.dueDate, cc.text);
  const { actionText } = await import("@/lib/task-history");
  ok("historique « (via Claude Code test) a créé »", !!newCard && actionText(newCard.actions[0].type, newCard.actions[0].data).startsWith("(via Claude Code test) a créé cette carte"), newCard ? actionText(newCard.actions[0].type, newCard.actions[0].data) : "");
  const uc = await call(secret, "update_card", { card_id: newCard!.id, name: "Relancer Tecre", done: true, list_id: l2b.id });
  const after = await db.taskCard.findUniqueOrThrow({ where: { id: newCard!.id }, include: { actions: true } });
  ok("update_card : titre, terminé, liste", after.name === "Relancer Tecre" && after.dueCompleted && after.listId === l2b.id && after.actions.every((a) => (a.data as { via?: string }).via === "Claude Code test"), uc.text);
  ok("update_card : autre tableau refusé", (await call(secret, "update_card", { card_id: newCard!.id, list_id: list.id })).error);
  const ai = await call(secret, "add_checklist_item", { card_id: newCard!.id, text: "Appeler" });
  const item = await db.taskChecklistItem.findFirst({ where: { name: "Appeler", checklist: { cardId: newCard!.id } } });
  ok("add_checklist_item (checklist créée)", !ai.error && !!item, ai.text);
  ok("toggle_checklist_item", !(await call(secret, "toggle_checklist_item", { item_id: item!.id, done: true })).error && (await db.taskChecklistItem.findUniqueOrThrow({ where: { id: item!.id } })).done);
  ok("propose_card_members : personne sans accès refusée", (await call(secret, "propose_card_members", { card_id: newCard!.id, user_ids: [carol.id] })).error);
  const pcm = await call(secret, "propose_card_members", { card_id: newCard!.id, user_ids: [bob.id] });
  const pco = await call(secret, "propose_comment", { card_id: newCard!.id, text: "Fournisseur relancé par téléphone" });
  ok("propositions de membres et de commentaire créées", !pcm.error && !pco.error, pcm.text + pco.text);
  ok("aucun collègue affecté ni commentaire sans clic", !(await db.taskCardMember.findFirst({ where: { cardId: newCard!.id, userId: bob.id } })) && (await db.taskComment.count({ where: { cardId: newCard!.id } })) === 0);
  const cardProps = await db.mcpProposal.findMany({ where: { cardId: newCard!.id }, orderBy: { createdAt: "asc" } });
  current.id = alice.id;
  await sendProposal(cardProps[0].id);
  ok("Valider : collègue affecté par la personne", !!(await db.taskCardMember.findFirst({ where: { cardId: newCard!.id, userId: bob.id } })));
  await sendProposal(cardProps[1].id, "Fournisseur relancé, réponse attendue lundi");
  const com = await db.taskComment.findFirst({ where: { cardId: newCard!.id } });
  ok("Modifier puis valider : commentaire de la personne", com?.userId === alice.id && com.text.includes("lundi"));
  await db.taskProject.delete({ where: { id: project.id } }).catch(() => undefined);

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
