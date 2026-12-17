import { test } from "node:test";
import assert from "node:assert/strict";
import { callUrl, normalizeExt, validateTemplate } from "../src/lib/telephony-rules";

test("téléphonie : poste interne", () => {
  assert.deepEqual(normalizeExt(" 1 23 "), { ext: "123" });
  assert.deepEqual(normalizeExt(""), { ext: null });
  assert.deepEqual(normalizeExt("+33 2 51 72 08 65"), { ext: "+33251720865" });
  assert.match(normalizeExt("12a").error!, /chiffres/);
  assert.match(normalizeExt("1").error!, /chiffres/);
});

test("téléphonie : modèle de lien et lien d'appel", () => {
  assert.equal(validateTemplate("tel:{numero}").template, "tel:{numero}");
  assert.equal(validateTemplate("https://isocom.3cx.fr/webclient/#/call?phone={numero}").template, "https://isocom.3cx.fr/webclient/#/call?phone={numero}");
  assert.match(validateTemplate("tel:123").error!, /\{numero\}/);
  assert.match(validateTemplate("javascript:alert({numero})").error!, /commencer/);
  assert.equal(callUrl({ enabled: true, template: "tel:{numero}" }, "123"), "tel:123");
  assert.equal(callUrl({ enabled: false, template: "tel:{numero}" }, "123"), null);
  assert.equal(callUrl({ enabled: true, template: "tel:{numero}" }, null), null);
  assert.equal(callUrl({ enabled: true, template: "tel:{numero}" }, "+33251"), "tel:+33251");
});

test("téléphonie : réglage et postes réservés aux administrateurs, désactivée par défaut", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const a = read("src/lib/admin-actions.ts");
  const fn = a.slice(a.indexOf("export async function adminSetTelephony"));
  assert.match(fn, /await requireAdmin\(\)/);
  assert.match(fn, /validateTemplate\(/);
  assert.match(read("src/lib/telephony-rules.ts"), /DEFAULT_TELEPHONY: Telephony = \{ enabled: false/);
});

test("téléphonie : onglet 3CX réutilisé pour le client web, rien pour tel:", async () => {
  const { callTarget } = await import("../src/lib/telephony-rules");
  assert.equal(callTarget("https://3cx-isocom.intuidis.com:5001/webclient/#/call?phone=104"), "isoteams-3cx");
  assert.equal(callTarget("tel:104"), undefined);
});
