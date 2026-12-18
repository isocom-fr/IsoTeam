import { test } from "node:test";
import assert from "node:assert/strict";
import { bearer, channelInScope, conversationInScope, fileLine, hashToken, newSecret, proposalExpired, PERSONAL_PREFIX, asVisibility, claudeCodeCommand } from "../src/lib/mcp/rules";

test("jeton : secret aléatoire préfixé, haché en SHA-256 hexadécimal", () => {
  const a = newSecret(PERSONAL_PREFIX);
  const b = newSecret(PERSONAL_PREFIX);
  assert.ok(a.startsWith("isot_") && a.length > 40);
  assert.notEqual(a, b);
  assert.match(hashToken(a), /^[0-9a-f]{64}$/);
  assert.equal(hashToken(a), hashToken(a));
  assert.notEqual(hashToken(a), a);
});

test("en-tête Authorization : seul « Bearer <jeton> » est accepté", () => {
  const s = newSecret(PERSONAL_PREFIX);
  assert.equal(bearer(`Bearer ${s}`), s);
  assert.equal(bearer(`bearer ${s}`), s);
  assert.equal(bearer(null), null);
  assert.equal(bearer(""), null);
  assert.equal(bearer(`Basic ${s}`), null);
  assert.equal(bearer("Bearer court"), null);
  assert.equal(bearer(`Bearer ${s} autre`), null);
});

test("portée : canal exclu jamais visible, quel que soit le choix de la personne", () => {
  const settings = { excludedChannelIds: ["c2"], excludedTeamIds: ["t9"] };
  const all = { visibility: "all", selectedConversationIds: [], selectedChannelIds: [] };
  assert.equal(channelInScope({ id: "c1", teamId: "t1" }, settings, all), true);
  assert.equal(channelInScope({ id: "c2", teamId: "t1" }, settings, all), false);
  assert.equal(channelInScope({ id: "c3", teamId: "t9" }, settings, all), false);
  const sel = { visibility: "selection", selectedConversationIds: ["v1"], selectedChannelIds: ["c1", "c2"] };
  assert.equal(channelInScope({ id: "c1", teamId: "t1" }, settings, sel), true);
  assert.equal(channelInScope({ id: "c2", teamId: "t1" }, settings, sel), false);
  assert.equal(channelInScope({ id: "c4", teamId: "t1" }, settings, sel), false);
  assert.equal(conversationInScope("v1", sel), true);
  assert.equal(conversationInScope("v2", sel), false);
  const none = { visibility: "none", selectedConversationIds: ["v1"], selectedChannelIds: ["c1"] };
  assert.equal(channelInScope({ id: "c1", teamId: "t1" }, settings, none), false);
  assert.equal(conversationInScope("v1", none), false);
  assert.equal(asVisibility("n’importe quoi"), "none");
});

test("proposition périmée après 24 h ou si la personne a écrit depuis", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const p = { createdAt: new Date("2026-12-22T10:00:00Z") };
  assert.equal(proposalExpired(p, null, now), false);
  assert.equal(proposalExpired(p, new Date("2026-12-22T09:00:00Z"), now), false);
  assert.equal(proposalExpired(p, new Date("2026-12-22T11:00:00Z"), now), true);
  assert.equal(proposalExpired({ createdAt: new Date("2026-12-21T11:00:00Z") }, null, now), true);
});

test("fichier : nom, taille et lien seulement", () => {
  assert.equal(fileLine({ name: "devis.pdf", size: 2048 }, "https://x/f"), "devis.pdf (2 Ko) https://x/f");
  assert.equal(fileLine({ name: "photo.jpg", size: 3 * 1024 * 1024 }, "u"), "photo.jpg (3,0 Mo) u");
});

test("commande Claude Code", () => {
  assert.equal(claudeCodeCommand("https://a/api/mcp", "isot_x"), 'claude mcp add --transport http isoteams https://a/api/mcp --header "Authorization: Bearer isot_x"');
});
