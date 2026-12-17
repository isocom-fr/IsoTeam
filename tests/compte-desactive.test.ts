import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// Chaque chemin qui envoie un message dans une conversation vérifie que l'autre personne a encore un compte actif.
const SEND_PATHS: [string, string][] = [
  ["Message tapé", "src/lib/actions.ts"],
  ["Pièce jointe", "src/app/api/chat-upload/route.ts"],
  ["Transfert", "src/lib/forward-actions.ts"],
  ["Message planifié (création)", "src/lib/lotb-actions.ts"],
  ["Message planifié (envoi)", "src/lib/cron.ts"],
];

for (const [name, file] of SEND_PATHS) {
  test(`compte désactivé : ${name} bloqué (${file})`, () => {
    assert.match(read(file), /assertConversationWritable\(/);
  });
}

test("compte désactivé : nouvelle conversation et ajout de personnes refusés", () => {
  const s = read("src/lib/actions.ts");
  assert.ok((s.match(/id: \{ in: ids \}, active: true/g) ?? []).length >= 2, "startConversation et addPeople filtrent les comptes actifs");
});

test("suppression et désactivation : administrateur seulement, confirmation du nom revérifiée côté serveur", () => {
  const s = read("src/lib/admin-actions.ts");
  const del = s.slice(s.indexOf("export async function adminDeleteUser"), s.indexOf("export async function adminResetPassword"));
  assert.match(del, /await requireAdmin\(\)/);
  assert.match(del, /confirmName\.trim\(\) !== target\.name\.trim\(\)/);
  assert.match(del, /deletedAt: new Date\(\)/);
  const act = s.slice(s.indexOf("export async function adminSetActive"), s.indexOf("export async function adminSetActive") + 400);
  assert.match(act, /await requireAdmin\(\)/);
  assert.match(act, /Un compte supprimé ne peut pas être réactivé/);
});

test("Mon équipe : seulement les comptes actifs", () => {
  const s = read("src/app/(app)/accueil/page.tsx");
  const team = s.slice(s.indexOf("async function TeamToday"));
  assert.match(team, /where: \{ active: true \}/);
});
