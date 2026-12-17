import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("J'ai lu : membre de l'équipe et accès au canal (privé compris) vérifiés côté serveur", () => {
  const s = read("src/lib/ack-actions.ts");
  assert.match(s, /await requireMember\(/);
  assert.match(s, /await assertChannelAccess\(/);
  assert.match(s, /if \(!msg\.ackRequired\)/);
});

test("Accueil : les consignes à confirmer ne montrent que les canaux visibles (canal privé : membres seulement)", () => {
  const s = read("src/lib/acks.ts");
  const fn = s.slice(s.indexOf("export async function pendingAcksFor"));
  assert.match(fn, /visibility: \{ not: "private" \}/);
  assert.match(fn, /channelMembers: \{ some: \{ userId \} \}/);
  assert.match(fn, /memberships: \{ some: \{ userId \} \}/);
});

test("Destinataires : canal privé = membres du canal, sinon membres de l'équipe ; comptes actifs ; sans l'auteur", () => {
  const s = read("src/lib/acks.ts");
  const fn = s.slice(s.indexOf("export async function ackAudience"), s.indexOf("export type AckSummary"));
  assert.match(fn, /isPrivate\(channel\)/);
  assert.match(fn, /user: \{ active: true \}/);
  assert.match(fn, /id !== authorId/);
});

test("Rappels : branchés sur le réveil programmé, 3 au plus, toutes les 24 h", () => {
  assert.match(read("src/app/api/cron/tick/route.ts"), /runAckReminders\(now\)/);
  const s = read("src/lib/acks.ts");
  assert.match(s, /ACK_MAX_REMINDERS = 3/);
  assert.match(s, /ACK_REMIND_EVERY_MS = 24 \* 3600_000/);
});

test("Demande de confirmation : publications seulement (pas les réponses), message et pièces jointes", () => {
  assert.match(read("src/lib/actions.ts"), /const ackRequired = !parentId && formData\.get\("ack"\) === "1"/);
  assert.match(read("src/app/api/upload/route.ts"), /ackRequired: !parentId && form\.get\("ack"\) === "1"/);
});
