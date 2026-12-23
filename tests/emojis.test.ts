// Émojis : la liste légère des images (lib/emoji-files.ts) doit rester alignée sur le catalogue (lib/emoji-data.ts).
// Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { EMOJI_CATEGORIES } from "../src/lib/emoji-data";
import { EMOJI_FILES } from "../src/lib/emoji-files";
import { emojiFile, emojiImage, isKnownEmoji, withSkinTone } from "../src/lib/emoji";

test("émojis : chaque émoji du catalogue garde son image (audit du 23/12/2026)", () => {
  const files = new Set(EMOJI_FILES.split(" "));
  const catalog = new Set(EMOJI_CATEGORIES.flatMap((c) => c.items.map(([, , f]) => f)));
  assert.deepEqual([...catalog].filter((f) => !files.has(f)), [], "images du catalogue absentes de emoji-files.ts : relancer scripts/build-emojis.py");
  assert.deepEqual([...files].filter((f) => !catalog.has(f)), [], "images de trop dans emoji-files.ts");
  for (const c of EMOJI_CATEGORIES) for (const [e, , f] of c.items) assert.equal(emojiFile(e), f, `${e} → ${f}`);
});

test("émojis : présentation en couleur, teintes de peau, validation", () => {
  assert.equal(emojiImage("⚠"), "26a0-fe0f");
  assert.equal(emojiImage("©"), null);
  assert.equal(withSkinTone("👍", "3"), "👍🏽");
  assert.equal(withSkinTone("❤️", "3"), "❤️");
  assert.equal(isKnownEmoji("👍🏽"), true);
  assert.equal(isKnownEmoji("x"), false);
});
