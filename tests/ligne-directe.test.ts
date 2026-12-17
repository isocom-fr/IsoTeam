import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeExt } from "../src/lib/phone-ext";

test("ligne directe : saisie nettoyée et contrôlée", () => {
  assert.deepEqual(normalizeExt(" 1 23 "), { ext: "123" });
  assert.deepEqual(normalizeExt(""), { ext: null });
  assert.deepEqual(normalizeExt("+33 2 51 72 08 65"), { ext: "+33251720865" });
  assert.match(normalizeExt("12a").error!, /chiffres/);
  assert.match(normalizeExt("1").error!, /chiffres/);
});
