import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { getStorage, thumbKey, THUMB_WIDTHS } from "../src/lib/storage";

test("supprimer une image supprime aussi ses vignettes", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "vignettes-"));
  process.env.STORAGE_DRIVER = "local";
  process.env.LOCAL_STORAGE_DIR = dir;
  const s = getStorage();
  const key = "conversations/c1/photo.jpg";
  await s.put(key, Buffer.from("original"), "image/jpeg");
  for (const w of THUMB_WIDTHS) await s.put(thumbKey(key, w), Buffer.from("petite"), "image/webp");
  await s.delete(key);
  for (const k of [key, ...THUMB_WIDTHS.map((w) => thumbKey(key, w))]) assert.equal(existsSync(path.join(dir, k)), false, k);
  await s.delete(key); // déjà absente : sans erreur
});
