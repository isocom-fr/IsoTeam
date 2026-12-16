import { test } from "node:test";
import assert from "node:assert/strict";
import { senderName } from "../src/lib/mail-sender";

test("senderName : nom affiché, guillemets, adresse seule", () => {
  assert.equal(senderName("Marie Dupont <marie@exemple.fr>"), "Marie Dupont");
  assert.equal(senderName('"Dupont, Marie" <marie@exemple.fr>'), "Dupont, Marie");
  assert.equal(senderName("<noreply@exemple.fr>"), "noreply@exemple.fr");
  assert.equal(senderName("noreply@exemple.fr"), "noreply@exemple.fr");
});
