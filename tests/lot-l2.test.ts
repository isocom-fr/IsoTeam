import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HOME_BLOCKS, normalizeHomeLayout, visibleHomeBlocks } from "../src/lib/home-layout";

// Lot L2 (captures de Teams mobile, 28/12/2026).

const ALL = HOME_BLOCKS.map((b) => b.id);

test("Accueil : sans choix enregistré, tous les blocs dans l'ordre par défaut", () => {
  assert.deepEqual(normalizeHomeLayout(null), { order: ALL, hidden: [] });
  assert.deepEqual(normalizeHomeLayout({ order: [], hidden: [] }), { order: ALL, hidden: [] });
  assert.deepEqual(normalizeHomeLayout("n'importe quoi"), { order: ALL, hidden: [] });
});

test("Accueil : ordre choisi gardé, inconnus et doublons retirés, blocs nouveaux ajoutés à la fin", () => {
  const l = normalizeHomeLayout({ order: ["mentions", "inconnu", "mentions", "evenements"], hidden: ["mails", "pirate", 3] });
  assert.deepEqual(l.order.slice(0, 2), ["mentions", "evenements"]);
  assert.deepEqual(new Set(l.order), new Set(ALL));
  assert.equal(l.order.length, ALL.length);
  assert.deepEqual(l.hidden, ["mails"]);
  assert.ok(!visibleHomeBlocks(l).includes("mails"));
  assert.equal(visibleHomeBlocks(l)[0], "mentions");
});

test("Présence : « Absent du bureau » dans une clé à part, lisible par les onglets ouverts avant la mise à jour", () => {
  const route = readFileSync("src/app/api/presence/route.ts", "utf8");
  assert.match(route, /_ooo: ooo/);
  // Le télétravail n'est pas une absence du bureau.
  assert.match(route, /isAway\(/);
});
